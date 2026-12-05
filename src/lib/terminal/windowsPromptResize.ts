import type { FitAddon } from '@xterm/addon-fit';
import type { IMarker, Terminal } from '@xterm/xterm';

/** The xterm 6 buffer boundary used only while the current local line editor is active. */
interface ReflowLine {
    isWrapped: boolean;
    hasContent(column: number): number;
    getWidth(column: number): number;
    getTrimmedLength(): number;
}
interface ReflowBuffer {
    x: number;
    y: number;
    ybase: number;
    ydisp: number;
    lines: {
        length: number;
        get(row: number): ReflowLine | undefined;
        splice(start: number, count: number): void;
    };
}
interface InputStart {
    marker: IMarker;
    column: number;
    nonce: string;
    prompt?: string;
    promptStart?: IMarker;
    afterClear?: boolean;
    synchronizedColumn: number;
}
interface PromptState {
    nonce?: string;
    input?: InputStart;
    configured: boolean;
    cursorReportPending?: boolean;
    clearedPrompt?: { text: string; nonce: string };
}
const states = new WeakMap<Terminal, PromptState>();
const MAX_PROMPT_CAPTURE_CELLS = 4096;

/** Dispose the old input boundary whenever editing ends or a new prompt replaces it. */
function clearInput(state: PromptState): void {
    state.input?.marker.dispose();
    state.input?.promptStart?.dispose();
    state.input = undefined;
    state.clearedPrompt = undefined;
}

/** Find the start of the physical wrap group that contains the current prompt boundary. */
function promptStartRow(term: Terminal): number {
    const buffer = term.buffer.active;
    let row = buffer.baseY + buffer.cursorY;
    while (row > 0 && buffer.getLine(row)?.isWrapped) {
        row--;
    }
    return row;
}

/** Capture only a bounded, known prompt prefix; never guess from arbitrary output. */
function promptPrefix(term: Terminal, first = promptStartRow(term)): string | undefined {
    const buffer = term.buffer.active;
    const last = buffer.baseY + buffer.cursorY;
    if ((last - first + 1) * term.cols > MAX_PROMPT_CAPTURE_CELLS) {
        return undefined;
    }
    let text = '';
    for (let row = first; row <= last; row++) {
        text +=
            buffer
                .getLine(row)
                ?.translateToString(false, 0, row === last ? buffer.cursorX : term.cols) ?? '';
    }
    return text.trim() ? text : undefined;
}

/** Ctrl+L redraws inside ReadLine: recover only an exact verified prefix at the cleared viewport origin. */
function recoverClearedPrompt(term: Terminal, state: PromptState): void {
    const pending = state.clearedPrompt;
    const buffer = term.buffer.active;
    if (!pending || pending.nonce !== state.nonce || buffer !== term.buffer.normal) {
        return;
    }
    let text = '';
    let cells = 0;
    for (let row = 0; row <= buffer.cursorY && cells < MAX_PROMPT_CAPTURE_CELLS; row++) {
        const line = buffer.getLine(buffer.baseY + row);
        if (!line) {
            return;
        }
        for (let column = 0; column < term.cols; column++) {
            const cell = line.getCell(column);
            if (!cell || cell.getWidth() === 0) {
                continue;
            }
            cells += cell.getWidth();
            if (cells > MAX_PROMPT_CAPTURE_CELLS) {
                return;
            }
            text += cell.getChars() || ' ';
            if (!pending.text.startsWith(text)) {
                return;
            }
            if (text !== pending.text) {
                continue;
            }
            const inputColumn = column + cell.getWidth();
            if (inputColumn >= term.cols) {
                return; // An ambiguous pending wrap stays conservative.
            }
            const marker = term.registerMarker(row - buffer.cursorY);
            if (marker) {
                state.input = {
                    marker,
                    column: inputColumn,
                    nonce: pending.nonce,
                    prompt: pending.text,
                    promptStart: term.registerMarker(-buffer.cursorY),
                    afterClear: true,
                    synchronizedColumn: inputColumn,
                };
                state.clearedPrompt = undefined;
            }
            return;
        }
    }
}

