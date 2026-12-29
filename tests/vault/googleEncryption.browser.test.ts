import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';

import { colorContrast } from '../../src/features/appearance/domain/colorContrast.js';
import { bundledPalettes } from '../appearance/bundledPalettes.js';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');
const fixture = '/tests/vault/googleEncryption.browser.html';
const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-google-encryption',
    server: { host: '127.0.0.1', port: 0, watch: null },
    optimizeDeps: {
        entries: [fixture.slice(1)],
        include: ['@radix-ui/react-tooltip'],
        exclude: ['@enjoys/context-engine'],
    },
});
let browser: Browser | undefined;

/** Reach conflict choices by real Tab traversal, with focus constrained to the active dialog. */
async function chooseConflictWithKeyboard(page: Page, choice: string) {
    const dialog = page.getByRole('dialog', { name: 'Google encryption settings changed' });
    const label = await dialog.getAttribute('aria-labelledby');
    await page.waitForFunction(
        (expected) =>
            document.activeElement?.closest('[role="dialog"]')?.getAttribute('aria-labelledby') ===
            expected,
        label,
    );
    for (let index = 0; index < 8; index++) {
        const focused = page.locator(':focus');
        assert.equal(
            await focused.evaluate((element) =>
                element.closest('[role="dialog"]')?.getAttribute('aria-labelledby'),
            ),
            label,
        );
        const name =
            (await focused.getAttribute('aria-label')) ?? (await focused.textContent())?.trim();
        if (name === choice) {
            await page.keyboard.press('Enter');
            return;
        }
        await page.keyboard.press('Tab');
    }
    assert.fail(`Conflict choice was not reachable by keyboard: ${choice}`);
}

/** Dispose before a late rejection and after an open prompt; both operations must settle through caller finally. */
async function checkConflictDisposal(page: Page, url: string) {
    for (const promptOpen of [false, true]) {
        await page.goto(url + '?lifecycle=1');
        await page.getByRole('button', { name: 'Begin conflict check', exact: true }).click();
        if (promptOpen) {
            await page.evaluate(() => window.dispatchEvent(new Event('fixture:release-conflict')));
            await page
                .getByRole('dialog', { name: 'Google encryption settings changed' })
                .waitFor();
        }
        await page.evaluate(() => window.dispatchEvent(new Event('fixture:unmount-conflict')));
        await page
            .getByRole('button', { name: 'Begin conflict check', exact: true })
            .waitFor({ state: 'hidden' });
        if (!promptOpen) {
            assert.equal(await page.getByTestId('conflict-result').innerText(), 'pending');
            await page.evaluate(() => window.dispatchEvent(new Event('fixture:release-conflict')));
        }
        await page
            .getByTestId('conflict-result')
            .filter({ hasText: /^false$/ })
            .waitFor();
        assert.equal(await page.getByTestId('conflict-finally').innerText(), '1');
        assert.equal(
            await page.getByRole('dialog', { name: 'Google encryption settings changed' }).count(),
            0,
        );
    }
}

