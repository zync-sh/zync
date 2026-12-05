import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { build } from 'esbuild';

import type {} from './rendererSplit.browser';

const { chromium } = await import(process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core');
const bundle = await build({
    entryPoints: [path.resolve('tests/terminal/rendererSplit.browser.ts')],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    plugins: [
        {
            name: 'isolated-terminal-settings',
            setup(builder) {
                builder.onResolve({ filter: /store\/useAppStore(?:\.js)?$/ }, () => ({
                    path: 'store',
                    namespace: 'split-fixture',
                }));
                builder.onLoad({ filter: /.*/, namespace: 'split-fixture' }, () => ({
                    contents:
                        'export const useAppStore = { getState: () => ({ settings: { terminal: window.splitRendererChecks.settings } }) };',
                }));
            },
        },
    ],
});
const browser = await chromium.launch({
    headless: true,
    ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
});
try {
    const page = await browser.newPage({
        viewport: { width: 1000, height: 600 },
        deviceScaleFactor: 1,
    });
    const errors: string[] = [];
    page.on('pageerror', (error: Error) => errors.push(error.message));
    await page.setContent(
        '<!doctype html><body style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start"></body>',
    );
    await page.addStyleTag({
        content: await readFile('node_modules/@xterm/xterm/css/xterm.css', 'utf8'),
    });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.evaluate(() => window.splitRendererChecks.start());
    const first = page.locator('[data-shell="first"]');
    const original = await first.screenshot({ path: '.tmp-agent-tests/terminal-split-before.png' });
    await page.evaluate(() => window.splitRendererChecks.split());
    await page.evaluate(() => window.splitRendererChecks.redraw());
    assert.equal(
        await page.evaluate(() => window.splitRendererChecks.buffer()),
        'appserver@debian:~$ ',
    );
    const afterSplit = await first.screenshot({
        path: '.tmp-agent-tests/terminal-split-after.png',
    });
    assert.ok(
        afterSplit.equals(original),
        'Opening a split must preserve the original prompt pixels',
    );
    for (let count = 0; count < 2; count++) {
        await page.evaluate(() => window.splitRendererChecks.addSplit());
        await page.evaluate(() => window.splitRendererChecks.redraw());
        assert.ok(
            (await first.screenshot()).equals(original),
            'Additional splits must preserve prompt pixels',
        );
    }
    await page.evaluate(() => window.splitRendererChecks.resize());
    assert.ok(
        (await first.screenshot()).equals(original),
        'Resize and restore must preserve prompt pixels',
    );
    const second = page.locator('[data-shell="second"]');
    const secondOriginal = await second.screenshot();
    await page.evaluate(() => window.splitRendererChecks.typography());
    assert.ok(
        (await first.screenshot()).equals(original),
        'Font changes must restore the original prompt pixels',
    );
    assert.ok(
        (await second.screenshot()).equals(secondOriginal),
        'Font changes must not corrupt a sibling prompt',
    );
    await page.evaluate(() => window.splitRendererChecks.restore());
    assert.ok(
        (await first.screenshot()).equals(original),
        'Hide/show must preserve the prompt pixels',
    );
    assert.deepEqual(errors, []);
    await page.evaluate(() => window.splitRendererChecks.dispose());
    const transient = await page.evaluate(() =>
        window.splitRendererChecks.windowsTransientResize(),
    );
    assert.equal(transient.deferredIntro, true);
    assert.equal(transient.deferredDrag, true);
    assert.equal(
        transient.duringCols,
        transient.cols,
        'Windows cell geometry stays at the native size during holds',
    );
    assert.equal(transient.fitted, true);
    assert.equal(transient.finalCols, transient.cols);
    assert.equal(
        transient.retained,
        transient.prompt,
        'Transient resize must retain every prompt character',
    );
    assert.notEqual(
        transient.unguarded,
        transient.prompt,
        'Control must reproduce xterm prompt clipping without the guard',
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(await page.evaluate(() => window.splitRendererChecks.windowsPromptReplay()), {
        shells: 2,
        phases: 36,
    });
    assert.deepEqual(await page.evaluate(() => window.splitRendererChecks.windowsPromptGates()), [
        true,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
    ]);
    await page.evaluate(() => window.splitRendererChecks.windowsPromptMargins());
    assert.deepEqual(
        await page.evaluate(() => window.splitRendererChecks.windowsClearedPromptReplay()),
        { shells: 4, phases: 72 },
    );
    await page.evaluate(() => window.splitRendererChecks.windowsPromptClearGuards());
    assert.deepEqual(
        await page.evaluate(() => window.splitRendererChecks.windowsIdlePromptReplay()),
        { shells: 4, phases: 78 },
    );
    await page.evaluate(() => window.splitRendererChecks.windowsNativeCursorSync());
    assert.deepEqual(errors, []);
    console.log(
        'Split glyphs, native cursor synchronization and exact viewport/history checks pass (186 native phases).',
    );
} finally {
    await browser.close();
}
