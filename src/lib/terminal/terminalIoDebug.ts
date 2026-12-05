/**
 * Optional PTY I/O counters for throughput QA.
 * Enable with localStorage.zyncTerminalIoDebug = '1'. Never logs payloads.
 */
import { terminalCache } from './terminalCache.js';

const FLAG = 'zyncTerminalIoDebug';
const DUMP_MS = 1000;
const FLAG_POLL_MS = 1000;
const WRITES_PER_FRAME_CAP = 600;

let cachedEnabled = false;
let lastFlagCheck = 0;

/** Read the opt-in flag with bounded polling; unavailable storage disables diagnostics. */
export function isTerminalIoDebugEnabled(): boolean {
    const now = Date.now();
    if (now - lastFlagCheck < FLAG_POLL_MS) {
        return cachedEnabled;
    }
    lastFlagCheck = now;
    try {
        cachedEnabled = typeof localStorage !== 'undefined' && localStorage.getItem(FLAG) === '1';
    } catch {
        cachedEnabled = false;
    }
    return cachedEnabled;
}

interface SessionIoStats {
    startedAt: number;
    framesIn: number;
    termWrites: number;
    bytesIn: number;
    termWriteTotalMs: number;
    termWriteMaxMs: number;
    maxPendingBytes: number;
    pendingOutputBytes: number;
    writesThisFrame: number;
    writesPerFrame: number[];
    frameRaf: number | null;
    dumpTimer: ReturnType<typeof setInterval> | null;
}

const sessions = new Map<string, SessionIoStats>();

/** Opaque ownership plus byte count for one frame counted by a diagnostic session. */
export interface TerminalIoFrame {
    readonly session: object;
    readonly payloadBytes: number;
}

/** Lazily allocate bounded counters only after the caller has checked the opt-in flag. */
function getSession(termId: string): SessionIoStats {
    let stats = sessions.get(termId);
    if (!stats) {
        stats = {
            startedAt: Date.now(),
            framesIn: 0,
            termWrites: 0,
            bytesIn: 0,
            termWriteTotalMs: 0,
            termWriteMaxMs: 0,
            maxPendingBytes: 0,
            pendingOutputBytes: 0,
            writesThisFrame: 0,
            writesPerFrame: [],
            frameRaf: null,
            dumpTimer: null,
        };
        sessions.set(termId, stats);
    }
    return stats;
}

/** Select a nearest-rank percentile from an ascending sample list. */
function percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) {
        return 0;
    }
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
    return sorted[idx] ?? 0;
}

/** Report bounded counters and queue state, never input, output or host credentials. */
function dumpSession(termId: string, stats: SessionIoStats): void {
    const elapsedSec = Math.max(0.001, (Date.now() - stats.startedAt) / 1000);
    const sorted = [...stats.writesPerFrame].sort((a, b) => a - b);
    const median = percentile(sorted, 0.5);
    const p95 = percentile(sorted, 0.95);
    const writesPerSec = stats.termWrites / elapsedSec;
    const framesPerSec = stats.framesIn / elapsedSec;
    const cached = terminalCache.get(termId);

    const line = {
        termId,
        framesIn: stats.framesIn,
        termWrites: stats.termWrites,
        bytesIn: stats.bytesIn,
        termWriteTotalMs: Number(stats.termWriteTotalMs.toFixed(2)),
        termWriteMaxMs: Number(stats.termWriteMaxMs.toFixed(2)),
        maxPendingBytes: stats.maxPendingBytes,
        pendingOutputBytes: stats.pendingOutputBytes,
        pendingInputBytes: cached?.pendingInputBytes ?? 0,
        inputInFlightBytes: cached?.inputWrite?.inFlightBytes ?? 0,
        inputWaitingForResize: Boolean(cached?.inputWrite?.running && cached.resizeWrite?.running),
        resizeInFlight: Boolean(cached?.resizeWrite?.running),
        resizeFailed: Boolean(cached?.resizeWrite?.failed),
        uiSize: cached ? { rows: cached.term.rows, cols: cached.term.cols } : null,
        acknowledgedSize: cached?.lastResize ?? null,
        writesPerSec: Number(writesPerSec.toFixed(1)),
        framesPerSec: Number(framesPerSec.toFixed(1)),
        writesPerFrameMedian: median,
        writesPerFrameP95: p95,
    };

    const ipc = (
        window as Window & {
            ipcRenderer?: { invoke: (ch: string, ...args: unknown[]) => Promise<unknown> };
        }
    ).ipcRenderer;
    if (!ipc?.invoke) {
        console.debug('[zync-terminal-io]', line);
        return;
    }
    void ipc.invoke('terminal:flush-stats').then(
        (flushReasons) => {
            console.debug('[zync-terminal-io]', {
                ...line,
                rustFlushReasonsProcessWide: flushReasons,
            });
        },
        () => {
            console.debug('[zync-terminal-io]', line);
        },
    );
}