/** Exercise explicit conflict choices through the real security controls, IPC and recovery action hook. */
async function checkSecurityConflicts(page: Page, url: string) {
    await page.goto(url + '?conflicts=1');
    await page.getByRole('button', { name: 'Manage encryption', exact: true }).click();
    await page.getByRole('button', { name: 'Change backup passphrase', exact: true }).click();
    const passphrase = page.getByRole('dialog', { name: 'Change Google Backup Passphrase' });
    const conflict = page.getByRole('dialog', { name: 'Google encryption settings changed' });
    const submit = passphrase.getByRole('button', { name: 'Change passphrase', exact: true });
    await passphrase.getByLabel('Current backup passphrase').fill('old-passphrase');
    await passphrase.getByLabel('New backup passphrase', { exact: true }).fill('new-passphrase');
    await passphrase.getByLabel('Confirm new backup passphrase').fill('new-passphrase');
    /** Simulate a newly observed remote write without changing the form's submitted secrets. */
    const injectConflict = async (count = 1) =>
        page.evaluate((value) => {
            window.dispatchEvent(new CustomEvent('fixture:security-conflict', { detail: value }));
        }, count);
    await injectConflict();
    await submit.click();
    await conflict.waitFor();
    assert.equal((await calls(page, 'sync_collection_change_passphrase')).length, 1);
    await conflict.getByRole('button', { name: 'Cancel', exact: true }).click();
    await conflict.waitFor({ state: 'hidden' });
    assert.equal(
        await passphrase.getByLabel('Current backup passphrase').inputValue(),
        'old-passphrase',
    );
    assert.equal((await calls(page, 'sync_collection_change_passphrase')).length, 1);

    await injectConflict();
    await submit.click();
    await conflict.waitFor();
    const readsBefore = (await calls(page, 'sync_collection_status')).filter(
        (call) => call.args.forceRefresh,
    ).length;
    await conflict.getByRole('button', { name: 'Refresh from Drive', exact: true }).click();
    await page.waitForFunction(() =>
        JSON.parse(document.body.dataset.calls || '[]').some(
            (call: { command: string; args: { forceRefresh?: boolean } }) =>
                call.command === 'sync_collection_status' && call.args.forceRefresh,
        ),
    );
    assert.equal(
        (await calls(page, 'sync_collection_status')).filter((call) => call.args.forceRefresh)
            .length,
        readsBefore + 1,
    );
    assert.equal((await calls(page, 'sync_collection_change_passphrase')).length, 2);

    await injectConflict(2);
    await submit.click();
    await conflict.waitFor();
    await conflict.getByRole('button', { name: 'Override and continue', exact: true }).click();
    await page.waitForFunction(
        () =>
            JSON.parse(document.body.dataset.calls || '[]').filter(
                (call: { command: string }) => call.command === 'sync_collection_change_passphrase',
            ).length === 4,
    );
    await conflict.waitFor();
    await conflict.getByRole('button', { name: 'Cancel', exact: true }).click();
    await conflict.waitFor({ state: 'hidden' });
    assert.equal((await calls(page, 'sync_collection_change_passphrase')).length, 4);

    await injectConflict();
    await submit.click();
    await conflict.waitFor();
    await conflict.getByRole('button', { name: 'Override and continue', exact: true }).click();
    await page.waitForFunction(
        () =>
            JSON.parse(document.body.dataset.calls || '[]').filter(
                (call: { command: string }) => call.command === 'sync_collection_change_passphrase',
            ).length === 6,
    );
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:complete-change')));
    await passphrase.waitFor({ state: 'hidden' });
    const writes = await calls(page, 'sync_collection_change_passphrase');
    assert.deepEqual(
        writes.map((call) => call.args.args?.acceptRemoteChanges),
        [false, false, false, true, false, true],
    );
    assert.equal(writes.at(-1)?.args.args?.currentPassphrase, 'old-passphrase');
    assert.equal(writes.at(-1)?.args.args?.newPassphrase, 'new-passphrase');

    await injectConflict();
    await page.getByRole('button', { name: 'Regenerate Recovery Key', exact: true }).click();
    await conflict.waitFor();
    await conflict.getByRole('button', { name: 'Cancel', exact: true }).click();
    await conflict.waitFor({ state: 'hidden' });
    assert.equal((await calls(page, 'sync_collection_regenerate_recovery_key')).length, 1);
    assert.equal(await page.getByRole('dialog', { name: /Recovery.key Rotation/ }).count(), 0);
    assert.equal(await page.getByTestId('recovery-feedback').innerText(), 'null');
    await injectConflict();
    await page.getByRole('button', { name: 'Regenerate Recovery Key', exact: true }).click();
    await conflict.waitFor();
    await conflict.getByRole('button', { name: 'Override and continue', exact: true }).click();
    await page.getByRole('dialog', { name: 'Recovery-key Rotation Incomplete' }).waitFor();
    const rotations = await calls(page, 'sync_collection_regenerate_recovery_key');
    assert.deepEqual(
        rotations.map(
            (call) => (call.args as { acceptRemoteChanges?: boolean }).acceptRemoteChanges,
        ),
        [false, false, true],
    );
    // Retain the pointer cases above and exercise every choice with both dialogs open using only the keyboard.
    await page.goto(url + '?conflicts=1');
    await page.getByRole('button', { name: 'Manage encryption', exact: true }).click();
    await page.getByRole('button', { name: 'Change backup passphrase', exact: true }).click();
    await passphrase.getByLabel('Current backup passphrase').fill('old-passphrase');
    await passphrase.getByLabel('New backup passphrase', { exact: true }).fill('new-passphrase');
    await passphrase.getByLabel('Confirm new backup passphrase').fill('new-passphrase');
    for (const choice of ['Cancel', 'Refresh from Drive', 'Override and continue']) {
        await injectConflict();
        await submit.click();
        await conflict.waitFor();
        assert.equal(await passphrase.isVisible(), true);
        assert.equal(await passphrase.getByLabel('Current backup passphrase').isDisabled(), true);
        await chooseConflictWithKeyboard(page, choice);
        await conflict.waitFor({ state: 'hidden' });
    }
    await page.waitForFunction(
        () =>
            JSON.parse(document.body.dataset.calls || '[]').filter(
                (call: { command: string }) => call.command === 'sync_collection_change_passphrase',
            ).length === 4,
    );
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:complete-change')));
    await passphrase.waitFor({ state: 'hidden' });
    assert.deepEqual(
        (await calls(page, 'sync_collection_change_passphrase')).map(
            (call) => call.args.args?.acceptRemoteChanges,
        ),
        [false, false, false, true],
    );
}

