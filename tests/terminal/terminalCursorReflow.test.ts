import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/legacyTerminalEnvironment.js';
import { buildXtermOptions } from '../../src/lib/terminal/xtermOptions.js';

const settings = {
    fontSize: 14,
    fontFamily: 'monospace',
    cursorStyle: 'block' as const,
    lineHeight: 1.2,
};

test('cursor-line redraw remains shell-owned for local Windows and other transports', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: { body: { getAttribute: () => 'dark' } },
    });
    try {
        const local = buildXtermOptions({ settings, theme: {}, windowsLocalPty: true });
        assert.equal(
            local.reflowCursorLine,
            false,
            'Prompt retention alone does not qualify cursor synchronization',
        );
        assert.deepEqual(local.windowsPty, { backend: 'conpty' });
        for (const windowsLocalPty of [undefined, false]) {
            const other = buildXtermOptions({ settings, theme: {}, windowsLocalPty });
            assert.equal(
                other.reflowCursorLine,
                false,
                'SSH, Unix and serial retain shell-owned redraw',
            );
            assert.equal(other.windowsPty, undefined);
        }
    } finally {
        if (descriptor) {
            Object.defineProperty(globalThis, 'document', descriptor);
        } else {
            Reflect.deleteProperty(globalThis, 'document');
        }
    }
});
