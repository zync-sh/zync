import assert from 'node:assert/strict';

import react from '@vitejs/plugin-react';
import { type Browser, chromium } from 'playwright-core';
import { createServer } from 'vite';

const fixture = 'tests/ui/largeLists.browser.html';
const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-large-lists',
    server: { host: '127.0.0.1', port: 0, watch: null },
    optimizeDeps: { entries: [fixture], exclude: ['@enjoys/context-engine'] },
});
let browser: Browser | undefined;
try {
    await server.listen();
    const base = server.resolvedUrls!.local[0];
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage({
        viewport: { width: 1000, height: 800 },
        reducedMotion: 'reduce',
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await page.addInitScript(() => {
        Object.assign(window, {
            ipcRenderer: { invoke: async () => undefined, on: () => () => {}, send() {}, off() {} },
        });
    });
    await page.goto(new URL(fixture, base).href);
    const search = page.getByLabel('Search vault items');
    await search.waitFor();
    const rows = page.locator('[aria-label^="Inspect "]');
    const mounted = await rows.count();
    const timings = await page.evaluate(async () => {
        const field = document.querySelector<HTMLInputElement>(
            '[aria-label="Search vault items"]',
        )!;
        const write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        const times: number[] = [];
        for (const term of [
            'credential 999',
            'cred',
            'credential 999',
            'cred',
            'credential 999',
            'cred',
            'credential 999',
            'cred',
            'credential 999',
            'cred',
        ]) {
            await new Promise(requestAnimationFrame);
            const start = performance.now();
            write.call(field, term);
            field.dispatchEvent(new Event('input', { bubbles: true }));
            await Promise.resolve();
            field.closest('main')!.getBoundingClientRect();
            if (term === 'cred') {
                times.push(performance.now() - start);
            }
        }
        return times.sort((a, b) => a - b);
    });
    const trigger = page.getByRole('combobox', { name: 'Test option' });
    await trigger.click();
    await page.getByRole('option').first().waitFor();
    const rendered = await page.getByRole('option').count();
    console.log({ mounted, rendered, restoreMedianMs: timings[2] });
    assert.ok(mounted < 60 && rendered < 60);
    const filter = page.getByPlaceholder('Filter...');
    const current = page.locator('[role="option"][aria-selected="true"]');
    await page.waitForFunction(() => {
        const row = document.querySelector('[role="option"][aria-selected="true"]');
        const list = row?.closest('[role="listbox"]');
        return (
            row &&
            list &&
            row.getBoundingClientRect().top >= list.getBoundingClientRect().top &&
            row.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom
        );
    });
    assert.equal(await current.getAttribute('aria-posinset'), '999');
    await filter.press('ArrowUp');
    assert.equal(await current.getAttribute('aria-posinset'), '997');
    await filter.press('Meta+ArrowUp');
    assert.equal(await current.getAttribute('aria-posinset'), '2');
    await filter.press('Meta+ArrowDown');
    assert.equal(await current.getAttribute('aria-posinset'), '999');
    await filter.press('Home');
    assert.equal(await current.getAttribute('aria-posinset'), '2');
    await filter.press('ArrowUp');
    assert.equal(await current.getAttribute('aria-posinset'), '999');
    assert.equal(
        await filter.getAttribute('aria-activedescendant'),
        await current.getAttribute('id'),
    );
    await filter.fill('nothing-in-this-list');
    await page.getByText('No matches').waitFor();
    await filter.fill('Detail 993');
    await filter.press('Enter');
    await trigger.getByText('Option 993').waitFor();
    assert.ok(await trigger.evaluate((node) => node === document.activeElement));
    const plain = page.getByRole('combobox', { name: 'No search' });
    await plain.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await plain.getByText('Option 998').waitFor();
    await trigger.click();
    await filter.press('Escape');
    await filter.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((node) => node === document.activeElement));
    await search.fill('');
    const vault = page.locator('[data-vault-scroll]');
    assert.ok(!(await vault.innerText()).includes('192.0.2.1'));
    await search.press('Tab');
    assert.match(
        (await page.locator(':focus').getAttribute('aria-label')) ?? '',
        /^Inspect Credential 0 /,
    );
    for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
    }
    assert.ok(
        await page.locator(':focus').evaluate((node) => !!node.closest('[data-vault-scroll]')),
    );
    await search.focus();
    await page.setViewportSize({ width: 560, height: 810 });
    await vault.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
    });
    const last = page.getByRole('button', { name: /Inspect Credential 999 / });
    await last.click();
    assert.equal(await page.locator('output').innerText(), 'inspect 999');
    await search.fill('credential 999');
    await page.getByText('3 hosts').waitFor();
    await page.getByRole('button', { name: 'Assign', exact: true }).click();
    assert.equal(await page.locator('output').innerText(), 'assign 999');
    await search.fill('credential 99');
    const other = vault.getByRole('button', { name: /^Sync Credential 998 / });
    assert.ok(await other.isEnabled());
    await vault.getByRole('button', { name: /^Sync Credential 999 / }).click();
    assert.ok(await vault.getByRole('button', { name: /^Syncing Credential 999 / }).isDisabled());
    assert.ok(await other.isDisabled());
    assert.equal(await other.getAttribute('title'), 'Another credential is syncing');
    await search.fill('credential 0');
    assert.equal(await page.getByRole('button', { name: /^Sync Credential/ }).count(), 0);
    await search.fill('no results');
    await page.getByText(/No items match/).waitFor();
    console.log('Large Vault and Select keyboard, search, privacy and action checks passed.');
    assert.deepEqual(errors, []);
} finally {
    await browser?.close();
    await server.close();
}
