import assert from 'node:assert/strict';

import react from '@vitejs/plugin-react';
import type { Browser } from 'playwright-core';
import { createServer } from 'vite';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');
const fixture = 'tests/workspace/subscriptions.browser.html';
const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-subscriptions-tests',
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
    const base = server.resolvedUrls!.local[0];
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage();
    const errors: Error[] = [];
    page.on('pageerror', (error) => {
        errors.push(error);
        console.error(error.message);
    });
    await page.route('**/*', (route) =>
        route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    await page.goto(new URL(fixture, base).href);
    await page.waitForFunction(() => 'measureWorkspaceUpdates' in window);
    assert.match(await page.locator('aside').innerText(), /Shell host-0/);
    const { noise, hostCommits, terminalCommits } = await page.evaluate(() =>
        window.measureWorkspaceUpdates(),
    );
    console.log(noise);
    for (const [name, count] of Object.entries(noise)) {
        assert.deepEqual(count, { commits: 0, filters: 0 }, name);
    }
    assert.ok(
        hostCommits > 0 && terminalCommits > 0,
        'Host and terminal settings updates must render',
    );
    assert.match(await page.locator('aside').innerText(), /Shell host-1/);
    const retained = await page.locator('section').first().innerText();
    assert.match(retained, /Changed host/);
    assert.match(retained, /Updated shell/);
    assert.doesNotMatch(retained, /Split only/);
    assert.deepEqual(errors, []);
} finally {
    await browser?.close();
    await server.close();
}
