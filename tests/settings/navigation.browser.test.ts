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

/** Verify idle suspension and immediate conflict checks without waiting for real polling intervals. */
async function checkEditorPolling(page: Page, base: string) {
    await page.clock.install();
    await page.goto(new URL(fixture + '?editor', base).href);
    const toggle = page.getByRole('button', { name: 'Switch workspace' });
    const reads = () =>
        page.evaluate(
            () =>
                window.settingsCommands.filter((command) => command === 'settings_read_raw').length,
        );
    await toggle.waitFor();
    await page.clock.fastForward(10000);
    assert.equal(await reads(), 0);
    await toggle.click();
    const editor = page.locator('textarea');
    await editor.waitFor();
    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.insertText('dirty');
    assert.equal(await reads(), 1);
    await page.clock.fastForward(3100);
    assert.equal(await reads(), 2);
    await toggle.click();
    await page.clock.fastForward(10000);
    assert.equal(await reads(), 2);
    await toggle.click();
    await editor.waitFor();
    assert.equal(await reads(), 3);
    await setHidden(true);
    await page.evaluate(() => {
        window.settingsStamp++;
    });
    await page.clock.fastForward(10000);
    assert.equal(await reads(), 3);
    await setHidden(false);
    await page.getByText(/changed externally/).waitFor();
    assert.equal(await reads(), 4);
    assert.match(await editor.inputValue(), /dirty/);

    /** Simulate window visibility separately from workspace activation. */
    async function setHidden(hidden: boolean) {
        await page.evaluate((hidden) => {
            if (hidden) {
                Object.defineProperty(document, 'hidden', { value: true, configurable: true });
            } else {
                Reflect.deleteProperty(document, 'hidden');
            }
            document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);
    }

    /** Keep the old timestamp in flight while a newer file becomes available. */
    async function holdPoll() {
        await page.reload();
        await toggle.click();
        await editor.waitFor();
        await page.evaluate(() => {
            window.holdNextRead = true;
        });
        await page.clock.fastForward(3100);
        await page.waitForFunction(() => !!window.releaseRead);
        await page.evaluate(() => {
            window.settingsStamp++;
        });
    }

    for (const suspend of [false, true]) {
        await holdPoll();
        await page.getByRole('button', { name: 'Reload', exact: true }).click();
        await page.getByText('Loading settings.json...').waitFor();
        assert.equal(await reads(), 2, 'reload must wait for the pending poll');
        if (suspend) {
            await setHidden(true);
        }
        await page.evaluate(() => window.releaseRead!());
        if (suspend) {
            await page.clock.fastForward(10000);
            assert.equal(await reads(), 2, 'reload must stay pending while hidden');
            await setHidden(false);
        }
        await editor.waitFor();
        assert.equal(
            await editor.inputValue(),
            '{"modifiedMs":2}',
            'reload must discard the stale poll',
        );
        assert.equal(await reads(), 3, 'reload must issue one fresh read');
    }

    await holdPoll();
    await editor.fill('unsaved');
    await toggle.click();
    await toggle.click();
    await editor.waitFor();
    assert.equal(await reads(), 2, 'resume must wait for the suspended read');
    await page.evaluate(() => window.releaseRead!());
    await page.getByText(/changed externally/).waitFor({ timeout: 2000 });
    assert.equal(await reads(), 3, 'resume must check the new timestamp exactly once');
    assert.equal(await editor.inputValue(), 'unsaved');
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
    await checkEditorPolling(page, base);
    assert.deepEqual(errors, []);
    console.log('Settings navigation, plugin loading and idle polling checks passed.');
} finally {
    await browser?.close();
    await server.close();
}
