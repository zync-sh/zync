import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from '@xterm/xterm';

import {
    beginPaneDividerDrag,
    beginPaneSplitIntro,
    endPaneDividerDrag,
    endPaneSplitIntro,
    safeFitTerminal,
} from '../../src/lib/terminal/terminalFit.js';

/** Exercise the fit policy without a browser, native shell or render timers. */
function fixture(windowsLocalPty = true) {
    let fits = 0;
    const fit = {
        fit: () => {
            fits += 1;
        },
    } as unknown as FitAddon;
    const term = {
        element: { isConnected: true, clientWidth: 400, clientHeight: 200 },
        _core: { _renderService: {} },
        options: windowsLocalPty ? { windowsPty: { backend: 'conpty' } } : {},
    } as unknown as Terminal;
    return { fit, term, fits: () => fits };
}

test('local ConPTY fits wait for all pane holds to end', () => {
    const { fit, term, fits } = fixture();
    assert.equal(safeFitTerminal(fit, term), true);
    const intro = beginPaneSplitIntro();
    const drag = beginPaneDividerDrag();
    try {
        assert.equal(safeFitTerminal(fit, term), false);
        endPaneSplitIntro(intro);
        assert.equal(safeFitTerminal(fit, term), false);
        assert.equal(fits(), 1, 'No intermediate xterm resize while native resize is held');
    } finally {
        endPaneSplitIntro(intro);
        endPaneDividerDrag(drag);
    }
    assert.equal(safeFitTerminal(fit, term), true);
    assert.equal(fits(), 2, 'Final geometry fits once native resize can follow');
});

test('new local ConPTY terminals obtain initial geometry during a split', () => {
    const { fit, term, fits } = fixture();
    const intro = beginPaneSplitIntro();
    try {
        assert.equal(safeFitTerminal(fit, term), true);
        assert.equal(safeFitTerminal(fit, term), false);
        assert.equal(fits(), 1, 'Initial fit remains available before PTY creation');
    } finally {
        endPaneSplitIntro(intro);
    }
});

test('remote and Unix terminals keep visual fitting during divider drags', () => {
    const { fit, term, fits } = fixture(false);
    const drag = beginPaneDividerDrag();
    try {
        assert.equal(safeFitTerminal(fit, term), true);
        assert.equal(fits(), 1);
    } finally {
        endPaneDividerDrag(drag);
    }
});

test('the last hold schedules a final fit without a ResizeObserver notification', () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const frames: FrameRequestCallback[] = [];
    const events = new EventTarget();
    const { fit, term, fits } = fixture();
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
            requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
            dispatchEvent: (event: Event) => events.dispatchEvent(event),
        },
    });
    events.addEventListener('zync:pane-resize-end', () => safeFitTerminal(fit, term));
    const intro = beginPaneSplitIntro();
    const drag = beginPaneDividerDrag();
    let next: symbol | undefined;
    try {
        safeFitTerminal(fit, term);
        assert.equal(safeFitTerminal(fit, term), false);
        endPaneSplitIntro(intro);
        assert.equal(frames.length, 0, 'An overlapping hold keeps fitting deferred');
        endPaneDividerDrag(drag);
        endPaneDividerDrag(drag);
        endPaneSplitIntro(Symbol('unowned'));
        assert.equal(frames.length, 1, 'Only the actual final release schedules a frame');
        assert.equal(fits(), 1, 'Final layout is measured after the caller commits');
        frames.shift()!(0);
        assert.equal(fits(), 2, 'A final fit needs no new DOM size change');
        next = beginPaneSplitIntro();
        endPaneSplitIntro(next);
        next = beginPaneDividerDrag();
        frames.shift()!(0);
        assert.equal(fits(), 2, 'A new hold blocks an already scheduled notification');
        endPaneDividerDrag(next);
        frames.shift()!(0);
        assert.equal(fits(), 3, 'Cancellation/cleanup can release the new final hold');
    } finally {
        endPaneSplitIntro(intro);
        endPaneDividerDrag(drag);
        endPaneDividerDrag(next);
        for (const frame of frames.splice(0)) {
            frame(0);
        }
        if (previous) {
            Object.defineProperty(globalThis, 'window', previous);
        } else {
            Reflect.deleteProperty(globalThis, 'window');
        }
    }
});
