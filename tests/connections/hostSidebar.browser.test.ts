import assert from 'node:assert/strict';

import react from '@vitejs/plugin-react';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';

import { checkConnectionPalette } from './connectionPalette.browser';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');
const fixture = 'tests/connections/hostSidebar.browser.html';

/** Reach both ends by native scrolling, including after a filter shrinks the inventory. */
async function checkInventory(page: Page, count: number) {
    const viewport = page.locator('[data-host-viewport]');
    const hosts = viewport.locator('[data-host-kind=host]');
    const search = page.getByLabel('Search hosts');
    const first = page.getByText('Demo 0000', { exact: true });
    const last = page.getByText('Demo ' + String(count - 1).padStart(4, '0'), { exact: true });
    await first.waitFor();
    assert.ok((await hosts.count()) < 50);
    await viewport.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
    });
    await last.waitFor();
    await last.click();
    assert.equal(await page.locator('body').getAttribute('data-opened'), 'demo-' + (count - 1));
    await search.fill('Demo 0000');
    await first.waitFor();
    assert.equal(await hosts.count(), 1);
    await search.fill('no-such-host');
    await hosts.first().waitFor({ state: 'detached' });
    await search.clear();
    await page.getByText('Demo 0001', { exact: true }).waitFor();
    assert.ok((await hosts.count()) < 50);
    const originalHeight = await viewport.evaluate((el) => el.scrollHeight);
    await page.evaluate(() => {
        document.documentElement.style.fontSize = '22px';
    });
    await page.waitForFunction(
        (previous) =>
            (document.querySelector('[data-host-viewport]')?.scrollHeight ?? 0) > previous * 1.1,
        originalHeight,
    );
    await viewport.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
    });
    await last.waitFor();
    await page.evaluate(() => document.body.removeAttribute('data-opened'));
    await last.click();
    assert.equal(await page.locator('body').getAttribute('data-opened'), 'demo-' + (count - 1));
}

/** Keep the actual source mounted until dragend, even when a distant folder becomes the target. */
async function checkFolders(page: Page) {
    const viewport = page.locator('[data-host-viewport]');
    const folder = page.getByRole('button', { name: 'Folder Dev', exact: true });
    const connected = page.getByRole('button', { name: 'Connected hosts, 1' });
    await connected.click();
    await folder.press('Enter');
    await page.getByRole('button', { name: 'Folder QA', exact: true }).press('Space');
    await page.getByText('Demo 0001', { exact: true }).waitFor();
    await viewport.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
    });
    const source = page.getByRole('button', { name: /Demo 0999/ });
    await source.waitFor();
    const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await source.dispatchEvent('dragstart', { dataTransfer });
    await viewport.evaluate((el) => {
        el.scrollTop = 0;
    });
    await page.getByText('Demo 0005', { exact: true }).waitFor();
    assert.equal(await source.count(), 1);
    await folder.dispatchEvent('dragover', { dataTransfer });
    await folder.dispatchEvent('drop', { dataTransfer });
    await source.dispatchEvent('dragend', { dataTransfer });
    await dataTransfer.dispose();
    await source.waitFor({ state: 'detached' });
    assert.equal(await page.locator('body').getAttribute('data-moved'), 'demo-999@Dev');
    assert.equal(await connected.getAttribute('aria-expanded'), 'false');
    const host = page.getByRole('button', { name: /Demo 0002/ });
    await host.focus();
    await viewport.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
    });
    await page.getByText('Demo 0999', { exact: true }).waitFor();
    assert.ok(await host.evaluate((el) => document.activeElement === el));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.match(
        await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''),
        /Demo 0003/,
    );
    await page.keyboard.press('Shift+F10');
    await page.getByRole('menuitem', { name: 'Details' }).waitFor();
}

const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-host-sidebar-tests',
    server: { host: '127.0.0.1', port: 0, watch: null },
    optimizeDeps: {
        entries: [fixture],
        include: ['zustand/react/shallow'],
        exclude: ['@enjoys/context-engine'],
    },
});
let browser: Browser | undefined;
try {
    await server.listen();
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const base = server.resolvedUrls!.local[0];
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.route('**/*', (route) =>
        route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    for (const count of [100, 500, 1000, 5000]) {
        await page.goto(
            new URL(fixture + '?count=' + count + (count === 500 ? '&regular' : ''), base).href,
        );
        await checkInventory(page, count);
    }
    await checkConnectionPalette(page);
    await page.goto(new URL(fixture + '?mixed', base).href);
    await checkFolders(page);
    assert.deepEqual(errors, []);
    console.log('Host scrolling, filtering, keyboard, drag, folder and palette checks passed.');
} finally {
    await browser?.close();
    await server.close();
}
