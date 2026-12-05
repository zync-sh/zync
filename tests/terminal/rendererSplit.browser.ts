import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

import {
    clearTerminalRendererSession,
    getTerminalRendererState,
} from '../../src/lib/terminal/rendererSession';
import { applyTerminalRendererAndLigatures } from '../../src/lib/terminal/rendererSetup';
import { type TerminalCache, terminalCache } from '../../src/lib/terminal/terminalCache';
import {
    beginPaneDividerDrag,
    beginPaneSplitIntro,
    endPaneDividerDrag,
    endPaneSplitIntro,
    safeFitTerminal,
} from '../../src/lib/terminal/terminalFit';
import { applyTerminalTypography } from '../../src/lib/terminal/terminalTypography';
import {
    configureWindowsPromptResize,
    fitWindowsPrompt,
    getWindowsPromptInputOrigin,
    installWindowsPromptResize,
    resetWindowsPromptResize,
    takeWindowsCursorReport,
} from '../../src/lib/terminal/windowsPromptResize';
import clearedPromptCases from './fixtures/windowsPromptClear.json';
import idlePromptCases from './fixtures/windowsPromptIdleResize.json';
import nativePromptCases from './fixtures/windowsPromptResize.json';

export const settings = {
    gpuAcceleration: true,
    fontLigatures: false,
    fontFamily: 'monospace',
    fontSize: 15,
    fontWeight: 'normal' as const,
    fontWeightBold: 'bold' as const,
    lineHeight: 1.2,
    cursorStyle: 'block' as const,
};
const shells: { id: string; term: Terminal; host: HTMLDivElement; fit: FitAddon }[] = [];
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 100));

