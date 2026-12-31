import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type { Locator, Page } from 'playwright-core';

import { bundledPalettes } from '../appearance/bundledPalettes.js';

const fixture = 'tests/ui/responsiveLayouts.browser.html';
const customTheme = JSON.parse(readFileSync('tests/fixtures/themeDocument.json', 'utf8')).theme;

/** Load one production surface with isolated native ports and the trusted bundled theme styles. */
async function openSurface(page: Page, base: string, screen: string) {
    await page.goto(new URL(`${fixture}?screen=${screen}`, base).href);
    await page.locator('body[data-responsive-ready=true]').waitFor();
    await page.addStyleTag({
        content: bundledPalettes()
            .map(({ css }) => css)
            .join('\n'),
    });
}

/** Wait for the real host theme lifecycle before inspecting geometry or font sizes. */
async function chooseAppearance(page: Page, theme: string, font: number) {
    await page.evaluate(
        ({ theme, font, customTheme }) => {
            window.dispatchEvent(
                new CustomEvent('responsive:appearance', {
                    detail: { theme, globalFontSize: font, customTheme },
                }),
            );
        },
        { theme, font, customTheme },
    );
    await page.waitForFunction(
        ({ theme, font }) => {
            const expected =
                theme === 'system'
                    ? matchMedia('(prefers-color-scheme: dark)').matches
                        ? 'dark'
                        : 'light'
                    : theme;
            return (
                document.body.dataset.theme === expected &&
                getComputedStyle(document.documentElement).fontSize === `${font}px`
            );
        },
        { theme, font },
    );
    await page.evaluate(async () => {
        await Promise.all(
            document
                .getAnimations()
                .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
                .map((animation) => animation.finished.catch(() => {})),
        );
    });
}

/** Reject actual clipping, including a left-overflowing search field, rather than trusting scrollWidth alone. */
async function assertVisibleBounds(control: Locator) {
    const element = await control.elementHandle();
    assert.ok(element);
    try {
        await control.page().waitForFunction(
            (element) => {
                const rect = element.getBoundingClientRect();
                if (
                    rect.width <= 0 ||
                    rect.height <= 0 ||
                    rect.left < -1 ||
                    rect.top < -1 ||
                    rect.right > innerWidth + 1 ||
                    rect.bottom > innerHeight + 1
                ) {
                    return false;
                }
                for (let parent = element.parentElement; parent; parent = parent.parentElement) {
                    const style = getComputedStyle(parent);
                    const bounds = parent.getBoundingClientRect();
                    if (
                        /auto|scroll|hidden|clip/.test(style.overflowX) &&
                        (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)
                    ) {
                        return false;
                    }
                    if (
                        /auto|scroll|hidden|clip/.test(style.overflowY) &&
                        (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1)
                    ) {
                        return false;
                    }
                }
                return true;
            },
            element,
            { timeout: 5000 },
        );
    } catch (cause) {
        const geometry = await control.evaluate((element) => {
            const parents = [];
            for (let parent = element.parentElement; parent; parent = parent.parentElement) {
                parents.push({
                    tag: parent.tagName,
                    bounds: parent.getBoundingClientRect().toJSON(),
                    overflow: getComputedStyle(parent).overflow,
                    scrollTop: parent.scrollTop,
                });
            }
            return {
                label: element.textContent,
                bounds: element.getBoundingClientRect().toJSON(),
                parents,
            };
        });
        throw new Error(`Clipped control: ${JSON.stringify(geometry)}`, { cause });
    }
}

/** Scroll only a user-scrollable ancestor; hidden-overflow programmatic scrolling must not mask regressions. */
async function revealByScrolling(control: Locator) {
    await control.evaluate((element) => {
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
            if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) {
                parent.scrollTop +=
                    element.getBoundingClientRect().top -
                    parent.getBoundingClientRect().top -
                    parent.clientHeight / 2;
            }
        }
    });
    await assertVisibleBounds(control);
}

/** Apply each bundled, imported and system palette to the failing large-text viewport profiles. */
async function checkThemeMatrix(page: Page, check: () => Promise<void>, widths = [900, 800, 640]) {
    const choices = [
        ...bundledPalettes().map(({ id }) => ({ theme: id, scheme: 'dark' as const })),
        { theme: 'custom', scheme: 'dark' as const },
        { theme: 'system', scheme: 'light' as const },
        { theme: 'system', scheme: 'dark' as const },
    ];
    for (const { theme, scheme } of choices) {
        await page.emulateMedia({ colorScheme: scheme });
        for (const width of widths) {
            const font = width === 900 ? 20 : 24;
            await page.setViewportSize({ width, height: width === 900 ? 640 : 600 });
            await chooseAppearance(page, theme, font);
            await check();
        }
    }
}

