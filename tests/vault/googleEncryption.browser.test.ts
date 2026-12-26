import assert from 'node:assert/strict';

import react from '@vitejs/plugin-react';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');
const fixture = '/tests/vault/googleEncryption.browser.html';
const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-google-encryption',
    server: { host: '127.0.0.1', port: 0, watch: null },
    optimizeDeps: { entries: [fixture.slice(1)], exclude: ['@enjoys/context-engine'] },
});
let browser: Browser | undefined;

/** Inspect only synthetic fixture calls without contacting Google Drive or a real credential store. */
async function calls(page: Page, command: string) {
    return page.evaluate(
        (name) =>
            (
                JSON.parse(document.body.dataset.calls || '[]') as Array<{
                    command: string;
                    args: { args?: Record<string, unknown> };
                }>
            ).filter((call) => call.command === name),
        command,
    );
}

try {
    await server.listen();
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage({
        reducedMotion: 'reduce',
        viewport: { width: 900, height: 850 },
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const base = server.resolvedUrls!.local[0];
    await page.route('**/*', (route) =>
        route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    await page.goto(new URL(fixture, base).href);
    await page.getByRole('button', { name: 'Change backup passphrase', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Change Google Backup Passphrase' });
    await dialog.getByLabel('Current backup passphrase').fill('old-passphrase');
    await dialog.getByLabel('New backup passphrase', { exact: true }).fill('new-passphrase');
    await dialog.getByLabel('Confirm new backup passphrase').fill('different-passphrase');
    assert.ok(
        await dialog.getByRole('button', { name: 'Change passphrase', exact: true }).isDisabled(),
    );
    await dialog.getByLabel('Confirm new backup passphrase').fill('new-passphrase');
    await dialog.getByRole('button', { name: 'Change passphrase', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: 'did not unlock' }).waitFor();
    assert.equal(
        await dialog.getByLabel('Current backup passphrase').inputValue(),
        'old-passphrase',
    );
    await dialog.getByRole('button', { name: 'Change passphrase', exact: true }).click();
    await page.waitForFunction(
        () => document.querySelector('[data-testid=pending]')?.textContent === 'true',
    );
    assert.ok(await dialog.getByRole('button', { name: 'Cancel', exact: true }).isDisabled());
    await dialog.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
    assert.equal((await calls(page, 'sync_collection_change_passphrase')).length, 2);
    await page.keyboard.press('Escape');
    assert.ok(await dialog.isVisible());
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:complete-change')));
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Change backup passphrase', exact: true }).click();
    assert.equal(await dialog.getByLabel('Current backup passphrase').inputValue(), '');
    assert.equal(
        await dialog.getByLabel('New backup passphrase', { exact: true }).inputValue(),
        '',
    );
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

    await page.getByRole('button', { name: 'Forget this device', exact: true }).click();
    let confirm = page.getByRole('dialog', { name: 'Forget Google encryption on this device?' });
    await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal((await calls(page, 'sync_collection_forget_key')).length, 0);
    await page.getByRole('button', { name: 'Forget this device', exact: true }).click();
    await confirm.getByRole('button', { name: 'Forget this device', exact: true }).click();
    await page.waitForFunction(
        () =>
            JSON.parse(document.querySelector('[data-testid=status]')!.textContent!).keyCached ===
            false,
    );
    assert.ok(
        await page
            .getByRole('button', { name: 'Change backup passphrase', exact: true })
            .isDisabled(),
    );

    await page.getByRole('button', { name: 'Open unlock prompt' }).click();
    dialog = page.getByRole('dialog', { name: 'Unlock Google Encryption' });
    const remember = dialog.getByRole('checkbox', { name: 'Remember unlock on this device' });
    assert.equal(await remember.isChecked(), false);
    await dialog.getByLabel('Passphrase', { exact: true }).fill('new-passphrase');
    await dialog.getByRole('button', { name: 'Unlock', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(
        (await calls(page, 'sync_collection_unlock')).at(-1)!.args.args!.rememberOnDevice,
        false,
    );
    await page.getByRole('button', { name: 'Open unlock prompt' }).click();
    await dialog.getByRole('radio', { name: 'Recovery Key', exact: true }).click();
    await dialog.getByLabel('Recovery Key', { exact: true }).fill('fixture-recovery-key');
    await remember.check();
    await dialog.getByRole('button', { name: 'Unlock', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    const recovery = (await calls(page, 'sync_collection_unlock')).at(-1)!.args.args!;
    assert.equal(recovery.rememberOnDevice, true);
    assert.equal(recovery.recoveryKey, 'fixture-recovery-key');

    await page.getByRole('button', { name: 'Open setup prompt' }).click();
    dialog = page.getByRole('dialog', { name: 'Set up Google Encryption' });
    await dialog.getByPlaceholder('Create Google encryption passphrase').fill('setup-passphrase');
    await dialog.getByLabel('Confirm Google encryption passphrase').fill('setup-passphrase');
    assert.equal(
        await dialog.getByRole('checkbox', { name: 'Remember unlock on this device' }).isChecked(),
        false,
    );
    await dialog.getByRole('button', { name: 'Set up Encryption', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(
        (await calls(page, 'sync_collection_setup')).at(-1)!.args.args!.rememberOnDevice,
        false,
    );
    for (const theme of ['light', 'dark']) {
        await page.evaluate((value) => {
            document.body.dataset.overlayGalleryTheme = value;
        }, theme);
        await page.setViewportSize({ width: 390, height: 850 });
        await page.getByRole('button', { name: 'Change backup passphrase', exact: true }).click();
        const changeDialog = page.getByRole('dialog', { name: 'Change Google Backup Passphrase' });
        const current = changeDialog.getByLabel('Current backup passphrase');
        await current.focus();
        await current.press('Tab');
        assert.ok(
            await changeDialog
                .getByLabel('New backup passphrase', { exact: true })
                .evaluate((field) => field === document.activeElement),
        );
        assert.ok(
            await changeDialog.evaluate((element) => element.scrollWidth <= element.clientWidth),
        );
        await changeDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    }
    assert.deepEqual(errors, []);
    console.log(
        'Google encryption change, failure, duplicate-submit, secret clearing, forget confirmation, setup and remembered/session unlock checks passed.',
    );
} finally {
    await browser?.close();
    await server.close();
}
