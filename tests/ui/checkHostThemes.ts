import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type { Page } from 'playwright-core';

import {
    colorContrast,
    contrastingForeground,
    opaqueCssColor,
} from '../../src/features/appearance/domain/colorContrast.js';
import { bundledPalettes } from '../appearance/bundledPalettes.js';

/** Check the actual Tailwind cascade, including a late registry and live OS changes. */
export async function checkHostThemes(page: Page, url: string) {
    await page.goto(url);
    await page.locator('body[data-ready=true]').waitFor();
    const themes = bundledPalettes();
    const customTheme = JSON.parse(readFileSync('tests/fixtures/themeDocument.json', 'utf8')).theme;
    const choose = async (theme: string, accentColor?: string) => {
        await page.evaluate(
            (detail) => {
                window.dispatchEvent(new CustomEvent('fixture:theme', { detail }));
            },
            { theme, accentColor, customTheme },
        );
    };

    /** Wait for the resolved theme and check the colors users see, including native selection. */
    async function check(id: string, accent: string) {
        await page.getByLabel('Override', { exact: true }).hover();
        await page.waitForFunction(
            ({ id, accent }) =>
                document.body.dataset.theme === id &&
                document.body.style.getPropertyValue('--zync-selection-background') === accent,
            { id, accent },
        );
        const colors = await page.evaluate(async () => {
            const panel = document.querySelector('main')!;
            await Promise.all(
                panel.getAnimations({ subtree: true }).map((animation) => animation.finished),
            );
            const button = getComputedStyle(panel.querySelector('button')!);
            const input = panel.querySelector('input')!;
            const selection = getComputedStyle(input, '::selection');
            const disabled = getComputedStyle(panel.querySelector('input:disabled')!);
            const protectedField = getComputedStyle(
                panel.querySelector('[data-zync-color-protected] input')!,
            );
            return {
                background: button.backgroundColor,
                text: button.color,
                panel: getComputedStyle(panel).backgroundColor,
                selection: selection.backgroundColor,
                selectedText: selection.color,
                thumb: getComputedStyle(panel.querySelector('[role=switch] circle')!).fill,
                track: getComputedStyle(panel.querySelector('[role=switch] rect')!).fill,
                override: getComputedStyle(input).color,
                overrideBackground: getComputedStyle(input).backgroundColor,
                disabled: disabled.color,
                disabledBackground: disabled.backgroundColor,
                protectedColor: protectedField.color,
                protectedBackground: protectedField.backgroundColor,
                semantic: Array.from(panel.querySelectorAll('main > span'), (el) => [
                    el.textContent,
                    getComputedStyle(el).color,
                ]),
            };
        });
        assert.equal(opaqueCssColor(colors.background), accent, id);
        assert.equal(opaqueCssColor(colors.text), contrastingForeground(accent), id);
        assert.equal(opaqueCssColor(colors.selection), accent, id);
        assert.equal(colors.selectedText, colors.text, id);
        assert.equal(opaqueCssColor(colors.track), accent, id);
        assert.ok((colorContrast(colors.thumb, colors.track) ?? 0) >= 3, id);
        assert.equal(opaqueCssColor(colors.override), '#123456', id);
        assert.equal(opaqueCssColor(colors.overrideBackground), '#fafafa', id);
        assert.equal(colors.disabled, colors.protectedColor, id);
        assert.equal(colors.disabledBackground, colors.protectedBackground, id);
        assert.ok((colorContrast(colors.disabled, colors.panel) ?? 0) >= 3, id);
        assert.equal(colors.semantic.length, 5);
        for (const [name, color] of colors.semantic) {
            assert.ok(
                (colorContrast(color, colors.panel) ?? 0) >= 4.5,
                id + ' ' + name + ' ' + color + ' on ' + colors.panel,
            );
        }
        const primary = page.getByRole('button', { name: 'Apply', exact: true });
        await primary.hover();
        const hovered = await primary.evaluate(async (button) => {
            await Promise.all(button.getAnimations().map((animation) => animation.finished));
            const style = getComputedStyle(button);
            return { fill: style.backgroundColor, text: style.color, opacity: style.opacity };
        });
        assert.notEqual(hovered.fill, colors.background, id);
        assert.equal(hovered.text, colors.text, id);
        assert.equal(hovered.opacity, '1', id);
        assert.ok((colorContrast(hovered.text, hovered.fill) ?? 0) >= 4.5, id + ' on hover');
        const compact = page.getByRole('button', { name: 'Compact action', exact: true });
        const icon = page.getByRole('button', { name: 'Compact icon action', exact: true });
        const rem = await page.evaluate(() =>
            Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
        );
        assert.equal((await compact.boundingBox())?.height, 1.75 * rem, id);
        assert.equal((await icon.boundingBox())?.width, 1.25 * rem, id);
        assert.equal((await icon.boundingBox())?.height, 1.25 * rem, id);
        const oldCount = Number(await page.getByTestId('migration-count').innerText());
        await icon.focus();
        await icon.press('Enter');
        await compact.click();
        assert.equal(
            Number(await page.getByTestId('migration-count').innerText()),
            oldCount + 2,
            id,
        );
        assert.ok(await page.getByRole('button', { name: 'Disabled icon action' }).isDisabled());
        const field = page.getByRole('textbox', { name: 'Compact native input' });
        const multiline = page.getByRole('textbox', { name: 'Compact native textarea' });
        for (const control of [field, multiline]) {
            const style = await control.evaluate((element) => {
                const computed = getComputedStyle(element);
                return { text: computed.color, fill: computed.backgroundColor };
            });
            assert.equal(style.text, colors.override, id);
            assert.equal(style.fill, colors.overrideBackground, id);
        }
        await field.fill(id);
        await multiline.fill(id + '\nsecond line');
        assert.equal(await field.inputValue(), id);
        assert.equal(await multiline.inputValue(), id + '\nsecond line');
        assert.equal(await page.getByTestId('compact-fields').locator(':scope > *').count(), 2, id);
    }
    await choose('oxide');
    await page.locator('body[data-theme=oxide]').waitFor();
    await page.addStyleTag({ content: themes.map((theme) => theme.css).join('\n') });
    await page.evaluate(() => {
        window.dispatchEvent(new Event('zync:theme-registry-ready'));
    });
    await check('oxide', '#ed756e');
    for (const { id, palette } of themes) {
        await choose(id);
        await check(id, palette.accent);
    }
    await choose('custom');
    await check('custom', customTheme.palette.accent);
    for (const accent of ['#ffce00', '#000000', '#ffffff', '#3bb49f', '#777777', '#767676']) {
        await choose('custom', accent);
        await check('custom', accent);
    }
    await choose('custom');
    await check('custom', customTheme.palette.accent);
    await page.emulateMedia({ colorScheme: 'dark' });
    await choose('system');
    await check('dark', '#797bce');
    await page.emulateMedia({ colorScheme: 'light' });
    await check('light', '#2563eb');
    assert.equal(await page.evaluate(() => localStorage.getItem('zync-theme')), 'system');
    console.log(
        'Passed ' +
            themes.length +
            ' bundled palettes, late registration, custom overrides, reset and system mode',
    );
}