/** Recover a locked catalog from a same-account background check while preserving an intentional clear. */
async function checkCatalogRecovery(page: Page, url: string) {
    await page.goto(url + '?catalog=1');
    await page
        .getByTestId('catalog-status')
        .filter({ hasText: /^locked$/ })
        .waitFor();
    assert.equal((await calls(page, 'sync_hosts_remote_inventory')).length, 0);
    await page.getByRole('button', { name: 'Background verification', exact: true }).click();
    await page
        .getByTestId('catalog-status')
        .filter({ hasText: /^ready$/ })
        .waitFor();
    assert.equal(await page.getByTestId('catalog-count').innerText(), '1');
    assert.equal((await calls(page, 'sync_hosts_remote_inventory')).length, 1);
    const account = await page.getByTestId('catalog-account').innerText();
    const inventoryRequests = (await calls(page, 'sync_hosts_remote_inventory')).length;
    await page.getByRole('button', { name: 'Clear catalog', exact: true }).click();
    await page
        .getByTestId('catalog-status')
        .filter({ hasText: /^idle$/ })
        .waitFor();
    for (const [action, result, ready] of [
        ['Fail background verification', 'failed', 'false'],
        ['Background verification', 'ready', 'true'],
    ]) {
        await page.getByRole('button', { name: action, exact: true }).click();
        await page
            .getByTestId('catalog-verification')
            .filter({ hasText: new RegExp(`^${result}$`) })
            .waitFor();
        await page
            .getByTestId('catalog-provider-ready')
            .filter({ hasText: new RegExp(`^${ready}$`) })
            .waitFor();
        assert.equal(await page.getByTestId('catalog-account').innerText(), account);
        assert.equal(await page.getByTestId('catalog-status').innerText(), 'idle');
        assert.equal(await page.getByTestId('catalog-count').innerText(), '0');
        assert.equal((await calls(page, 'sync_hosts_remote_inventory')).length, inventoryRequests);
    }
}

/** Inspect only synthetic fixture calls without contacting Google Drive or a real credential store. */
async function calls(page: Page, command: string) {
    return page.evaluate(
        (name) =>
            (
                JSON.parse(document.body.dataset.calls || '[]') as Array<{
                    command: string;
                    args: { args?: Record<string, unknown>; forceRefresh?: boolean };
                }>
            ).filter((call) => call.command === name),
        command,
    );
}

