import assert from 'node:assert/strict';

import { type TerminalCache, terminalCache } from '../../src/lib/terminal/terminalCache.js';
import {
    clearAllTerminalIoDebug,
    clearTerminalIoDebug,
    recordChannelFrame,
    recordTerminalInputQueued,
    recordTermWrite,
} from '../../src/lib/terminal/terminalIoDebug.js';

const keys = [
    'window',
    'localStorage',
    'setInterval',
    'clearInterval',
    'requestAnimationFrame',
    'cancelAnimationFrame',
] as const;
const descriptors = keys.map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
);
const originalNow = Date.now;
const originalDebug = console.debug;
const timers = new Map<number, () => void>();
const frames = new Set<number>();
const logs: Record<string, unknown>[] = [];
let clock = 10_000;
let enabled = false;
let storageBlocked = false;
let serial = 0;

try {
    Date.now = () => clock;
    console.debug = (_prefix, value: Record<string, unknown>) => {
        logs.push(value);
    };
    Object.defineProperties(globalThis, {
        window: { configurable: true, value: {} },
        localStorage: {
            configurable: true,
            value: {
                getItem() {
                    if (storageBlocked) {
                        throw new Error('Storage unavailable');
                    }
                    return enabled ? '1' : null;
                },
            },
        },
        setInterval: {
            configurable: true,
            value: (callback: () => void) => {
                timers.set(++serial, callback);
                return serial;
            },
        },
        clearInterval: { configurable: true, value: (id: number) => timers.delete(id) },
        requestAnimationFrame: {
            configurable: true,
            value: () => {
                frames.add(++serial);
                return serial;
            },
        },
        cancelAnimationFrame: { configurable: true, value: (id: number) => frames.delete(id) },
    });
    recordTerminalInputQueued('debug-fixture');
    const untracked = recordChannelFrame('debug-fixture', 100);
    assert.equal(timers.size, 0, 'Disabled diagnostics create no timers');
    assert.equal(frames.size, 0);

    enabled = true;
    clock += 2000;
    terminalCache.set('debug-fixture', {
        term: { cols: 80, rows: 24 },
        pendingInput: 'fixture-secret',
        pendingInputBytes: 14,
        inputWrite: { running: true, waitingForResize: true, inFlightBytes: 0 },
        resizeWrite: { running: true, failed: false },
        lastResize: { cols: 120, rows: 40 },
    } as TerminalCache);
    recordTerminalInputQueued('debug-fixture');
    assert.equal(timers.size, 1, 'Typing without echo starts opt-in diagnostics');
    const dump = [...timers.values()][0];
    dump();
    assert.equal(logs[0].pendingInputBytes, 14);
    assert.equal(logs[0].inputWaitingForResize, true);
    assert.deepEqual(logs[0].acknowledgedSize, { cols: 120, rows: 40 });
    assert.deepEqual(logs[0].uiSize, { cols: 80, rows: 24 });

    const writer = terminalCache.get('debug-fixture')!.inputWrite!;
    writer.waitingForResize = false;
    writer.inFlightBytes = 14;
    dump();
    assert.equal(
        logs.pop()!.inputWaitingForResize,
        false,
        'Concurrent input delivery and resizing are not a resize-barrier wait',
    );
    writer.waitingForResize = true;
    dump();
    assert.equal(
        logs.pop()!.inputWaitingForResize,
        true,
        'An explicit resize-barrier wait is reported',
    );
    writer.waitingForResize = false;

    const first = recordChannelFrame('debug-fixture', 100);
    const second = recordChannelFrame('debug-fixture', 200);
    recordTermWrite('debug-fixture', 12, first);
    dump();
    assert.equal(logs[1].pendingOutputBytes, 200);
    assert.equal(logs[1].maxPendingBytes, 300, 'Peak backlog includes all unparsed frames');
    assert.equal(logs[1].termWriteMaxMs, 12);
    assert.equal(
        JSON.stringify(logs).includes('fixture-secret'),
        false,
        'No input/output text is logged',
    );
    recordTermWrite('debug-fixture', 3, second);
    dump();
    assert.equal(logs[2].pendingOutputBytes, 0);

    const oldFrame = recordChannelFrame('debug-fixture', 100);
    clearTerminalIoDebug('debug-fixture');
    recordTermWrite('debug-fixture', 20, oldFrame);
    assert.equal(timers.size, 0, 'An old callback cannot recreate a cleared diagnostic session');
    const current = recordChannelFrame('debug-fixture', 200);
    const currentDump = [...timers.values()][0];
    recordTermWrite('debug-fixture', 20, oldFrame);
    recordTermWrite('debug-fixture', 20, untracked);
    currentDump();
    assert.equal(
        logs.at(-1)!.pendingOutputBytes,
        200,
        'Old and untracked callbacks cannot debit new output',
    );
    assert.equal(logs.at(-1)!.termWrites, 0, 'Old callbacks do not pollute new-session latency');
    recordTermWrite('debug-fixture', 4, current);
    currentDump();
    assert.equal(logs.at(-1)!.pendingOutputBytes, 0);

    const pendingDuringDisable = recordChannelFrame('debug-fixture', 80);
    enabled = false;
    clock += 2000;
    recordTermWrite('debug-fixture', 3, pendingDuringDisable);
    enabled = true;
    clock += 2000;
    currentDump();
    assert.equal(
        logs.at(-1)!.pendingOutputBytes,
        0,
        'Tracked completion releases its own bytes while logging is disabled',
    );

    enabled = false;
    clock += 2000;
    currentDump();
    assert.equal(timers.size, 0, 'Disabling diagnostics clears periodic work');
    assert.equal(frames.size, 0);
    // Enabling diagnostics after an untracked receipt must not charge its callback
    // against the tracked frame that arrived in the new session.
    const disabledFrame = recordChannelFrame('debug-fixture', 50);
    enabled = true;
    clock += 2000;
    const enabledFrame = recordChannelFrame('debug-fixture', 75);
    recordTermWrite('debug-fixture', 9, disabledFrame);
    const enabledDump = [...timers.values()][0];
    enabledDump();
    assert.equal(logs.at(-1)!.pendingOutputBytes, 75);
    recordTermWrite('debug-fixture', 2, enabledFrame);
    enabledDump();
    assert.equal(logs.at(-1)!.pendingOutputBytes, 0);
    const timingsBeforeReplacement = logs.at(-1)!.termWrites;
    const replacedFrame = recordChannelFrame('debug-fixture', 60);
    recordTermWrite('debug-fixture', 999, replacedFrame, false);
    enabledDump();
    assert.equal(
        logs.at(-1)!.pendingOutputBytes,
        0,
        'A replaced PTY releases its original counted bytes',
    );
    assert.equal(
        logs.at(-1)!.termWrites,
        timingsBeforeReplacement,
        'Replaced PTY completions do not add latency samples',
    );
    clearTerminalIoDebug('debug-fixture');
    enabled = true;
    storageBlocked = true;
    clock += 2000;
    recordTerminalInputQueued('debug-fixture');
    assert.equal(timers.size, 0, 'Unavailable storage leaves diagnostics disabled');
    console.log(
        'Terminal diagnostics opt-in, input stalls, parser backlog, privacy and cleanup checks passed.',
    );
} finally {
    clearAllTerminalIoDebug();
    terminalCache.delete('debug-fixture');
    Date.now = originalNow;
    console.debug = originalDebug;
    for (const [key, descriptor] of descriptors) {
        if (descriptor) {
            Object.defineProperty(globalThis, key, descriptor);
        } else {
            Reflect.deleteProperty(globalThis, key);
        }
    }
}
