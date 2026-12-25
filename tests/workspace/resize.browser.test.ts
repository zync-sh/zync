import assert from 'node:assert/strict';

import react from '@vitejs/plugin-react';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');
const sidebar = 'tests/sidebarResize.browser.html';
const regions = 'tests/paneRegions.browser.html';
const divider = 'tests/workspace/dividerPreview.browser.html';

/** Returning to an older preview must replace the pending ratio before pointer release. */
async function checkDelayedPreview(page: Page) {
    const handle = page.getByRole('separator', { name: 'Resize panes' });
    await handle.waitFor();
    const box = await handle.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y);
    await page.mouse.move(x + 80, y);
    await page.locator('[role="separator"][aria-valuenow="60"]').waitFor();
    await page.mouse.move(x + 40, y);
    await page.mouse.move(x + 40, y + 1);
    await page.mouse.up();
    await page.locator('output').filter({ hasText: '0.6' }).waitFor();
    assert.deepEqual(JSON.parse(await page.locator('output').innerText()), [0.6, 0.7, 0.6]);
}

/** Wait for the batched preview and its layout observers to finish. */
async function settle(page: Page) {
    await page.evaluate(
        () =>
            new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
    );
}

/** Drag from just inside the edge of the hit area. The seam should move only by the pointer delta. */
async function checkGrabOffset(page: Page, region: string, vertical: boolean) {
    await page.getByRole('button', { name: 'Move plugin: ' + region }).click();
    const handle = page.getByRole('separator', { name: 'Resize ' + region.replace('-', ' ') });
    await handle.waitFor();
    await settle(page);
    const before = await handle.boundingBox();
    assert.ok(before);
    const x = before.x + before.width / 2 + (vertical ? 0 : 6);
    const y = before.y + before.height / 2 + (vertical ? 6 : 0);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + (vertical ? 0 : 12), y + (vertical ? 12 : 0));
    await settle(page);
    const after = await handle.boundingBox();
    await page.mouse.up();
    assert.ok(after);
    const delta = vertical ? after.y - before.y : after.x - before.x;
    assert.ok(Math.abs(delta - 12) < 0.5, region + ' moved ' + delta + 'px for a 12px drag');
}

/** Verify both shells stop publishing repeated values at a limit and respond as soon as the drag reverses. */
async function checkLimit(page: Page, label: string, direction: number) {
    const handle = page.getByRole('separator', { name: label });
    const box = await handle.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const value = Number(await handle.getAttribute('aria-valuenow'));
    const min = Number(await handle.getAttribute('aria-valuemin'));
    const limit = x + direction * (min - value);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(limit - direction * 8, y);
    await settle(page);
    assert.equal(Number(await handle.getAttribute('aria-valuenow')), min);
    const mutations = await handle.evaluateHandle((node) => {
        let count = 0;
        const observer = new MutationObserver((entries) => {
            count += entries.length;
        });
        observer.observe(node, { attributeFilter: ['aria-valuenow'] });
        return () => {
            observer.disconnect();
            return count;
        };
    });
    await page.mouse.move(limit - direction * 32, y, { steps: 5 });
    await settle(page);
    const writes = await mutations.evaluate((stop) => stop());
    await mutations.dispose();
    await page.mouse.move(limit + direction * 16, y);
    await page.mouse.up();
    await settle(page);
    assert.equal(Number(await handle.getAttribute('aria-valuenow')), min + 16);
    assert.equal(writes, 0, label + ' repeated writes while clamped');
}

const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-resize-tests',
    server: { host: '127.0.0.1', port: 0, watch: null },
    optimizeDeps: { entries: [sidebar, regions, divider], exclude: ['@enjoys/context-engine'] },
});
let browser: Browser | undefined;
try {
    await server.listen();
    const base = server.resolvedUrls!.local[0];
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.route('**/*', (route) =>
        route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    await page.goto(new URL(divider, base).href);
    await checkDelayedPreview(page);
    await page.goto(new URL(regions, base).href);
    await checkGrabOffset(page, 'primary-sidebar', false);
    await checkGrabOffset(page, 'secondary-sidebar', false);
    await checkGrabOffset(page, 'bottom-panel', true);
    await page.goto(new URL(sidebar, base).href);
    await page.getByRole('separator', { name: 'Resize primary sidebar' }).waitFor();
    await checkLimit(page, 'Resize primary sidebar', 1);
    await checkLimit(page, 'Resize AI panel', -1);
    await page.getByText('Run shared resize checks').click();
    await page.waitForFunction(() =>
        document.querySelector('output')?.textContent?.match(/PASSED|FAIL/),
    );
    assert.match(await page.locator('output').innerText(), /CHECKS PASSED/);
    assert.deepEqual(errors, []);
    console.log('Resize limits, divider offsets and shared shell checks passed.');
} finally {
    await browser?.close();
    await server.close();
}