/** Keep navigation scrolling local and preserve keyboard activation and the General editor choice. */
async function checkSettings(page: Page, base: string) {
    await openSurface(page, base, 'settings');
    const tabs = page.getByRole('tablist', { name: 'Settings sections' });
    const json = page.getByRole('button', { name: 'settings.json', exact: true });
    await checkThemeMatrix(page, async () => {
        const edgeGap = await tabs.evaluate((element) => {
            const panel = element.parentElement!;
            return (
                panel.getBoundingClientRect().right -
                Number.parseFloat(getComputedStyle(panel).borderRightWidth) -
                element.getBoundingClientRect().right
            );
        });
        assert.ok(Math.abs(edgeGap) <= 1, `Settings scrollbar inset: ${edgeGap}px`);
        await assertVisibleBounds(json);
        await revealByScrolling(tabs.getByRole('tab', { name: 'About', exact: true }));
        await revealByScrolling(tabs.getByRole('tab', { name: 'General', exact: true }));
    });
    const general = tabs.getByRole('tab', { name: 'General', exact: true });
    await general.focus();
    await general.press('End');
    const about = tabs.getByRole('tab', { name: 'About', exact: true });
    await assertVisibleBounds(about);
    assert.ok(await about.evaluate((element) => document.activeElement === element));
    await about.press('Enter');
    await page.getByRole('tabpanel', { name: 'About', exact: true }).waitFor();
    await revealByScrolling(general);
    await general.click();
    const panel = page.getByRole('tabpanel', { name: 'General', exact: true });
    await checkThemeMatrix(page, async () => {
        const editor = panel.getByRole('button', { name: 'Unavailable editor', exact: true });
        await revealByScrolling(editor);
        assert.ok(
            await panel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
        );
        const description = page.getByText('Default File Editor', { exact: true }).locator('..');
        assert.ok((await description.boundingBox())!.width >= 150);
    });
}

/** Preserve export selections and action callbacks while keeping the footer visible without hidden scrolling. */
async function checkExport(page: Page, base: string) {
    await openSurface(page, base, 'export');
    const dialog = page.getByRole('dialog', { name: 'Export connections' });
    const action = dialog.getByRole('button', { name: 'Export (1)', exact: true });
    await checkThemeMatrix(page, async () => {
        await assertVisibleBounds(action);
        await assertVisibleBounds(dialog.getByRole('button', { name: 'Cancel', exact: true }));
    });
    await action.click();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(() => JSON.parse(document.body.dataset.exportReceipt!)), [
        'zync',
        ['responsive-host'],
        'connections',
        false,
    ]);
}

/** Allow a pointer to advance the wizard through ordinary scrolling, then reach its unchanged form actions. */
async function checkTunnel(page: Page, base: string) {
    await openSurface(page, base, 'tunnel');
    const action = page.getByRole('button', { name: 'Continue', exact: true });
    await checkThemeMatrix(page, () => revealByScrolling(action));
    await action.click();
    const save = page.getByRole('button', { name: 'Save forward', exact: true });
    await revealByScrolling(save);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click({ trial: true });
}

/** Keep search on one row inside narrow, short panes and preserve keyboard shortcuts. */
async function checkSearch(page: Page, base: string) {
    await openSurface(page, base, 'search');
    const input = page.getByPlaceholder('Find...', { exact: true });
    const actions = [
        page.getByRole('button', { name: 'Previous (Shift+Enter)' }),
        page.getByRole('button', { name: 'Next (Enter)' }),
        page.getByRole('button', { name: 'Close terminal search' }),
    ];
    await checkThemeMatrix(page, async () => {
        const width = page.viewportSize()!.width;
        for (const height of [600, 80]) {
            await page.setViewportSize({ width, height });
            await assertVisibleBounds(input);
            const inputBounds = await input.boundingBox();
            assert.ok(inputBounds);
            for (const action of actions) {
                await assertVisibleBounds(action);
                const actionBounds = await action.boundingBox();
                assert.ok(actionBounds);
                assert.ok(
                    Math.abs(
                        actionBounds.y +
                            actionBounds.height / 2 -
                            inputBounds.y -
                            inputBounds.height / 2,
                    ) <= 1,
                    'Search actions must stay on the same row as the input',
                );
            }
        }
    }, [320, 400]);
    await input.fill('service');
    await input.press('Enter');
    assert.equal(await page.getByTestId('search-action').innerText(), 'next');
    await input.press('Shift+Enter');
    assert.equal(await page.getByTestId('search-action').innerText(), 'previous');
    await input.press('Escape');
    await input.waitFor({ state: 'hidden' });
    assert.equal(await page.getByTestId('search-action').innerText(), 'closed');
}