/** Start real production renderer setup with isolated browser-only shell output. */
async function createShell(id: string, prompt: string) {
    const host = document.createElement('div');
    host.dataset.shell = id;
    host.style.cssText = 'width:420px;height:220px;background:#151515';
    document.body.append(host);
    const term = new Terminal({
        ...settings,
        cursorBlink: false,
        allowTransparency: true,
        theme: { background: '#151515', foreground: '#83d783', green: '#83d783' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    fit.fit();
    terminalCache.set(id, { term, fitAddon: fit, generation: 1 } as TerminalCache);
    shells.push({ id, term, host, fit });
    await applyTerminalRendererAndLigatures(id, term, settings, fit, () => {});
    if (getTerminalRendererState(id).kind !== 'webgl') {
        throw new Error('Real WebGL required for split regression');
    }
    await new Promise<void>((resolve) => term.write('\x1b[?25l' + prompt, resolve));
    await settle();
}

/** Refresh existing pixels without writing/replaying the prompt or changing the buffer. */
async function redraw() {
    for (const { term } of shells) {
        term.refresh(0, term.rows - 1);
    }
    await settle();
}

/** Intermediate Windows fits must not discard prompt cells while the PTY stays at its old size. */
async function windowsTransientResize() {
    const host = document.createElement('div');
    host.style.cssText = 'width:1200px;height:240px';
    document.body.append(host);
    const term = new Terminal({
        fontFamily: 'monospace',
        fontSize: 15,
        reflowCursorLine: false,
        windowsPty: { backend: 'conpty' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    safeFitTerminal(fit, term);
    const prompt =
        'PS E:\\workspace\\services\\sample-project\\components\\processing-builder-service> ';
    await new Promise<void>((resolve) => term.write(prompt, resolve));
    const cols = term.cols;
    const intro = beginPaneSplitIntro();
    const drag = beginPaneDividerDrag();
    try {
        host.style.width = '240px';
        const deferredIntro = !safeFitTerminal(fit, term);
        endPaneSplitIntro(intro);
        const deferredDrag = !safeFitTerminal(fit, term);
        const duringCols = term.cols;
        host.style.width = '1200px';
        endPaneDividerDrag(drag);
        const fitted = safeFitTerminal(fit, term);
        const retained = term.buffer.active.getLine(0)?.translateToString(true);
        // Counterfactual uses the real xterm resize path that ran before this guard.
        term.resize(24, term.rows);
        term.resize(cols, term.rows);
        const unguarded = term.buffer.active.getLine(0)?.translateToString(true);
        return {
            cols,
            duringCols,
            finalCols: term.cols,
            deferredIntro,
            deferredDrag,
            fitted,
            prompt,
            retained,
            unguarded,
        };
    } finally {
        endPaneSplitIntro(intro);
        endPaneDividerDrag(drag);
        term.dispose();
        host.remove();
    }
}

type PromptReplayStep = (typeof nativePromptCases)[number]['steps'][number] & {
    scrollback?: string[];
    viewportPrefix?: string;
    operations?: Array<{ cols?: number; frame?: string }>;
};
type PromptReplayFixture = Omit<(typeof nativePromptCases)[number], 'steps'> & {
    cleared?: boolean;
    steps: PromptReplayStep[];
};

/** Check the entire cleared viewport and independently allow only recorded scrollback. */
function clearedPromptMatches(
    viewport: string[],
    scrollback: string[],
    prompt: string,
    step: PromptReplayStep,
): boolean {
    return (
        Array.isArray(step.scrollback) &&
        JSON.stringify(scrollback) === JSON.stringify(step.scrollback) &&
        viewport.join('').trimEnd() ===
            ((step.viewportPrefix ?? '') + prompt + step.input).trimEnd()
    );
}

/** Replay real ConPTY 1.25/PSReadLine output; fixtures contain only disposable synthetic input. */
async function replayWindowsPrompt(
    fixture: PromptReplayFixture,
    authenticate = true,
    synchronize = true,
) {
    const host = document.createElement('div');
    host.style.cssText = 'width:1200px;height:600px';
    document.body.append(host);
    const term = new Terminal({
        cols: 132,
        rows: 24,
        reflowCursorLine: false,
        windowsPty: { backend: 'conpty' },
    });
    term.open(host);
    installWindowsPromptResize(term);
    configureWindowsPromptResize(term, authenticate ? fixture.nonce : undefined);
    term.onData((data) => {
        if (synchronize) {
            takeWindowsCursorReport(term, data);
        }
    });
    try {
        for (const step of fixture.steps) {
            const operations = step.operations ?? [
                ...(step.cols ? [step.cols] : []).map((cols) => ({ cols, frame: undefined })),
                ...step.frames.map((frame) => ({ cols: undefined, frame })),
            ];
            for (const operation of operations) {
                if (operation.cols) {
                    const cols = operation.cols;
                    fitWindowsPrompt(term, {
                        proposeDimensions: () => ({ cols, rows: 24 }),
                        fit: () => term.resize(cols, 24),
                    } as FitAddon);
                }
                if (operation.frame) {
                    const bytes = Uint8Array.from(atob(operation.frame), (char) =>
                        char.charCodeAt(0),
                    );
                    await new Promise<void>((resolve) => term.write(bytes, resolve));
                }
            }
            const buffer = term.buffer.active;
            const lines: string[] = [];
            for (let row = fixture.cleared ? buffer.baseY : 1; row < buffer.length; row += 1) {
                lines.push(buffer.getLine(row)?.translateToString(true) ?? '');
            }
            const scrollback: string[] = [];
            if (fixture.cleared) {
                for (let row = 0; row < buffer.baseY; row++) {
                    scrollback.push(buffer.getLine(row)?.translateToString(true) ?? '');
                }
            }
            // Retain internal whitespace: padding gaps and duplicated echo must fail this check.
            const actual = lines.join('').trimEnd();
            const expected = (fixture.prompt + step.input).trimEnd();
            if (
                !(fixture.cleared
                    ? clearedPromptMatches(lines, scrollback, fixture.prompt, step)
                    : actual === expected) ||
                buffer.cursorX !== step.cursorX ||
                buffer.cursorY !== step.cursorY
            ) {
                throw new Error(
                    `${fixture.shell}/${step.name}: native prompt, input or cursor mismatch` +
                        (fixture.cleared
                            ? JSON.stringify({
                                  viewport: lines,
                                  scrollback,
                                  expectedScrollback: step.scrollback,
                                  expected:
                                      (step.viewportPrefix ?? '') + fixture.prompt + step.input,
                              })
                            : ''),
                );
            }
        }
        return fixture.steps.length;
    } finally {
        term.dispose();
        host.remove();
    }
}

/** Idle fits must not pretend that the line editor observed every intermediate width. */
async function windowsIdlePromptReplay() {
    let phases = 0;
    for (const fixture of idlePromptCases) {
        phases += await replayWindowsPrompt(fixture);
    }
    let rejectedControl = false;
    try {
        await replayWindowsPrompt(idlePromptCases[0], true, false);
    } catch (error) {
        rejectedControl = String(error).includes('native prompt, input or cursor mismatch');
    }
    if (!rejectedControl) {
        throw new Error(
            'Missing native cursor synchronization must reproduce the resize regression',
        );
    }
    return { shells: idlePromptCases.length, phases };
}

/** Only a solicited native cursor exchange can commit a narrowed prompt origin. */
async function windowsNativeCursorSync() {
    for (const acknowledged of [false, true]) {
        const host = document.createElement('div');
        document.body.append(host);
        const term = new Terminal({ cols: 132, rows: 24, windowsPty: { backend: 'conpty' } });
        term.open(host);
        installWindowsPromptResize(term);
        const fixture = idlePromptCases[0];
        configureWindowsPromptResize(term, fixture.nonce);
        const write = (text: string) => new Promise<void>((resolve) => term.write(text, resolve));
        const fit = (cols: number) =>
            fitWindowsPrompt(term, {
                proposeDimensions: () => ({ cols, rows: 24 }),
                fit: () => term.resize(cols, 24),
            } as FitAddon);
        const replies: string[] = [];
        term.onData((data) => {
            if (takeWindowsCursorReport(term, data)) {
                replies.push(data);
            }
        });
        try {
            await write(`${fixture.prompt}\x1b]133;B;zync=${fixture.nonce}\x07`);
            fit(30);
            const narrowOrigin = getWindowsPromptInputOrigin(term)!;
            if (acknowledged) {
                await write('\x1b[6n');
            } else if (takeWindowsCursorReport(term, '\x1b[1;2R')) {
                throw new Error('An unsolicited key cannot commit geometry');
            }
            fit(107);
            const expected = acknowledged ? narrowOrigin.col : fixture.prompt.length;
            if (
                getWindowsPromptInputOrigin(term)?.col !== expected ||
                replies.length !== (acknowledged ? 1 : 0)
            ) {
                throw new Error('Prompt geometry must follow the solicited native cursor exchange');
            }
        } finally {
            term.dispose();
            host.remove();
        }
    }
}

/** Replay Ctrl+L during an active editor, with both an empty screen and previous output. */
async function windowsClearedPromptReplay() {
    const step = clearedPromptCases[0].steps[1];
    const prompt = clearedPromptCases[0].prompt;
    const expected = prompt + step.input;
    if (
        !clearedPromptMatches([expected], [], prompt, step) ||
        clearedPromptMatches([expected, expected], [], prompt, step) ||
        clearedPromptMatches(['unexpected output', expected], [], prompt, step) ||
        clearedPromptMatches([expected], ['unexpected history'], prompt, step)
    ) {
        throw new Error(
            'Cleared fixture comparison must reject duplicate echo and unrecorded output/history',
        );
    }
    let phases = 0;
    for (const fixture of clearedPromptCases) {
        phases += await replayWindowsPrompt(fixture);
    }
    return { shells: clearedPromptCases.length, phases };
}

/** Partial, changed and unverified prompts must never revive a stale input boundary. */
async function windowsPromptClearGuards() {
    const host = document.createElement('div');
    document.body.append(host);
    const term = new Terminal({ cols: 80, rows: 24, windowsPty: { backend: 'conpty' } });
    term.open(host);
    installWindowsPromptResize(term);
    const nonce = nativePromptCases[0].nonce;
    configureWindowsPromptResize(term, nonce);
    const write = (text: string) => new Promise<void>((resolve) => term.write(text, resolve));
    const boundary = `\x1b]133;B;zync=${nonce}\x07`;
    try {
        await write(`PS> ${boundary}\x1b[2J\x1b[HPS`);
        if (getWindowsPromptInputOrigin(term)) {
            throw new Error('Partial prompt cannot restore input');
        }
        const foreign = '00000000-0000-4000-8000-000000000002';
        await write(`\x1b]133;B;zync=${foreign}\x07\x1b]133;C;zync=${foreign}\x07`);
        await write('> ');
        if (
            JSON.stringify(getWindowsPromptInputOrigin(term)) !== JSON.stringify({ col: 4, row: 0 })
        ) {
            throw new Error('Exact redraw must restore input at its new position');
        }
        await write('\x1b[3J\x1b[2J\x1b[HOther> ');
        if (getWindowsPromptInputOrigin(term)) {
            throw new Error('A changed prompt must stay conservative');
        }
        resetWindowsPromptResize(term);
        configureWindowsPromptResize(term, nonce);
        await write('\x1b[2J\x1b[HPS> ');
        if (getWindowsPromptInputOrigin(term)) {
            throw new Error('Reset cannot revive a cleared prompt');
        }
        await write(`${boundary}\x1b[2J\x1b[HPS`);
        configureWindowsPromptResize(term, undefined);
        await write('> ');
        if (getWindowsPromptInputOrigin(term)) {
            throw new Error('A missing capability cannot recover input');
        }
    } finally {
        term.dispose();
        host.remove();
    }
}

/** Native transcripts qualify both shells; untrusted markers must retain the conservative policy. */
async function windowsPromptReplay() {
    let phases = 0;
    for (const fixture of nativePromptCases) {
        phases += await replayWindowsPrompt(fixture);
    }
    let rejectedControl = false;
    try {
        await replayWindowsPrompt(nativePromptCases[0], false);
    } catch (error) {
        rejectedControl = String(error).includes('native prompt, input or cursor mismatch');
    }
    if (!rejectedControl) {
        throw new Error('Unauthenticated control did not reproduce the original prompt loss');
    }
    return { shells: nativePromptCases.length, phases };
}

/** Capability arrival, editor exit and alternate screens must bound the special resize policy. */
async function windowsPromptGates() {
    const host = document.createElement('div');
    document.body.append(host);
    const term = new Terminal({
        cols: 132,
        rows: 24,
        reflowCursorLine: false,
        allowProposedApi: true,
        windowsPty: { backend: 'conpty' },
    });
    term.open(host);
    installWindowsPromptResize(term);
    const nonce = nativePromptCases[0].nonce;
    const write = (text: string) => new Promise<void>((resolve) => term.write(text, resolve));
    const modes: Array<boolean | undefined> = [];
    const reports: string[] = [];
    term.onData((data) => {
        if (takeWindowsCursorReport(term, data)) {
            reports.push(data);
        }
    });
    const fit = (cols: number) =>
        fitWindowsPrompt(term, {
            proposeDimensions: () => ({ cols, rows: 24 }),
            fit: () => {
                modes.push(term.options.reflowCursorLine);
                term.resize(cols, 24);
            },
        } as FitAddon);
    try {
        await write(`PS> \x1b]133;B;zync=${nonce}\x07`);
        fit(120); // Marker arrives before native ready.
        if (getWindowsPromptInputOrigin(term)) {
            throw new Error('Unverified input cannot rebase ghost geometry');
        }
        configureWindowsPromptResize(term, nonce);
        fit(100);
        if (
            JSON.stringify(getWindowsPromptInputOrigin(term)) !== JSON.stringify({ col: 4, row: 0 })
        ) {
            throw new Error('Ghost origin must follow the current editor boundary');
        }
        const foreign = '00000000-0000-4000-8000-000000000002';
        await write(`\x1b]133;B;zync=${foreign}\x07\x1b]133;C;zync=${foreign}\x07`);
        if (
            JSON.stringify(getWindowsPromptInputOrigin(term)) !== JSON.stringify({ col: 4, row: 0 })
        ) {
            throw new Error('Foreign markers cannot replace or clear a verified editor boundary');
        }
        if (term.markers.length !== 2) {
            throw new Error('Only the input and prompt-start markers may remain owned');
        }
        await write(`\x1b]133;C;zync=${nonce}\x07`);
        fit(110);
        if (Number(term.markers.length) !== 0) {
            throw new Error('Editor exit must dispose both owned markers');
        }
        if (getWindowsPromptInputOrigin(term)) {
            throw new Error('Editor exit must release ghost geometry');
        }
        await write(`\x1b]133;B;zync=${nonce}\x07\x1b[2J`);
        fit(105);
        if (getWindowsPromptInputOrigin(term)) {
            throw new Error('Screen clears cannot reuse a previous prompt boundary');
        }
        await write(`\x1b[?1049h\x1b]133;B;zync=${nonce}\x07`);
        fit(90);
        await write(`\x1b[?1049l\x1b]133;B;zync=${nonce}\x07`);
        try {
            fitWindowsPrompt(term, {
                proposeDimensions: () => ({ cols: 130, rows: 24 }),
                fit: () => {
                    throw new Error('fixture fit failure');
                },
            } as unknown as FitAddon);
        } catch (error) {
            if (!String(error).includes('fixture fit failure')) {
                throw error;
            }
        }
        fit(130); // A failed fit cannot retain an uncertain editor boundary.
        await write(`\x1b]133;B;zync=${nonce}\x07`);
        resetWindowsPromptResize(term);
        fit(115);
        await write(`\x1b]133;B;zync=${nonce}\x07`);
        configureWindowsPromptResize(term, '00000000-0000-4000-8000-000000000002');
        fit(125);
        await write('\x1b[6n');
        if (reports.length !== 1 || takeWindowsCursorReport(term, '\x1b[1;2R')) {
            throw new Error('Only solicited cursor reports can bypass ghost key tracking');
        }
        resetWindowsPromptResize(term);
        await write(`\x1b]133;B;zync=${nonce}\x07`);
        const deferred = modes.length;
        if (fit(120) || modes.length !== deferred) {
            throw new Error('Early boundary must defer fitting');
        }
        configureWindowsPromptResize(term, undefined);
        if (!fit(120) || getWindowsPromptInputOrigin(term)) {
            throw new Error(
                'Ready without a nonce must release fitting without enabling prompt reflow',
            );
        }
        return modes;
    } finally {
        term.dispose();
        host.remove();
    }
}

/** Empty input at an exact-width prompt needs a real next-row cursor, including at the viewport bottom. */
async function windowsPromptMargins() {
    for (const rows of [24, 2]) {
        const host = document.createElement('div');
        document.body.append(host);
        const term = new Terminal({
            cols: 132,
            rows,
            reflowCursorLine: false,
            windowsPty: { backend: 'conpty' },
        });
        term.open(host);
        installWindowsPromptResize(term);
        term.onData((data) => {
            takeWindowsCursorReport(term, data);
        });
        const nonce = nativePromptCases[0].nonce;
        configureWindowsPromptResize(term, nonce);
        const write = (text: string) => new Promise<void>((resolve) => term.write(text, resolve));
        const prompt = nativePromptCases[0].prompt;
        const prefix = rows === 2 ? 'earlier\r\n' : '';
        const fit = (cols: number) =>
            fitWindowsPrompt(term, {
                proposeDimensions: () => ({ cols, rows }),
                fit: () => term.resize(cols, rows),
            } as FitAddon);
        try {
            await write(`${prefix}${prompt}\x1b]133;B;zync=${nonce}\x07`);
            fit(prompt.length);
            const origin = getWindowsPromptInputOrigin(term);
            if (origin?.col !== 0 || origin.row !== 1 || term.buffer.active.cursorX !== 0) {
                throw new Error('Exact-width empty input must wrap without overwriting the prompt');
            }
            await write('\x1b[6n');
            await write(`\x1b[2;1H# x`);
            fit(132);
            const lines: string[] = [];
            for (let row = 0; row < term.buffer.active.length; row += 1) {
                lines.push(term.buffer.active.getLine(row)?.translateToString(true) ?? '');
            }
            const expected = (rows === 2 ? 'earlier' : '') + prompt + '# x';
            if (lines.join('').trimEnd() !== expected || Number(term.buffer.active.cursorX) !== 3) {
                throw new Error(
                    'Pending-wrap normalization must retain prompt, input and scrollback',
                );
            }
        } finally {
            term.dispose();
            host.remove();
        }
    }
}

const checks = {
    settings,
    start: () => createShell('first', '\x1b[32mappserver@debian:~$ \x1b[0m'),
    split: () => createShell('second', '\x1b[31mroot@split:/tmp# \x1b[0m'),
    addSplit: () => createShell(`split-${shells.length}`, '\x1b[34mnewuser@appliance:~$ \x1b[0m'),
    redraw,
    windowsTransientResize,
    windowsPromptReplay,
    windowsPromptGates,
    windowsPromptMargins,
    windowsClearedPromptReplay,
    windowsPromptClearGuards,
    windowsIdlePromptReplay,
    windowsNativeCursorSync,
    async restore() {
        const first = shells[0];
        first.host.style.display = 'none';
        await settle();
        first.host.style.display = '';
        first.fit.fit();
        applyTerminalTypography(first.id, first.term, settings);
        await redraw();
    },
    async resize() {
        const first = shells[0];
        first.host.style.width = '300px';
        first.fit.fit();
        await redraw();
        first.host.style.width = '420px';
        first.fit.fit();
        await redraw();
    },
    async typography() {
        const first = shells[0];
        applyTerminalTypography(first.id, first.term, { ...settings, fontSize: 19 });
        first.fit.fit();
        await redraw();
        applyTerminalTypography(first.id, first.term, settings);
        first.fit.fit();
        await redraw();
    },
    buffer: () => shells[0].term.buffer.active.getLine(0)?.translateToString(true),
    dispose() {
        for (const { id, term, host } of shells) {
            clearTerminalRendererSession(id, term);
            terminalCache.delete(id);
            term.dispose();
            host.remove();
        }
        shells.length = 0;
    },
};
declare global {
    interface Window {
        splitRendererChecks: typeof checks;
    }
}
window.splitRendererChecks = checks;
