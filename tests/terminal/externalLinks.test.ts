import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import './helpers/legacyTerminalEnvironment.js';
import {
    createTerminalLinkHandler,
    handleTerminalLinkActivation,
    openExternalHttpUrl,
    parseExternalHttpUrl,
} from '../../src/lib/externalLinks.js';
import { buildXtermOptions } from '../../src/lib/terminal/xtermOptions.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Install a temporary global window double and restore the previous descriptor on cleanup. */
function withWindowDouble(
    value: Record<string, unknown> | undefined,
    run: () => void | Promise<void>,
): Promise<void> {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    if (value === undefined) {
        Reflect.deleteProperty(globalThis, 'window');
    } else {
        Object.defineProperty(globalThis, 'window', {
            configurable: true,
            value,
        });
    }

    return Promise.resolve()
        .then(run)
        .finally(() => {
            if (previous) {
                Object.defineProperty(globalThis, 'window', previous);
            } else {
                Reflect.deleteProperty(globalThis, 'window');
            }
        });
}

test('parseExternalHttpUrl accepts normalized HTTP(S) URLs and rejects unsafe schemes', () => {
    assert.equal(
        parseExternalHttpUrl('  https://github.com/zync-sh/zync?tab=readme#top  '),
        'https://github.com/zync-sh/zync?tab=readme#top',
    );
    assert.equal(
        parseExternalHttpUrl('HTTP://localhost:3000/status'),
        'http://localhost:3000/status',
    );

    const rejected = [
        null,
        undefined,
        '',
        '   ',
        '/relative/path',
        'file:///etc/passwd',
        'file:///C:/Windows/System32/calc.exe',
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox(1)',
        'ms-msdt:/id',
        'https://example.com/\nline-break',
        'https://example.com/\u0000null',
    ];
    for (const candidate of rejected) {
        assert.equal(
            parseExternalHttpUrl(candidate),
            null,
            `expected rejection for ${String(candidate)}`,
        );
    }
});

test('openExternalHttpUrl invokes shell:open for valid URLs and handles failures safely', async () => {
    const calls: Array<{ channel: string; args: unknown[] }> = [];
    await withWindowDouble(
        {
            ipcRenderer: {
                invoke: async (channel: string, ...args: unknown[]) => {
                    calls.push({ channel, args });
                },
            },
        },
        async () => {
            assert.equal(await openExternalHttpUrl('https://zync.thesudoer.in/docs'), true);
            assert.deepEqual(calls, [
                { channel: 'shell:open', args: ['https://zync.thesudoer.in/docs'] },
            ]);

            assert.equal(await openExternalHttpUrl('file:///etc/hosts'), false);
            assert.equal(calls.length, 1);
        },
    );

    await withWindowDouble(undefined, async () => {
        assert.equal(await openExternalHttpUrl('https://zync.thesudoer.in'), false);
    });

    const originalError = console.error;
    const errors: unknown[][] = [];
    console.error = (...args: unknown[]) => {
        errors.push(args);
    };
    try {
        await withWindowDouble(
            {
                ipcRenderer: {
                    invoke: async () => {
                        throw new Error('opener unavailable');
                    },
                },
            },
            async () => {
                assert.equal(await openExternalHttpUrl('https://zync.thesudoer.in'), false);
                assert.equal(errors.length, 1);
            },
        );
    } finally {
        console.error = originalError;
    }
});

test('terminal link handlers route HTTP(S) links through shell:open instead of window.open', async () => {
    const calls: Array<{ channel: string; url: unknown }> = [];
    let windowOpenCalls = 0;
    const fakeEvent = {} as MouseEvent;
    const fakeRange = { start: { x: 1, y: 1 }, end: { x: 20, y: 1 } };

    await withWindowDouble(
        {
            open: () => {
                windowOpenCalls += 1;
                return null;
            },
            ipcRenderer: {
                invoke: async (channel: string, url: unknown) => {
                    calls.push({ channel, url });
                },
            },
        },
        async () => {
            handleTerminalLinkActivation(fakeEvent, 'https://example.com/terminal');

            const handler = createTerminalLinkHandler();
            assert.equal(handler.allowNonHttpProtocols, false);
            handler.activate(fakeEvent, 'http://127.0.0.1:8080/health', fakeRange);
            handler.activate(fakeEvent, 'javascript:alert(1)', fakeRange);

            const options = buildXtermOptions({
                settings: {
                    fontSize: 14,
                    fontFamily: 'monospace',
                    cursorStyle: 'block',
                    lineHeight: 1.2,
                },
                theme: {},
            });
            assert.ok(
                options.linkHandler,
                'buildXtermOptions should register an OSC 8 linkHandler',
            );
            assert.equal(options.linkHandler.allowNonHttpProtocols, false);
            options.linkHandler.activate(fakeEvent, 'https://example.com/osc8', fakeRange);

            await Promise.resolve();

            assert.equal(windowOpenCalls, 0);
            assert.deepEqual(calls, [
                { channel: 'shell:open', url: 'https://example.com/terminal' },
                { channel: 'shell:open', url: 'http://127.0.0.1:8080/health' },
                { channel: 'shell:open', url: 'https://example.com/osc8' },
            ]);
        },
    );
});

test('all terminal surfaces attach WebLinksAddon with the external browser handler', () => {
    const terminalFiles = [
        'src/components/terminal/useTerminalLifecycle.ts',
        'src/features/serial/ui/useSerialTerminal.ts',
        'src/components/plugins/PluginTerminalLayer.tsx',
    ];

    for (const relativePath of terminalFiles) {
        const source = fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
        assert.equal(
            /new\s+WebLinksAddon\(\s*\)/.test(source),
            false,
            `${relativePath} must not construct WebLinksAddon with the default window.open handler`,
        );
        assert.match(
            source,
            /new\s+WebLinksAddon\(\s*handleTerminalLinkActivation\s*\)/,
            `${relativePath} must wire WebLinksAddon to handleTerminalLinkActivation`,
        );
    }
});