/** Wait for the animated highlight to occupy the selected button's actual grid area. */
async function assertAiModeAlignment(page: Page, selected: 'ASK' | 'AGENT') {
    const group = page.getByRole('group', { name: 'AI mode', exact: true });
    const button = group.getByRole('button', { name: selected, exact: true });
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    const element = await group.elementHandle();
    assert.ok(element);
    await page.waitForFunction(
        (group) => {
            const active = group.querySelector('button[aria-pressed="true"]');
            const indicator = group.querySelector(':scope > div[aria-hidden="true"]');
            if (!active || !indicator) {
                return false;
            }
            const buttonBounds = active.getBoundingClientRect();
            const indicatorBounds = indicator.getBoundingClientRect();
            return (['x', 'y', 'width', 'height'] as const).every(
                (key) => Math.abs(buttonBounds[key] - indicatorBounds[key]) <= 1,
            );
        },
        element,
        { timeout: 5000 },
    );
}

/** Measure painted text so a narrow approved plan cannot hide overlap inside element bounds. */
async function checkApprovedPlan(panel: Locator, width: number) {
    assert.equal((await panel.boundingBox())!.width, width);
    const plan = panel.locator('[data-agent-message-id="responsive-approved-plan"]');
    const title = plan.getByText('Proposed Plan', { exact: true });
    const summary = plan.getByText(
        'Approved plan summary remains readable across the full text column.',
        { exact: true },
    );
    const badge = plan.getByText('Approved', { exact: true });
    await revealByScrolling(title);
    const titleNode = await title.elementHandle();
    const summaryNode = await summary.elementHandle();
    const badgeNode = await badge.elementHandle();
    assert.ok(titleNode && summaryNode && badgeNode);
    try {
        const geometry = await panel.page().evaluate(
            ({ title, summary, badge }) => {
                const textRects = (element: Element) => {
                    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
                    const rects = [];
                    while (walker.nextNode()) {
                        if (!walker.currentNode.textContent?.trim()) {
                            continue;
                        }
                        const range = document.createRange();
                        range.selectNodeContents(walker.currentNode);
                        rects.push(
                            ...Array.from(range.getClientRects(), (rect) => ({
                                left: rect.left,
                                right: rect.right,
                                top: rect.top,
                                bottom: rect.bottom,
                            })),
                        );
                    }
                    return rects;
                };
                const column = summary.parentElement!;
                const header = column.parentElement!;
                const headerStyle = getComputedStyle(header);
                const icon = header.querySelector(':scope > svg')!;
                const columnBounds = column.getBoundingClientRect();
                const badgeBounds = badge.getBoundingClientRect();
                return {
                    font: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
                    title: textRects(title),
                    summary: textRects(summary),
                    badge: [
                        ...textRects(badge),
                        {
                            left: badgeBounds.left,
                            right: badgeBounds.right,
                            top: badgeBounds.top,
                            bottom: badgeBounds.bottom,
                        },
                    ],
                    left: columnBounds.left,
                    right: columnBounds.right,
                    width: columnBounds.width,
                    expectedWidth:
                        header.getBoundingClientRect().width -
                        Number.parseFloat(headerStyle.paddingLeft) -
                        Number.parseFloat(headerStyle.paddingRight) -
                        icon.getBoundingClientRect().width -
                        Number.parseFloat(headerStyle.columnGap),
                };
            },
            { title: titleNode, summary: summaryNode, badge: badgeNode },
        );
        assert.equal(geometry.font, 24);
        assert.ok(
            Math.abs(geometry.width - geometry.expectedWidth) <= 1,
            `${width}px: summary must retain the full text column`,
        );
        const groups = [geometry.title, geometry.summary, geometry.badge];
        for (const rects of groups) {
            assert.ok(rects.length > 0);
            assert.ok(
                rects.every(
                    (rect) => rect.left >= geometry.left - 1 && rect.right <= geometry.right + 1,
                ),
                `${width}px: painted text must fit its column`,
            );
        }
        for (let first = 0; first < groups.length; first++) {
            for (let second = first + 1; second < groups.length; second++) {
                assert.ok(
                    !groups[first].some((a) =>
                        groups[second].some(
                            (b) =>
                                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
                        ),
                    ),
                    `${width}px: plan title, badge and summary must not overlap`,
                );
            }
        }
    } finally {
        await Promise.all([titleNode.dispose(), summaryNode.dispose(), badgeNode.dispose()]);
    }
}