/** Sample writes per animation frame while diagnostics remain active. */
function pumpVsync(termId: string, stats: SessionIoStats): void {
    if (stats.frameRaf !== null || typeof requestAnimationFrame === 'undefined') {
        return;
    }
    /** Append one bounded sample and stop scheduling when diagnostics end. */
    const tick = () => {
        stats.writesPerFrame.push(stats.writesThisFrame);
        if (stats.writesPerFrame.length > WRITES_PER_FRAME_CAP) {
            stats.writesPerFrame.shift();
        }
        stats.writesThisFrame = 0;
        if (!sessions.has(termId) || !isTerminalIoDebugEnabled()) {
            stats.frameRaf = null;
            return;
        }
        stats.frameRaf = requestAnimationFrame(tick);
    };
    stats.frameRaf = requestAnimationFrame(tick);
}

/** Start one metadata reporting interval and frame sampler for this session. */
function ensureDump(termId: string, stats: SessionIoStats): void {
    if (stats.dumpTimer !== null) {
        return;
    }
    stats.dumpTimer = setInterval(() => {
        if (!isTerminalIoDebugEnabled()) {
            clearTerminalIoDebug(termId);
            return;
        }
        dumpSession(termId, stats);
    }, DUMP_MS);
    pumpVsync(termId, stats);
}

/** Count received output until its parser callback releases the corresponding bytes. */
export function recordChannelFrame(
    termId: string,
    payloadBytes: number,
): TerminalIoFrame | undefined {
    if (!isTerminalIoDebugEnabled()) {
        return;
    }
    const stats = getSession(termId);
    stats.framesIn += 1;
    stats.bytesIn += payloadBytes;
    stats.pendingOutputBytes += payloadBytes;
    stats.maxPendingBytes = Math.max(stats.maxPendingBytes, stats.pendingOutputBytes);
    ensureDump(termId, stats);
    return { session: stats, payloadBytes };
}

/** Release the original session's counted bytes; include latency only for callbacks from the current PTY owner. */
export function recordTermWrite(
    termId: string,
    durationMs: number,
    frame?: TerminalIoFrame,
    countTiming = true,
): void {
    if (!frame) {
        return;
    }
    const stats = sessions.get(termId);
    if (!stats || stats !== frame.session) {
        return;
    }
    stats.pendingOutputBytes = Math.max(0, stats.pendingOutputBytes - frame.payloadBytes);
    if (!countTiming || !isTerminalIoDebugEnabled()) {
        return;
    }
    stats.termWrites += 1;
    stats.termWriteTotalMs += durationMs;
    if (durationMs > stats.termWriteMaxMs) {
        stats.termWriteMaxMs = durationMs;
    }
    stats.writesThisFrame += 1;
    ensureDump(termId, stats);
}

/** Start opt-in metadata logging even when typed input receives no output/echo. */
export function recordTerminalInputQueued(termId: string): void {
    if (!isTerminalIoDebugEnabled()) {
        return;
    }
    ensureDump(termId, getSession(termId));
}

/** Cancel diagnostic timers and discard counters for one terminal session. */
export function clearTerminalIoDebug(termId: string): void {
    const stats = sessions.get(termId);
    if (!stats) {
        return;
    }
    if (stats.dumpTimer !== null) {
        clearInterval(stats.dumpTimer);
    }
    if (stats.frameRaf !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(stats.frameRaf);
    }
    sessions.delete(termId);
}

/** Release every diagnostic session and its scheduled callbacks. */
export function clearAllTerminalIoDebug(): void {
    for (const termId of [...sessions.keys()]) {
        clearTerminalIoDebug(termId);
    }
}
