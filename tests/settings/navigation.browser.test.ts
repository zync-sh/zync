import assert from 'node:assert/strict';

import react from '@vitejs/plugin-react';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');
const fixture = 'tests/settings/navigation.browser.html';

/** Inspect the IPC boundary after React has committed the selected section. */
async function pluginCommands(page: Page) {
    return page.evaluate(() =>
        window.settingsCommands.filter((command) => command.startsWith('plugins:')),
    );
}

/** Exercise consecutive discrete clicks without a wall-clock threshold or animation waits. */
async function checkNavigation(page: Page) {
    const tabs = page.getByRole('tablist', { name: 'Settings sections' });
    const terminal = tabs.getByRole('tab', { name: 'Terminal', exact: true });
    const appearance = tabs.getByRole('tab', { name: 'Appearance', exact: true });
    await terminal.waitFor();
    const selected = await tabs.evaluate(async (list) => {
        const buttons = Array.from(list.querySelectorAll<HTMLElement>('[role=tab]'));
        const changes = [];
        for (const label of ['Appearance', 'Terminal', 'Appearance']) {
            buttons.find((button) => button.textContent?.trim() === label)!.click();
            await Promise.resolve();
            changes.push(list.querySelector('[aria-selected=true]')?.textContent?.trim());
        }
        return changes;
    });
    assert.deepEqual(selected, ['Appearance', 'Terminal', 'Appearance']);
    await page.getByRole('tabpanel', { name: 'Appearance' }).waitFor();
    const reads = await pluginCommands(page);
    assert.ok(reads.includes('plugins:load'));
    assert.ok(reads.every((command) => command === 'plugins:load'));

    await tabs.getByRole('tab', { name: 'Plugins', exact: true }).click();
    await page.getByRole('tabpanel', { name: 'Plugins' }).waitFor();
    const plugins = await pluginCommands(page);
    assert.equal(plugins.filter((command) => command === 'plugins:registry_load').length, 1);

    await appearance.press('Enter');
    await page.getByRole('tabpanel', { name: 'Appearance' }).waitFor();
    const after = await pluginCommands(page);
    assert.deepEqual(
        after.filter((command) => command !== 'plugins:load'),
        plugins.filter((command) => command !== 'plugins:load'),
    );
}

const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-settings-tests',
    server: { host: '127.0.0.1', port: 0, watch: null },
    optimizeDeps: { entries: [fixture], exclude: ['@enjoys/context-engine'] },
});
let browser: Browser | undefined;
try {
    await server.listen();
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage();
    const base = server.resolvedUrls!.local[0];
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.route('**/*', (route) =>
        route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
        await page.emulateMedia({ reducedMotion });
        await page.goto(new URL(fixture, base).href);
        await checkNavigation(page);
        assert.deepEqual(errors, []);
    }
    console.log('Settings navigation and plugin loading checks passed.');
} finally {
    await browser?.close();
    await server.close();
}