/** Install once before PTY output; early markers remain inactive until native ready authenticates them. */
export function installWindowsPromptResize(term: Terminal): void {
    if (
        states.has(term) ||
        term.options?.windowsPty?.backend !== 'conpty' ||
        !term.parser?.registerOscHandler
    ) {
        return;
    }
    const state: PromptState = { configured: false };
    states.set(term, state);
    term.parser.registerCsiHandler?.({ final: 'n' }, (params) => {
        if (params.length === 1 && params[0] === 6) {
            state.cursorReportPending = true;
        }
        return false;
    });
    term.parser.registerCsiHandler?.({ final: 'J' }, (params) => {
        if (params[0] === 2 || params[0] === 3) {
            const input = state.input;
            const pending =
                input?.nonce === state.nonce && input?.prompt
                    ? { text: input.prompt, nonce: input.nonce }
                    : state.clearedPrompt;
            clearInput(state);
            state.clearedPrompt = pending;
        }
        return false;
    });
    term.onWriteParsed(() => recoverClearedPrompt(term, state));
    term.parser.registerOscHandler(133, (data) => {
        const match = /^([BC]);zync=([a-f0-9-]{36})$/.exec(data);
        if (!match) {
            return false;
        }
        if (state.configured && match[2] !== state.nonce) {
            return false;
        }
        clearInput(state);
        if (match[1] === 'B' && term.buffer.active === term.buffer.normal) {
            const marker = term.registerMarker();
            if (marker) {
                const buffer = term.buffer.active;
                const start = promptStartRow(term);
                state.input = {
                    marker,
                    column: buffer.cursorX,
                    nonce: match[2],
                    prompt: promptPrefix(term, start),
                    promptStart: term.registerMarker(start - (buffer.baseY + buffer.cursorY)),
                    synchronizedColumn: buffer.cursorX,
                };
            }
        }
        return true;
    });
}

/** Native ownership checks precede this call; absent capabilities retain ordinary xterm fitting. */
export function configureWindowsPromptResize(term: Terminal, nonce?: string): void {
    const state = states.get(term);
    if (!state) {
        return;
    }
    state.nonce = nonce;
    state.configured = true;
    if (state.input?.nonce !== nonce) {
        clearInput(state);
    }
}

/** A new PTY must wait for its own native capabilities instead of reusing the previous editor. */
export function resetWindowsPromptResize(term: Terminal): void {
    const state = states.get(term);
    if (!state) {
        return;
    }
    clearInput(state);
    state.nonce = undefined;
    state.configured = false;
    state.cursorReportPending = false;
}

