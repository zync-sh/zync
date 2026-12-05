import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal as XTerm } from '@xterm/xterm';

import { fitWindowsPrompt } from './windowsPromptResize.js';

/** A new shell still needs its initial cell geometry before its first PTY spawn. */
const fittedTerminals = new WeakSet<XTerm>();

/** True when the xterm host element is connected and has non-zero layout size. */
export function isTerminalDomMeasurable(term: XTerm | null | undefined): boolean {
    const element = term?.element;
    if (!element?.isConnected) {
        return false;
    }

    return element.clientWidth > 0 && element.clientHeight > 0;
}

/** True when xterm has a live DOM host and render service (safe to call FitAddon.fit). */
export function isTerminalFitReady(
    term: XTerm | null | undefined,
    fitAddon: FitAddon | null | undefined,
): boolean {
    if (!term || !fitAddon) {
        return false;
    }

    if (!isTerminalDomMeasurable(term)) {
        return false;
    }

    const core = (term as { _core?: { _renderService?: unknown } })._core;
    return Boolean(core?._renderService);
}

/** Fit measurable terminals; defer local ConPTY reflow until the native size can follow. */
export function safeFitTerminal(
    fitAddon: FitAddon | null | undefined,
    term?: XTerm | null,
): boolean {
    if (!fitAddon || !isTerminalFitReady(term ?? null, fitAddon)) {
        return false;
    }

    // Native resize is held during pane animations/drags. Reflowing only xterm
    // would lose prompt cells at sizes the Windows console never observes.
    if (
        term &&
        fittedTerminals.has(term) &&
        isPaneSizeTransient() &&
        term.options?.windowsPty?.backend === 'conpty'
    ) {
        return false;
    }

    try {
        if (term) {
            if (!fitWindowsPrompt(term, fitAddon)) {
                return false;
            }
        } else {
            fitAddon.fit();
        }
        if (term) {
            fittedTerminals.add(term);
        }
        return true;
    } catch {
        return false;
    }
}

export interface ResizeScheduleOptions {
    forceSync?: boolean;
    /** If false, fit the UI only — do not send SIGWINCH to the PTY. */
    syncBackend?: boolean;
    /** If true, run immediately without debounce (e.g. post-setup or explicit user action). */
    immediate?: boolean;
}

/** Divider drag and split intro share this so PTY SIGWINCH waits until the size settles. */
const paneTransientHolds = new Set<symbol>();
let paneSettledFrame: number | null = null;

export type PaneTransientHold = symbol;

/** Acquire an independent hold while a pane layout is changing. */
function beginPaneTransient(): PaneTransientHold {
    const hold = Symbol('pane-transient');
    paneTransientHolds.add(hold);
    return hold;
}

/** Refit after the last hold, including cancellation/unmount without another DOM resize. */
function endPaneTransient(hold?: PaneTransientHold | null): void {
    if (
        !hold ||
        !paneTransientHolds.delete(hold) ||
        paneTransientHolds.size !== 0 ||
        typeof window === 'undefined' ||
        typeof window.requestAnimationFrame !== 'function'
    ) {
        return;
    }
    if (paneSettledFrame !== null) {
        return;
    }
    // Let the caller commit or roll back its final layout before measuring it.
    paneSettledFrame = window.requestAnimationFrame(() => {
        paneSettledFrame = null;
        if (paneTransientHolds.size === 0) {
            window.dispatchEvent(new Event('zync:pane-resize-end'));
        }
    });
}

/** Hold native resizing until this divider drag finishes. */
export function beginPaneDividerDrag(): PaneTransientHold {
    return beginPaneTransient();
}

/** Release this drag hold and schedule final geometry when all holds end. */
export function endPaneDividerDrag(hold?: PaneTransientHold | null): void {
    endPaneTransient(hold);
}

/** Hold native resizing through the new pane introduction animation. */
export function beginPaneSplitIntro(): PaneTransientHold {
    return beginPaneTransient();
}

/** @returns true when no divider drag or split intro is still holding PTY resize. */
export function endPaneSplitIntro(hold?: PaneTransientHold | null): boolean {
    endPaneTransient(hold);
    return paneTransientHolds.size === 0;
}

/** Report whether any pane animation or divider drag still holds resizing. */
export function isPaneSizeTransient(): boolean {
    return paneTransientHolds.size > 0;
}

/** True while a divider drag *or* split intro is in flight (PTY SIGWINCH held). */
export function isPaneDividerDragging(): boolean {
    return isPaneSizeTransient();
}

export interface ResizeScheduler {
    schedule: (options?: ResizeScheduleOptions) => void;
    cancel: () => void;
}

/**
 * Trailing-edge debounced resize scheduler (60ms default).
 * Unifies the multiple fit/sync call sites per the terminal roadmap (P1 5.2).
 */
export function createResizeScheduler(
    refit: (options?: { forceSync?: boolean; syncBackend?: boolean }) => void,
    delay = 60,
): ResizeScheduler {
    let timer: ReturnType<typeof setTimeout> | null = null;

    /** Run the latest resize request after releasing the debounce timer. */
    const run = (opts?: { forceSync?: boolean; syncBackend?: boolean }) => {
        timer = null;
        refit(opts);
    };

    return {
        /** Coalesce resize requests, or execute an explicitly immediate request. */
        schedule(options) {
            const immediate = options?.immediate ?? false;
            const force = options?.forceSync ?? false;
            const syncBackend = options?.syncBackend ?? true;

            if (immediate) {
                if (timer) {
                    clearTimeout(timer);
                    timer = null;
                }
                run({ forceSync: force, syncBackend });
                return;
            }

            if (timer) {
                clearTimeout(timer);
            }
            timer = setTimeout(() => run({ forceSync: force, syncBackend }), delay);
        },
        /** Cancel pending work without changing the terminal geometry. */
        cancel() {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
        },
    };
}
