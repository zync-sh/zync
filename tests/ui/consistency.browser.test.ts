import assert from 'node:assert/strict';

import react from '@vitejs/plugin-react';
import type { Browser, Locator, Page } from 'playwright-core';
import { createServer } from 'vite';

import { checkHostThemes } from './checkHostThemes.js';
import { checkResponsiveLayouts } from './checkResponsiveLayouts.js';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');

/** Compare rendered properties after Tailwind class merging and theme resolution. */
async function appearance(control: Locator) {
    return control.evaluate((node) => {
        const style = getComputedStyle(node);
        return {
            height: style.height,
            radius: style.borderRadius,
            background: style.backgroundColor,
            padding: style.paddingLeft,
            color: style.color,
            font: style.fontSize,
            border: style.borderColor,
            opacity: style.opacity,
        };
    });
}

/** Check ordinary, invalid, disabled and keyboard states without relying on class strings. */
async function checkFields(page: Page) {
    const input = page.getByLabel('Name', { exact: true });
    const select = page.getByLabel('Profile', { exact: true });
    const notes = page.getByLabel('Notes', { exact: true });
    const errors = page.getByRole('switch', { name: 'Show errors' });
    const locked = page.getByRole('switch', { name: 'Locked' });
    const compact = page.getByRole('switch', { name: 'Compact' });
    await page.mouse.move(0, 0);
    const ordinary = await appearance(input);
    assert.deepEqual(await appearance(select), ordinary);
    assert.deepEqual(await appearance(notes), ordinary);
    const disabled = await appearance(locked);
    await locked.hover();
    assert.deepEqual(await appearance(locked), disabled);
    await compact.press('Space');
    const accent = await page
        .getByText('Local confirmation')
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(await compact.locator('rect').evaluate((el) => getComputedStyle(el).fill), accent);
    await compact.press('Enter');
    assert.equal(await compact.getAttribute('aria-checked'), 'false');

    await input.focus();
    await page.keyboard.press('Tab');
    assert.equal((await appearance(select)).border, accent);
    await select.press('ArrowDown');
    await page.getByRole('option', { name: 'Home' }).click();
    assert.equal(await select.innerText(), 'Home');
    assert.ok(await select.evaluate((el) => document.activeElement === el));
    await errors.click();
    const danger = await page
        .locator('#profile-error')
        .evaluate((el) => getComputedStyle(el).color);
    for (const field of [input, select, notes]) {
        assert.equal(await field.getAttribute('aria-invalid'), 'true');
        await field.hover();
        assert.equal((await appearance(field)).border, danger);
        assert.ok(
            await field.evaluate((el) =>
                Boolean(document.getElementById(el.getAttribute('aria-describedby') ?? '')),
            ),
        );
    }
    await select.press('ArrowDown');
    assert.equal((await appearance(select)).border, danger);
    await page.keyboard.press('Escape');
    await errors.click();
    await page.mouse.move(0, 0);
    assert.deepEqual(await appearance(select), ordinary);
}

/** Preserve modal ownership and portal cleanup while sharing action styling. */
async function checkConfirmations(page: Page) {
    // The portaled Select retains its wrapper even when the menu is closed.
    const portalChildren = page.locator('#modal-portal-root > *');
    const initialCount = await portalChildren.count();
    const dialog = page.getByRole('dialog', { name: 'Remove profile?' });
    const remove = dialog.getByRole('button', { name: 'Remove' });
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    await page.getByText('Local confirmation').click();
    await page.mouse.move(0, 0);
    const local = { remove: await appearance(remove), cancel: await appearance(cancel) };
    await remove.click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.locator('output').innerText(), 'Local confirmed');
    const global = page.getByText('Global confirmation');
    await global.click();
    await page.mouse.move(0, 0);
    assert.deepEqual({ remove: await appearance(remove), cancel: await appearance(cancel) }, local);
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.locator('output').innerText(), 'Global cancelled');
    await global.click();
    await remove.click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.locator('output').innerText(), 'Global confirmed');

    const primary = await appearance(page.getByText('Local confirmation'));
    await page.getByText('Queue confirmations').click();
    const first = page.getByRole('dialog', { name: 'Apply changes?' });
    const apply = first.getByRole('button', { name: 'Apply changes to this workspace' });
    assert.ok(await first.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.equal((await appearance(apply)).color, primary.color);
    await apply.click();
    const next = page.getByRole('dialog', { name: 'Continue?' });
    await next.getByRole('button', { name: 'Cancel' }).click();
    await next.waitFor({ state: 'detached' });
    assert.equal(await page.locator('output').innerText(), 'true,false');
    assert.equal(await portalChildren.count(), initialCount);
    await global.click({ trial: true });
}

const fixture = 'tests/ui/consistency.browser.html';
const server = await createServer({
    configFile: false,
    plugins: [react()],
    cacheDir: 'node_modules/.vite-ui-consistency',
    server: { host: '127.0.0.1', port: 0, watch: null },
    optimizeDeps: {
        entries: [fixture, 'tests/ui/responsiveLayouts.browser.html'],
        include: ['react-markdown', 'remark-gfm'],
        exclude: ['@enjoys/context-engine'],
    },
});
let browser: Browser | undefined;
try {
    await server.listen();
    const base = server.resolvedUrls!.local[0];
    browser = await chromium.launch({ channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage({
        reducedMotion: 'reduce',
        viewport: { width: 390, height: 800 },
    });
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.route('**/*', (route) =>
        route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    await page.goto(new URL(fixture, base).href);
    for (const theme of ['dark', 'light']) {
        await page.evaluate((name) => {
            document.body.dataset.overlayGalleryTheme = name;
        }, theme);
        await checkFields(page);
        await checkConfirmations(page);
        console.log(`Shared controls passed in ${theme} theme`);
    }
    await checkHostThemes(page, new URL(fixture + '?hostTheme', base).href);
    await checkResponsiveLayouts(page, base);
    assert.deepEqual(errors, []);
} finally {
    await browser?.close();
    await server.close();
}