/** Keep plan actions and long tool headers reachable in the real narrow Agent sidebar. */
async function checkNarrowAiActions(page: Page) {
    const panel = page.getByRole('complementary', { name: 'AI Assistant', exact: true });
    const modes = panel.getByRole('group', { name: 'AI mode', exact: true });
    assert.equal((await panel.boundingBox())!.width, 300);
    await modes.getByRole('button', { name: 'AGENT', exact: true }).click();
    await assertAiModeAlignment(page, 'AGENT');
    const plan = panel.locator('[data-agent-message-id="responsive-plan"]');
    await revealByScrolling(plan.getByText('Proposed Plan', { exact: true }));
    await assertVisibleBounds(plan.getByText('1 step', { exact: true }));
    const approve = plan.getByRole('button', { name: 'Approve & Execute', exact: true });
    const reject = plan.getByRole('button', { name: 'Reject', exact: true });
    await revealByScrolling(approve);
    await assertVisibleBounds(reject);
    await approve.click({ trial: true });
    await reject.click({ trial: true });
    await checkApprovedPlan(panel, 300);
    const tool = panel.locator('[data-agent-message-id="responsive-tool"]');
    await revealByScrolling(tool.getByRole('button'));
    await assertVisibleBounds(tool.locator('button > span:last-child'));
    assert.ok(
        await tool
            .getByText('synthetic_tool_with_a_very_long_name', { exact: true })
            .evaluate((node) => node.clientWidth > 0 && node.scrollWidth > node.clientWidth),
    );
    await modes.getByRole('button', { name: 'ASK', exact: true }).click();
    await assertAiModeAlignment(page, 'ASK');
    await panel.getByRole('separator', { name: 'Resize AI panel', exact: true }).press('Home');
    await page.waitForFunction(
        () =>
            document
                .querySelector('[aria-label="Resize AI panel"]')
                ?.getAttribute('aria-valuenow') === '250',
    );
    for (const font of [14, 24]) {
        await chooseAppearance(page, 'dark', font);
        assert.equal((await panel.boundingBox())!.width, 250);
        const provider = panel.getByRole('button', { name: 'Ollama', exact: true }).first();
        const model = panel
            .getByRole('button', { name: 'synthetic-model-with-a-very-long-name', exact: true })
            .first();
        await assertVisibleBounds(provider);
        await assertVisibleBounds(model);
        assert.ok(
            await model.locator('span').evaluate((node) => node.scrollWidth > node.clientWidth),
        );
        await provider.click();
        const providerMenu = provider.locator('..').locator(':scope > div');
        await assertVisibleBounds(providerMenu);
        const providerHeading = providerMenu.getByText('Provider', { exact: true });
        const providerOption = providerMenu.getByRole('button', { name: 'OpenAI', exact: true });
        for (const [element, baseline] of [
            [providerHeading, 9],
            [providerOption, 11],
        ] as const) {
            const size = await element.evaluate((node) =>
                Number.parseFloat(getComputedStyle(node).fontSize),
            );
            assert.ok(Math.abs(size - (baseline * font) / 14) < 0.05);
        }
        await provider.click();
        await providerMenu.waitFor({ state: 'hidden' });
        await model.click();
        const modelMenu = model.locator('..').locator(':scope > div');
        await assertVisibleBounds(modelMenu);
        const modelHeading = modelMenu.getByText('Ollama models', { exact: true });
        const modelOption = modelMenu.getByRole('button').locator('span').first();
        for (const [element, baseline] of [
            [modelHeading, 9],
            [modelOption, 11],
        ] as const) {
            const size = await element.evaluate((node) =>
                Number.parseFloat(getComputedStyle(node).fontSize),
            );
            assert.ok(Math.abs(size - (baseline * font) / 14) < 0.05);
        }
        await model.click();
        await modelMenu.waitFor({ state: 'hidden' });
    }
    await modes.getByRole('button', { name: 'AGENT', exact: true }).click();
    await assertAiModeAlignment(page, 'AGENT');
    await checkApprovedPlan(panel, 250);
    await modes.getByRole('button', { name: 'ASK', exact: true }).click();
    await assertAiModeAlignment(page, 'ASK');
}