/** Drive the production hook against delayed native responses, including independent category edits and failures. */
async function checkGroupedUpload(page: Page, url: string) {
    await page.goto(url + '?grouped=1');
    await page.waitForFunction(() =>
        Array.from(document.querySelectorAll('button')).some(
            (button) => button.textContent === 'Run grouped upload' && !button.disabled,
        ),
    );
    await page.evaluate(() => {
        window.dispatchEvent(
            new CustomEvent('fixture:grouped-options', { detail: { hold: true } }),
        );
        window.dispatchEvent(new Event('fixture:run-grouped'));
        window.dispatchEvent(new Event('fixture:run-grouped'));
    });
    await page.waitForFunction(
        () =>
            document.querySelector('[data-testid=grouped-busy]')?.textContent === 'true' &&
            JSON.parse(document.body.dataset.calls || '[]').some(
                (call: { command: string }) => call.command === 'sync_tunnels_upload',
            ),
    );
    assert.equal((await calls(page, 'sync_hosts_upload')).length, 1);
    assert.equal((await calls(page, 'sync_tunnels_upload')).length, 1);
    assert.equal((await calls(page, 'sync_snippets_upload')).length, 0);
    assert.equal(
        await page.getByRole('button', { name: 'Run grouped upload', exact: true }).isDisabled(),
        true,
    );
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:complete-grouped')));
    await page.waitForFunction(
        () => document.querySelector('[data-testid=grouped-busy]')?.textContent === 'false',
    );
    assert.equal((await calls(page, 'sync_hosts_upload'))[0].args.args?.includeAll, true);
    assert.equal((await calls(page, 'sync_tunnels_upload'))[0].args.args?.scope, 'hosts');
    assert.equal((await calls(page, 'sync_snippets_upload'))[0].args.args?.scope, 'hosts');

    await page.getByRole('button', { name: 'Disable tunnel category', exact: true }).click();
    await page.waitForFunction(() =>
        JSON.parse(document.querySelector('[data-testid=grouped-policies]')!.textContent!).some(
            (policy: { domain: string; enabled: boolean }) =>
                policy.domain === 'tunnels' && !policy.enabled,
        ),
    );
    assert.equal(
        (await calls(page, 'sync_domain_policy_set')).at(-1)?.args.args?.domain,
        'tunnels',
    );
    await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('fixture:grouped-options', { detail: {} })),
    );
    await page.getByRole('button', { name: 'Run grouped upload', exact: true }).click();
    await page.waitForFunction(
        () =>
            document.querySelector('[data-testid=grouped-busy]')?.textContent === 'false' &&
            JSON.parse(document.body.dataset.calls || '[]').filter(
                (call: { command: string }) => call.command === 'sync_hosts_upload',
            ).length === 2,
    );
    assert.equal((await calls(page, 'sync_tunnels_upload')).length, 1);
    assert.equal((await calls(page, 'sync_snippets_upload')).length, 2);

    await page.evaluate(() =>
        window.dispatchEvent(
            new CustomEvent('fixture:grouped-options', { detail: { failure: 'snippets' } }),
        ),
    );
    await page.getByRole('button', { name: 'Run grouped upload', exact: true }).click();
    await page.waitForFunction(
        () =>
            document.querySelector('[data-testid=grouped-busy]')?.textContent === 'false' &&
            document
                .querySelector('[data-testid=grouped-feedback]')
                ?.textContent?.includes('Backup incomplete.'),
    );
    const feedback = JSON.parse(await page.getByTestId('grouped-feedback').innerText()) as Array<{
        type: string;
        message: string;
    }>;
    assert.ok(
        feedback.at(-1)?.message.includes('Already uploaded: Hosts and referenced credentials'),
    );
    assert.ok(feedback.at(-1)?.message.includes('fixture grouped upload failure'));
    assert.equal(
        feedback.filter(
            (toast) => toast.type === 'success' && toast.message.startsWith('Backed up'),
        ).length,
        2,
    );

    const snippetsBefore = (await calls(page, 'sync_snippets_upload')).length;
    await page.evaluate(() =>
        window.dispatchEvent(
            new CustomEvent('fixture:grouped-options', { detail: { failure: 'hosts-skipped' } }),
        ),
    );
    await page.getByRole('button', { name: 'Run grouped upload', exact: true }).click();
    await page.waitForFunction(
        () =>
            document.querySelector('[data-testid=grouped-busy]')?.textContent === 'false' &&
            document
                .querySelector('[data-testid=grouped-feedback]')
                ?.textContent?.includes('host record(s) were skipped'),
    );
    assert.equal((await calls(page, 'sync_snippets_upload')).length, snippetsBefore);
    await page.evaluate(() =>
        window.dispatchEvent(
            new CustomEvent('fixture:grouped-options', { detail: { failure: 'host-disappeared' } }),
        ),
    );
    await page.getByRole('button', { name: 'Run grouped upload', exact: true }).click();
    await page.waitForFunction(
        () =>
            document.querySelector('[data-testid=grouped-busy]')?.textContent === 'false' &&
            JSON.parse(document.querySelector('[data-testid=grouped-feedback]')!.textContent!)
                .at(-1)
                ?.message.includes('removed locally'),
    );
    const partial = JSON.parse(await page.getByTestId('grouped-feedback').innerText()) as Array<{
        type: string;
        message: string;
    }>;
    assert.equal(partial.at(-1)?.type, 'error');
    assert.equal(
        partial.filter((toast) => toast.type === 'success' && toast.message.startsWith('Backed up'))
            .length,
        2,
    );
    await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('fixture:grouped-options', { detail: {} })),
    );
    await page.getByRole('button', { name: 'Upload global snippets', exact: true }).click();
    await page.waitForFunction(() =>
        JSON.parse(document.body.dataset.calls || '[]').some(
            (call: { command: string; args?: { args?: { scope?: string } } }) =>
                call.command === 'sync_snippets_upload' && call.args?.args?.scope === 'global',
        ),
    );
    await page.getByRole('button', { name: 'Enable tunnel category', exact: true }).click();
    await page.getByRole('button', { name: 'Disable host backup', exact: true }).click();
    await page.waitForFunction(() =>
        JSON.parse(document.querySelector('[data-testid=grouped-policies]')!.textContent!).some(
            (policy: { domain: string; enabled: boolean }) =>
                policy.domain === 'hosts' && !policy.enabled,
        ),
    );
    const hostUploads = (await calls(page, 'sync_hosts_upload')).length;
    await page.getByRole('button', { name: 'Restore independent tunnels', exact: true }).click();
    await page.waitForFunction(() =>
        JSON.parse(document.body.dataset.calls || '[]').some(
            (call: { command: string }) => call.command === 'sync_tunnels_restore',
        ),
    );
    await page
        .getByRole('button', { name: 'Upload independent host snippets', exact: true })
        .click();
    await page.waitForFunction(() =>
        JSON.parse(document.body.dataset.calls || '[]').some(
            (call: { command: string; args?: { args?: { scope?: string } } }) =>
                call.command === 'sync_snippets_upload' &&
                call.args?.args?.scope === 'hosts' &&
                !('hostLogicalIds' in call.args.args),
        ),
    );
    await page
        .getByRole('button', { name: 'Restore independent host snippets', exact: true })
        .click();
    await page.waitForFunction(() =>
        JSON.parse(document.body.dataset.calls || '[]').some(
            (call: { command: string }) => call.command === 'sync_snippets_restore',
        ),
    );
    assert.deepEqual(
        (await calls(page, 'sync_snippets_restore')).at(-1)?.args.args?.hostConnectionIds,
        ['fixture-host'],
    );
    assert.equal((await calls(page, 'sync_hosts_upload')).length, hostUploads);
}

