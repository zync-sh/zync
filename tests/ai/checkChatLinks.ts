import assert from 'node:assert/strict';

import type { Page } from 'playwright-core';

interface ChatLinksFixture {
    opened: string[];
    commands: string[];
    copied: string[];
    command: string;
}

declare global {
    interface Window {
        chatLinksFixture: ChatLinksFixture;
    }
}

/** Exercise real Ask replies, safe link activation, and unchanged command/query rendering. */
export async function checkChatLinks(page: Page, baseUrl: string) {
    await page.goto(`${baseUrl}/tests/ai/chatLinks.browser.html`, {
        waitUntil: 'domcontentloaded',
    });
    const bareLink = page.getByRole('link', { name: 'https://example.com', exact: true });
    await bareLink.waitFor();
    assert.equal(await page.getByRole('link').count(), 3);
    assert.equal(await page.getByRole('link', { name: 'Blocked file' }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Blocked script' }).count(), 0);
    assert.equal(await page.locator('code a, pre a').count(), 0);
    await page.getByText('Blocked file', { exact: true }).waitFor();
    await page.getByText('Blocked script', { exact: true }).waitFor();
    await page.locator('code').getByText('https://inline-code.example/', { exact: true }).waitFor();
    const command = await page.evaluate(() => window.chatLinksFixture.command);
    assert.equal(await page.locator('pre').filter({ hasText: command }).innerText(), command);
    const prompt = page
        .locator('p')
        .filter({ hasText: 'Show links without changing this prompt:' });
    assert.equal(await prompt.locator('a').count(), 0);
    assert.equal(await prompt.locator('code').innerText(), 'curl');
    const originalUrl = page.url();
    const originalPages = page.context().pages().length;
    for (const link of await page.getByRole('link').all()) {
        assert.equal(await link.getAttribute('target'), '_blank');
        assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
    }
    await bareLink.click();
    const project = page.getByRole('link', { name: 'Project', exact: true });
    await project.focus();
    await project.press('Enter');
    await page.getByRole('link', { name: 'Guide', exact: true }).click();
    await page.waitForFunction(() => window.chatLinksFixture.opened.length === 3);
    assert.deepEqual(await page.evaluate(() => window.chatLinksFixture.opened), [
        'https://example.com/',
        'https://github.com/zync-sh/zync',
        'https://example.com/guide',
    ]);
    assert.equal(page.url(), originalUrl, 'Links must not navigate the app WebView');
    assert.equal(
        page.context().pages().length,
        originalPages,
        'Links must not open WebView popups',
    );
    await page.getByRole('button', { name: 'RUN IN TERMINAL', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.chatLinksFixture.commands), [command]);
    await page.getByRole('button', { name: 'Copy', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.chatLinksFixture.copied), [command]);
}