/** Commit the native-synchronized prompt origin on a solicited reply, without treating it as an edit key. */
export function takeWindowsCursorReport(term: Terminal, data: string): boolean {
    const state = states.get(term);
    if (!state?.cursorReportPending || !/^\x1b\[[1-9]\d*;[1-9]\d*R$/.test(data)) {
        return false;
    }
    state.cursorReportPending = false;
    const input = state.input;
    if (
        input &&
        input.nonce === state.nonce &&
        !input.marker.isDisposed &&
        term.buffer.active === term.buffer.normal
    ) {
        input.synchronizedColumn = input.column;
    }
    return true;
}

/** Rebase ghost geometry to the same live editor boundary after native cursor synchronization. */
export function getWindowsPromptInputOrigin(
    term: Terminal,
): { col: number; row: number } | undefined {
    const state = states.get(term);
    const input = state?.input;
    if (
        !input ||
        input.nonce !== state?.nonce ||
        input.marker.isDisposed ||
        term.buffer.active !== term.buffer.normal
    ) {
        return undefined;
    }
    return { col: input.column, row: input.marker.line - term.buffer.active.baseY };
}

/** Feature-detect the pinned xterm buffer model before changing cursor or wrap metadata. */
function reflowBuffer(term: Terminal): ReflowBuffer | undefined {
    const buffer = (term as unknown as { _core?: { _bufferService?: { buffer?: ReflowBuffer } } })
        ._core?._bufferService?.buffer;
    const line = buffer?.lines?.get?.(buffer.ybase + buffer.y);
    return line &&
        typeof line.hasContent === 'function' &&
        typeof line.getWidth === 'function' &&
        typeof line.getTrimmedLength === 'function'
        ? buffer
        : undefined;
}

/** Count occupied cells as xterm does, excluding padding before a wrapped wide character. */
function rowLength(buffer: ReflowBuffer, row: number, cols: number): number {
    const line = buffer.lines.get(row);
    const next = buffer.lines.get(row + 1);
    return line &&
        next &&
        !line.hasContent(cols - 1) &&
        line.getWidth(cols - 1) === 1 &&
        next.getWidth(0) === 2
        ? cols - 1
        : cols;
}

/** Anchor a cell in its logical line so inserts/deletes and scrollback trimming move it with xterm. */
function anchorCell(
    term: Terminal,
    buffer: ReflowBuffer,
    row: number,
    column: number,
    minimumRow = 0,
) {
    let start = row;
    let offset = column;
    while (start > minimumRow && buffer.lines.get(start)?.isWrapped) {
        start -= 1;
        offset += rowLength(buffer, start, term.cols);
    }
    const marker = term.registerMarker(start - (buffer.ybase + buffer.y));
    return marker ? { marker, offset } : undefined;
}

/** Locate the same cell after wrapping, including wide-character padding at the new width. */
function locateCell(buffer: ReflowBuffer, row: number, offset: number, cols: number) {
    while (buffer.lines.get(row + 1)?.isWrapped) {
        const length = rowLength(buffer, row, cols);
        if (offset < length) {
            break;
        }
        offset -= length;
        row += 1;
    }
    return { row, column: offset };
}

/** Keep an active prompt above the cursor visible when reflow can consume unused bottom rows instead of history. */
function keepPromptVisible(term: Terminal, buffer: ReflowBuffer, firstRow: number): void {
    const count = buffer.ybase - firstRow;
    if (count <= 0 || count >= term.rows || typeof buffer.lines.splice !== 'function') {
        return;
    }
    const end = buffer.lines.length - count;
    if (end <= buffer.ybase + buffer.y) {
        return;
    }
    for (let row = end; row < buffer.lines.length; row++) {
        if (buffer.lines.get(row)?.getTrimmedLength() !== 0) {
            return;
        }
    }
    buffer.lines.splice(end, count);
    buffer.y += count;
    buffer.ybase -= count;
    buffer.ydisp = Math.min(buffer.ydisp, buffer.ybase);
}

/** Materialize a pending wrap so native cursor queries cannot clamp it onto the last prompt character. */
function settleAnchor(
    term: Terminal,
    buffer: ReflowBuffer,
    anchor: { marker: IMarker; offset: number },
) {
    const point = locateCell(buffer, anchor.marker.line, anchor.offset, term.cols);
    if (point.column < term.cols) {
        return point;
    }
    if (point.column !== term.cols) {
        return undefined;
    }
    const next = buffer.lines.get(point.row + 1);
    if (next) {
        if (next.getTrimmedLength() !== 0) {
            return undefined;
        }
        next.isWrapped = true;
    } else {
        const core = (
            term as unknown as {
                _core?: {
                    _bufferService?: { scroll(attributes: unknown, wrapped: boolean): void };
                    _inputHandler?: { getAttrData(): unknown };
                };
            }
        )._core;
        if (
            point.row !== buffer.ybase + term.rows - 1 ||
            typeof core?._bufferService?.scroll !== 'function' ||
            typeof core?._inputHandler?.getAttrData !== 'function'
        ) {
            return undefined;
        }
        core._bufferService.scroll(core._inputHandler.getAttrData(), true);
    }
    if (anchor.marker.isDisposed) {
        return undefined;
    }
    return locateCell(buffer, anchor.marker.line, anchor.offset, term.cols);
}

/**
 * Reflow PowerShell input consistently with the last native-synchronized prompt origin.
 * ConPTY 1.25 synchronizes to this corrected cursor before PSReadLine redraws.
 * xterm's cursor-line option alone neither preserves that boundary nor relocates X.
 */
export function fitWindowsPrompt(term: Terminal, fit: FitAddon): boolean {
    const state = states.get(term);
    const input = state?.input;
    // Native ready is emitted before output starts, but the two IPC deliveries
    // can race. Keep an early editor boundary intact until its nonce is checked.
    if (input && !state?.configured && !input.marker.isDisposed) {
        return false;
    }
    const size =
        input &&
        state?.nonce === input.nonce &&
        !input.marker.isDisposed &&
        term.buffer.active === term.buffer.normal
            ? fit.proposeDimensions()
            : undefined;
    const validSize =
        size &&
        Number.isInteger(size.cols) &&
        size.cols >= 2 &&
        Number.isInteger(size.rows) &&
        size.rows >= 1;
    const buffer = validSize && size.cols !== term.cols ? reflowBuffer(term) : undefined;
    if (!size || !buffer || !input || !state) {
        fit.fit();
        return true;
    }

    const preservePrompt = size.cols > term.cols && input.column === input.synchronizedColumn;
    const minimumRow = preservePrompt ? input.marker.line : 0;
    const inputAnchor = anchorCell(term, buffer, input.marker.line, input.column, minimumRow);
    const cursorAnchor = anchorCell(term, buffer, buffer.ybase + buffer.y, buffer.x, minimumRow);
    if (!inputAnchor || !cursorAnchor) {
        inputAnchor?.marker.dispose();
        cursorAnchor?.marker.dispose();
        fit.fit();
        return true;
    }

    const previousReflow = term.options.reflowCursorLine;
    const previousCols = term.cols;
    const previousRows = term.rows;
    const frozenLines: ReflowLine[] = [];
    try {
        // Preserve a narrowed prompt only after native cursor synchronization.
        // Idle intermediate fits must rejoin it when native never observed their width.
        if (preservePrompt) {
            let start = input.marker.line;
            while (start > 0 && buffer.lines.get(start)?.isWrapped) {
                start -= 1;
            }
            for (let row = start + 1; row <= input.marker.line; row += 1) {
                const line = buffer.lines.get(row);
                if (line?.isWrapped) {
                    frozenLines.push(line);
                    line.isWrapped = false;
                }
            }
        }
        term.options.reflowCursorLine = true;
        fit.fit();
        if (inputAnchor.marker.isDisposed || cursorAnchor.marker.isDisposed) {
            clearInput(state);
            return true;
        }
        const promptRow =
            input.promptStart && !input.promptStart.isDisposed
                ? Math.min(inputAnchor.marker.line, input.promptStart.line)
                : inputAnchor.marker.line;
        if (input.afterClear) {
            keepPromptVisible(term, buffer, promptRow);
        }
        if (!settleAnchor(term, buffer, cursorAnchor) || !settleAnchor(term, buffer, inputAnchor)) {
            clearInput(state);
            return true;
        }
        // Scrolling a pending wrap can trim old rows; resolve both live anchors again.
        const nextInput = locateCell(
            buffer,
            inputAnchor.marker.line,
            inputAnchor.offset,
            term.cols,
        );
        const cursor = locateCell(buffer, cursorAnchor.marker.line, cursorAnchor.offset, term.cols);
        const marker = term.registerMarker(nextInput.row - (buffer.ybase + buffer.y));
        input.marker.dispose();
        state.input = marker
            ? {
                  marker,
                  column: nextInput.column,
                  nonce: input.nonce,
                  prompt: input.prompt,
                  promptStart: input.promptStart,
                  afterClear: input.afterClear,
                  synchronizedColumn: input.synchronizedColumn,
              }
            : undefined;
        if (!marker) {
            input.promptStart?.dispose();
        }
        buffer.x = Math.min(cursor.column, term.cols - 1);
        buffer.y = Math.max(0, Math.min(cursor.row - buffer.ybase, term.rows - 1));
        term.refresh(0, term.rows - 1);
        return true;
    } catch (error) {
        if (term.cols === previousCols && term.rows === previousRows) {
            for (const line of frozenLines) {
                line.isWrapped = true;
            }
        }
        clearInput(state);
        throw error;
    } finally {
        term.options.reflowCursorLine = previousReflow;
        inputAnchor.marker.dispose();
        cursorAnchor.marker.dispose();
    }
}