/** Check disclosure access, action routing and shared geometry in each real host palette. */
async function checkBackupLayout(page: Page, url: string) {
    await page.goto(url + '?layout=1');
    await page.locator('body[data-ready=true]').waitFor();
    const rows = page.locator('[data-sync-domain-row]');
    assert.equal(await rows.count(), 4);
    assert.equal(
        await page.getByRole('button', { name: 'Advanced backup options', exact: true }).count(),
        0,
    );
    assert.equal(
        await page
            .getByRole('menuitem', { name: 'Re-upload all credentials', exact: true })
            .count(),
        0,
    );
    assert.equal(
        await page
            .getByRole('button', { name: 'Change backup passphrase', exact: true })
            .isVisible(),
        false,
    );
    const info = page.getByRole('button', { name: 'About hosts & related data', exact: true });
    await info.hover();
    await page.getByRole('tooltip').filter({ hasText: 'Hosts plus the tunnels' }).waitFor();
    await info.click();
    const explanation = page.getByRole('region', {
        name: 'About hosts & related data',
        exact: true,
    });
    await explanation.waitFor();
    assert.ok((await explanation.innerText()).includes('referenced creds'));
    await page.keyboard.press('Escape');
    await explanation.waitFor({ state: 'hidden' });
    assert.equal(await info.evaluate((element) => element === document.activeElement), true);
    await info.press('Enter');
    await explanation.waitFor();
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await explanation.waitFor({ state: 'hidden' });

    const hosts = page.getByRole('group', { name: 'Hosts & related data', exact: true });
    await hosts
        .getByRole('button', { name: 'Hosts & related data: backup enabled', exact: true })
        .click();
    await hosts.getByRole('button', { name: 'Host backup options', exact: true }).click();
    const independentOptions = page.getByRole('dialog', {
        name: 'Host backup options',
        exact: true,
    });
    for (const [label, action] of [
        ['Upload tunnels', 'independent-tunnels-upload'],
        ['Restore tunnels', 'independent-tunnels-restore'],
        ['Upload host snippets', 'independent-host-snippets-upload'],
        ['Restore host snippets', 'independent-host-snippets-restore'],
    ]) {
        await independentOptions.getByRole('button', { name: label, exact: true }).click();
        assert.equal(
            await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!).action),
            action,
        );
    }
    await independentOptions.getByRole('button', { name: 'Done', exact: true }).click();
    await hosts
        .getByRole('button', { name: 'Hosts & related data: backup disabled', exact: true })
        .click();
    await hosts.getByRole('button', { name: 'Host backup options', exact: true }).click();
    const options = page.getByRole('dialog', { name: 'Host backup options', exact: true });
    await options
        .getByRole('checkbox', { name: 'Tunnels for restored hosts', exact: true })
        .uncheck();
    await page.keyboard.press('Escape');
    await options.waitFor({ state: 'hidden' });
    await hosts.getByRole('button', { name: 'Host backup options', exact: true }).click();
    await options.getByRole('switch', { name: 'Back up tunnels', exact: true }).click();
    await page.waitForFunction(
        () =>
            JSON.parse(document.body.dataset.layoutAction || '{}').action ===
            'policy-tunnels-false',
    );
    assert.equal(
        await options
            .getByRole('checkbox', { name: 'Tunnels for restored hosts', exact: true })
            .isDisabled(),
        true,
    );
    assert.equal(
        await options.getByRole('button', { name: 'Upload tunnels', exact: true }).isDisabled(),
        true,
    );
    assert.equal(
        await options.getByRole('button', { name: 'Restore tunnels', exact: true }).isDisabled(),
        true,
    );
    assert.equal(
        await options
            .getByRole('button', { name: 'Upload host snippets', exact: true })
            .isDisabled(),
        false,
    );
    await options.getByRole('switch', { name: 'Back up tunnels', exact: true }).click();
    await page.waitForFunction(
        () =>
            JSON.parse(document.body.dataset.layoutAction || '{}').action === 'policy-tunnels-true',
    );
    await page.keyboard.press('Escape');
    await hosts.getByRole('button', { name: 'Restore', exact: true }).click();
    let action = await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!));
    assert.equal(action.action, 'connections-restore');
    assert.equal(action.args.includeTunnels, false);
    assert.equal(action.args.includeHostDefinitions, true);
    await hosts
        .getByRole('button', { name: 'Hosts & related data: backup enabled', exact: true })
        .click();
    assert.equal(
        await hosts.getByRole('button', { name: 'Upload', exact: true }).isDisabled(),
        true,
    );
    await hosts
        .getByRole('button', { name: 'Hosts & related data: backup disabled', exact: true })
        .click();
    await hosts.getByRole('button', { name: 'Upload', exact: true }).click();
    assert.equal(
        await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!).action),
        'hosts-upload',
    );
    await page
        .getByRole('group', { name: 'Global snippets', exact: true })
        .getByRole('button', { name: 'Restore', exact: true })
        .click();
    assert.equal(
        await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!).action),
        'global-restore',
    );
    await page.getByRole('button', { name: 'Manage vault credentials', exact: true }).click();
    assert.equal(
        await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!).action),
        'credentials',
    );
    await page.getByRole('button', { name: 'Vault backup options', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Re-upload all credentials', exact: true }).click();
    action = await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!));
    assert.equal(action.action, 'vault-upload');
    assert.equal(action.args, true);

    const security = page.getByRole('region', {
        name: 'Google backup encryption security',
        exact: true,
    });
    await security.getByRole('button', { name: 'Manage encryption', exact: true }).click();
    await security.getByRole('button', { name: 'Regenerate Recovery Key', exact: true }).click();
    assert.equal(
        await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!).action),
        'recovery',
    );
    await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('fixture:busy', { detail: true })),
    );
    await page.waitForFunction(() => document.querySelector('main')?.dataset.busy === 'true');
    for (const name of [
        'Lock Encryption',
        'Change backup passphrase',
        'Regenerate Recovery Key',
        'Forget this device',
    ]) {
        assert.equal(await security.getByRole('button', { name, exact: true }).isDisabled(), true);
    }
    for (const button of await rows.getByRole('button', { name: /^(Upload|Restore)$/ }).all()) {
        assert.equal(await button.isDisabled(), true);
    }
    await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('fixture:busy', { detail: false })),
    );
    await page.waitForFunction(() => document.querySelector('main')?.dataset.busy === 'false');
    await security.getByRole('button', { name: 'Manage encryption', exact: true }).click();

    const themes = bundledPalettes();
    const customTheme = JSON.parse(readFileSync('tests/fixtures/themeDocument.json', 'utf8')).theme;
    await page.addStyleTag({ content: themes.map((theme) => theme.css).join('\n') });
    await page.evaluate(() => window.dispatchEvent(new Event('zync:theme-registry-ready')));
    const choices: Array<{ theme: string; customTheme?: unknown; accentColor?: string }> = [
        ...themes.map(({ id }) => ({ theme: id })),
        { theme: 'custom', customTheme },
        { theme: 'custom', customTheme, accentColor: '#ffce00' },
        { theme: 'custom', customTheme, accentColor: '#ffffff' },
        { theme: 'custom', customTheme, accentColor: '#000000' },
    ];
    for (const choice of choices) {
        await page.evaluate(
            (detail) => window.dispatchEvent(new CustomEvent('fixture:theme', { detail })),
            choice,
        );
        await page.waitForFunction(
            ({ theme, accentColor }) =>
                document.body.dataset.theme === theme &&
                document.body.style.getPropertyValue('--color-app-accent') === (accentColor ?? ''),
            choice,
        );
        const geometry = await page.evaluate(async () => {
            await Promise.all(document.getAnimations().map((animation) => animation.finished));
            const expected = document
                .querySelector('header button')!
                .getBoundingClientRect().height;
            const controls = Array.from(
                document.querySelectorAll<HTMLButtonElement>('[data-sync-domain-row] button'),
            ).filter((button) => !button.getAttribute('aria-label')?.startsWith('Manage '));
            return {
                expected,
                heights: controls.map((button) => button.getBoundingClientRect().height),
                overflow: document.documentElement.scrollWidth > window.innerWidth,
            };
        });
        assert.equal(geometry.overflow, false, choice.theme);
        assert.ok(
            geometry.heights.every((height) => height === geometry.expected),
            choice.theme,
        );
        await security
            .getByRole('button', { name: 'About Google backup encryption', exact: true })
            .click();
        const help = page.getByRole('region', {
            name: 'About Google backup encryption',
            exact: true,
        });
        await help.waitFor();
        const colors = await help.evaluate((element) => {
            const style = getComputedStyle(element);
            return { foreground: style.color, background: style.backgroundColor };
        });
        assert.ok(
            (colorContrast(colors.foreground, colors.background) ?? 0) >= 4.5,
            choice.theme + ' help contrast',
        );
        await page.keyboard.press('Escape');
    }
    await page.emulateMedia({ colorScheme: 'light' });
    await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('fixture:theme', { detail: { theme: 'system' } })),
    );
    await page.locator('body[data-theme=light]').waitFor();
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.locator('body[data-theme=dark]').waitFor();

    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
    );
    for (const row of await rows.all()) {
        const upload = await row.getByRole('button', { name: 'Upload', exact: true }).boundingBox();
        const restore = await row
            .getByRole('button', { name: 'Restore', exact: true })
            .boundingBox();
        assert.ok(upload && restore && upload.y === restore.y, 'Upload and Restore stay together');
    }
    const encryptionInfo = security.getByRole('button', {
        name: 'About Google backup encryption',
        exact: true,
    });
    await encryptionInfo.tap();
    const securityHelp = page.getByRole('region', {
        name: 'About Google backup encryption',
        exact: true,
    });
    await securityHelp.waitFor();
    const bounds = await securityHelp.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:layout-warning')));
    await security
        .getByRole('status')
        .filter({ hasText: 'Fixture Drive verification unavailable.' })
        .waitFor();
    assert.equal(
        await security
            .getByRole('button', { name: 'Change backup passphrase', exact: true })
            .isVisible(),
        false,
    );
    await security.getByRole('button', { name: 'Lock Encryption', exact: true }).click();
    await security.getByText('Encryption locked', { exact: true }).waitFor();
    await security.getByRole('button', { name: 'Unlock Google Encryption', exact: true }).click();
    await security.getByText('Encryption unlocked', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Google Drive account options', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Disconnect', exact: true }).click();
    assert.equal(
        await page.evaluate(() => JSON.parse(document.body.dataset.layoutAction!).action),
        'disconnect',
    );
    await page.getByText('Not connected', { exact: true }).waitFor();
    await page.setViewportSize({ width: 900, height: 850 });
}