/** Scale conversation states and keep narrow composer and command actions reachable. */
async function checkAiTypography(page: Page, base: string) {
    await page.setViewportSize({ width: 1300, height: 800 });
    await openSurface(page, base, 'ai');
    await page.locator('[data-agent-message-id="responsive-tool"]').getByRole('button').click();
    const bodyText = [
        page.getByText('Synthetic Ask response', { exact: true }),
        page.getByText('Synthetic Agent request', { exact: true }),
        page.getByText('Synthetic Agent reasoning', { exact: true }),
        page.getByText('Synthetic Agent summary', { exact: true }),
        page.getByText('Synthetic plan summary', { exact: true }),
        page.getByText('Synthetic plan step', { exact: true }),
        page.getByText('Synthetic checkpoint question', { exact: true }),
        page.locator('textarea'),
    ];
    const smallText = [
        page.getByText('Synthetic plan reason', { exact: true }),
        page.getByText('Synthetic tool output', { exact: true }),
        page.getByText('Synthetic old text', { exact: true }),
        page.getByText('Synthetic new text', { exact: true }),
        page.getByText('Synthetic setup error', { exact: true }),
    ];
    for (const theme of [...bundledPalettes().map(({ id }) => id), 'custom', 'system']) {
        for (const font of [14, 20, 24]) {
            await chooseAppearance(page, theme, font);
            for (const element of bodyText) {
                await element.waitFor();
                const size = await element.evaluate((node) =>
                    Number.parseFloat(getComputedStyle(node).fontSize),
                );
                assert.ok(Math.abs(size - (12 * font) / 14) < 0.05, `${theme}, ${font}px: ${size}`);
            }
            for (const element of smallText) {
                await element.waitFor();
                const size = await element.evaluate((node) =>
                    Number.parseFloat(getComputedStyle(node).fontSize),
                );
                assert.ok(Math.abs(size - (11 * font) / 14) < 0.05, `${theme}, ${font}px: ${size}`);
            }
            const query = page.getByText('Explain this service configuration', { exact: true });
            const size = await query.evaluate((node) =>
                Number.parseFloat(getComputedStyle(node).fontSize),
            );
            assert.ok(Math.abs(size - (12.5 * font) / 14) < 0.05);
            await assertAiModeAlignment(page, 'ASK');
            const modes = page.getByRole('group', { name: 'AI mode', exact: true });
            const controls = modes.locator('..').getByRole('button');
            assert.equal(await controls.count(), 4);
            for (const control of await controls.all()) {
                const size = await control.evaluate((node) =>
                    Number.parseFloat(getComputedStyle(node).fontSize),
                );
                assert.ok(
                    Math.abs(size - (10 * font) / 14) < 0.05,
                    `${theme}, ${font}px picker: ${size}`,
                );
            }
            if (font === 24) {
                const panel = page.locator('[data-shared-sidebar][data-sidebar-position="right"]');
                assert.equal((await panel.boundingBox())!.width, 300);
                for (const control of await controls.all()) {
                    await assertVisibleBounds(control);
                }
                await revealByScrolling(page.getByRole('button', { name: 'Copy', exact: true }));
            }
            await modes.getByRole('button', { name: 'AGENT', exact: true }).click();
            await assertAiModeAlignment(page, 'AGENT');
            await modes.getByRole('button', { name: 'ASK', exact: true }).click();
            await assertAiModeAlignment(page, 'ASK');
        }
    }
    const modes = page.getByRole('group', { name: 'AI mode', exact: true });
    const agent = modes.getByRole('button', { name: 'AGENT', exact: true });
    await agent.focus();
    await agent.press('Space');
    for (const font of [10, 14, 20, 24]) {
        await chooseAppearance(page, 'dark', font);
        await assertAiModeAlignment(page, 'AGENT');
    }
    await agent.press('Shift+Tab');
    const ask = modes.getByRole('button', { name: 'ASK', exact: true });
    assert.ok(await ask.evaluate((element) => document.activeElement === element));
    await ask.press('Enter');
    await assertAiModeAlignment(page, 'ASK');
    await page.locator('textarea').fill('Unsent fixture draft');
    assert.equal(await page.locator('textarea').inputValue(), 'Unsent fixture draft');
    await page.getByRole('button', { name: 'Copy', exact: true }).click();
    assert.equal(
        await page.locator('body').getAttribute('data-copied-command'),
        'echo synthetic-command',
    );
    await checkNarrowAiActions(page);
}

/** Exercise responsive layout and AI typography regressions using production components. */
export async function checkResponsiveLayouts(page: Page, base: string) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await checkSettings(page, base);
    console.log('Responsive Settings navigation and editor preference passed');
    await checkExport(page, base);
    console.log('Responsive export footer and receipt passed');
    await checkTunnel(page, base);
    console.log('Responsive port-forward wizard passed');
    await checkSearch(page, base);
    console.log('Narrow terminal search and keyboard callbacks passed');
    await checkAiTypography(page, base);
    console.log(
        'Responsive Settings, export, tunnel, terminal search and AI typography checks passed',
    );
}