try {
    await server.listen();
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage({
        reducedMotion: 'reduce',
        viewport: { width: 900, height: 850 },
        hasTouch: true,
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => {
        errors.push(error.message);
        console.error('Google encryption fixture runtime error:', error.message);
    });
    const base = server.resolvedUrls!.local[0];
    await page.route('**/*', (route) =>
        route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    await checkBackupLayout(page, new URL(fixture, base).href);
    await checkGroupedUpload(page, new URL(fixture, base).href);
    await checkCatalogRecovery(page, new URL(fixture, base).href);
    await checkSecurityConflicts(page, new URL(fixture, base).href);
    await checkConflictDisposal(page, new URL(fixture, base).href);
    await page.goto(new URL(fixture, base).href);
    const domainActions = page
        .getByTestId('domain-card')
        .getByRole('button', { name: /^(Upload|Restore)$/ });
    assert.ok((await domainActions.count()) > 0);
    for (const action of await domainActions.all()) {
        assert.equal(await action.isDisabled(), false);
    }
    await page.getByRole('button', { name: 'Toggle OAuth busy' }).click();
    for (const action of await domainActions.all()) {
        assert.equal(await action.isDisabled(), false);
    }
    await page.getByRole('button', { name: 'Toggle OAuth busy' }).click();
    await page.getByRole('button', { name: 'Manage encryption', exact: true }).click();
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
        () => document.querySelector('[data-testid=pending]')?.textContent === 'true',
    );
    for (const action of await domainActions.all()) {
        assert.ok(await action.isDisabled());
    }
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:complete-forget')));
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
    for (const [code, reason] of [
        [
            'oauth_token_refresh_failed',
            'Token refresh failed: invalid_grant — authorization expired.',
        ],
        [
            'provider_http_failed',
            'HTTP status client error (403 Forbidden) while reading Google Drive encryption metadata.',
        ],
        [
            'sync_collection_key_wrap_parse_failed',
            'The encryption metadata on Drive is invalid or incompatible (line 1, column 2).',
        ],
    ]) {
        const failure = `[${code}] Cannot verify the current Google encryption settings. ${reason}`;
        await page.evaluate(
            (value) =>
                window.dispatchEvent(new CustomEvent('fixture:unlock-failure', { detail: value })),
            failure,
        );
        await dialog.getByRole('button', { name: 'Unlock', exact: true }).click();
        await dialog.getByRole('alert').filter({ hasText: reason }).waitFor();
        assert.equal(await dialog.isVisible(), true);
        assert.equal(
            await dialog.getByPlaceholder('Enter passphrase').inputValue(),
            'new-passphrase',
        );
    }
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture:unlock-failure')));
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
    await page.getByRole('button', { name: 'Generate recovery result' }).click();
    let recoveryDialog = page.getByRole('dialog', { name: 'Recovery-key Rotation Incomplete' });
    await recoveryDialog
        .getByText('Rotation incomplete. Save the new key and keep the previous one.')
        .waitFor();
    assert.equal(
        (await recoveryDialog.locator('.font-mono .text-app-accent').allTextContents()).join('-'),
        'fixture-uncertain-key',
    );
    const feedback = JSON.parse(await page.getByTestId('recovery-feedback').innerText());
    assert.equal(feedback.type, 'warning');
    assert.equal(feedback.message.includes('fixture-uncertain-key'), false);
    await recoveryDialog.getByRole('button', { name: /saved my recovery key/i }).click();
    await recoveryDialog.waitFor({ state: 'hidden' });
    const encryptionBeforeReconnect = JSON.parse(await page.getByTestId('status').innerText());
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:authorization-expired')));
    const reconnectCard = page.getByTestId('reconnect-card');
    await reconnectCard.getByText('Reconnect required', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 850 });
    assert.ok(
        await reconnectCard.evaluate((element) => element.scrollWidth <= element.clientWidth),
    );
    const accountOptions = reconnectCard.getByRole('button', {
        name: 'Google Drive account options',
        exact: true,
    });
    await accountOptions.click();
    await page.getByRole('menuitem', { name: 'Disconnect', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await reconnectCard.getByRole('button', { name: /^Upload/ }).count(), 0);
    await page.setViewportSize({ width: 900, height: 850 });
    const reconnect = reconnectCard
        .getByRole('button', { name: 'Reconnect Google Drive', exact: true })
        .first();
    await reconnect.click();
    assert.equal(await reconnect.isDisabled(), true);
    assert.equal(await accountOptions.isDisabled(), true);
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:complete-reconnect')));
    await reconnectCard.getByText('Connected', { exact: true }).waitFor();
    await page.waitForFunction(
        () =>
            JSON.parse(document.querySelector('[data-testid=status]')!.textContent!).keyCached ===
            true,
    );
    const encryptionAfterReconnect = JSON.parse(await page.getByTestId('status').innerText());
    assert.equal(
        encryptionAfterReconnect.syncCollectionId,
        encryptionBeforeReconnect.syncCollectionId,
    );
    assert.equal(encryptionAfterReconnect.hasRecoveryKey, encryptionBeforeReconnect.hasRecoveryKey);
    assert.equal(
        encryptionAfterReconnect.rememberOnDevice,
        encryptionBeforeReconnect.rememberOnDevice,
    );
    assert.equal((await calls(page, 'sync_disconnect')).length, 0);
    assert.ok(
        (await calls(page, 'sync_collection_status')).some(
            (call) => call.args.forceRefresh === true,
        ),
    );
    await page.getByRole('button', { name: 'Generate recovery result' }).click();
    recoveryDialog = page.getByRole('dialog', { name: 'Google Encryption Recovery Key' });
    await recoveryDialog.waitFor();
    assert.equal(
        JSON.parse(await page.getByTestId('recovery-feedback').innerText()).type,
        'success',
    );
    assert.equal(
        (await recoveryDialog.locator('.font-mono .text-app-accent').allTextContents()).join('-'),
        'fixture-confirmed-key',
    );
    await recoveryDialog.getByRole('button', { name: /saved my recovery key/i }).click();
    await recoveryDialog.waitFor({ state: 'hidden' });
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:expire-key')));
    await page.getByRole('button', { name: 'Change backup passphrase', exact: true }).click();
    const expired = page.getByRole('dialog', { name: 'Change Google Backup Passphrase' });
    await expired.getByLabel('Current backup passphrase').fill('old-passphrase');
    await expired.getByLabel('New backup passphrase', { exact: true }).fill('new-passphrase');
    await expired.getByLabel('Confirm new backup passphrase').fill('new-passphrase');
    await expired.getByRole('button', { name: 'Change passphrase', exact: true }).click();
    await expired
        .getByRole('alert')
        .filter({ hasText: 'Unlock Google encryption first' })
        .waitFor();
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
    await expired.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:verification-failed')));
    await page
        .getByRole('region', { name: 'Google backup encryption security', exact: true })
        .getByRole('status')
        .filter({ hasText: 'Cannot verify the current Google encryption settings' })
        .waitFor();
    await page
        .getByRole('region', { name: 'Google backup encryption security', exact: true })
        .getByRole('status')
        .filter({ hasText: '403 Forbidden' })
        .waitFor();
    assert.equal(
        await page
            .getByRole('button', { name: 'Change backup passphrase', exact: true })
            .isDisabled(),
        true,
    );
    for (const action of await domainActions.all()) {
        assert.equal(await action.isDisabled(), true);
    }
    await page.evaluate(() => window.dispatchEvent(new Event('fixture:authorization-expired')));
    await reconnectCard.getByText('Reconnect required', { exact: true }).waitFor();
    const connectsBeforeDisconnect = (await calls(page, 'sync_connect')).length;
    await accountOptions.click();
    await page.getByRole('menuitem', { name: 'Disconnect', exact: true }).click();
    await reconnectCard.getByText('Not connected', { exact: true }).waitFor();
    await page.waitForFunction(
        () =>
            JSON.parse(document.querySelector('[data-testid=recovery-feedback]')!.textContent!)
                .message === 'Disconnected from Google Drive locally.',
    );
    assert.equal((await calls(page, 'sync_disconnect')).length, 1);
    assert.equal((await calls(page, 'sync_connect')).length, connectsBeforeDisconnect);
    assert.equal(await accountOptions.count(), 0);
    assert.equal(await reconnectCard.getByRole('button', { name: /^Upload/ }).count(), 0);
    assert.equal(
        JSON.parse(await page.getByTestId('status').innerText()).syncCollectionId,
        encryptionBeforeReconnect.syncCollectionId,
    );
    assert.deepEqual(errors, []);
    console.log(
        'Google encryption change, failure, duplicate-submit, secret clearing, forget confirmation, setup and remembered/session unlock checks passed.',
    );
} finally {
    await browser?.close();
    await server.close();
}
