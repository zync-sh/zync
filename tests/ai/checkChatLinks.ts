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
    assert.equal(await page.locator('img').count(), 0);
    await page.getByText('Answer image', { exact: true }).waitFor();
    await page.getByText('Explanation image', { exact: true }).waitFor();
    assert.equal(await page.getByRole('link').count(), 5);
    assert.equal(await page.getByRole('link', { name: 'Blocked file' }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Blocked script' }).count(), 0);
    assert.equal(await page.locator('code a, pre a').count(), 0);
    await page.getByText('Blocked file', { exact: true }).waitFor();
    await page.getByText('Blocked script', { exact: true }).waitFor();
    await page.locator('code').getByText('https://inline-code.example/', { exact: true }).waitFor();
    const command = await page.evaluate(() => window.chatLinksFixture.command);
    assert.equal(await page.locator('pre').filter({ hasText: command }).innerText(), command);
    for (const [field, term] of [
        ['Answer', 'index.js'],
        ['Explanation', 'config.json'],
    ]) {
        const paragraph = page.locator('p').filter({ hasText: `${field} first line` });
        assert.equal(await paragraph.innerText(), `${field} first line\n${field} second line`);
        const lines = await paragraph.evaluate((node) => {
            const text = node.firstChild!;
            const range = document.createRange();
            range.setStart(text, 0);
            range.setEnd(text, text.textContent!.indexOf('\n'));
            const first = range.getBoundingClientRect().top;
            range.setStart(text, text.textContent!.indexOf('\n') + 1);
            range.setEnd(text, text.textContent!.length);
            return { first, second: range.getBoundingClientRect().top };
        });
        assert.ok(lines.second > lines.first, `${field} soft newline must start a new line`);
        const prose = page.locator('p').filter({ hasText: `Use ${term} with` });
        assert.deepEqual(await prose.locator('code').allTextContents(), [
            term,
            "printf '%s\\n' 'hello'",
        ]);
        const quotedLink = page.getByRole('link', { name: `${field} 'guide'`, exact: true });
        assert.equal(
            await quotedLink.getAttribute('href'),
            `https://example.com/search?q=%27${field.toLowerCase()}%27`,
        );
        assert.equal(await quotedLink.locator('code').count(), 0);
    }
    const fenced = page.locator('pre code').filter({ hasText: "printf '%s\\n' 'hello'" });
    assert.equal(await fenced.textContent(), "printf '%s\\n' 'hello'\n");
    assert.equal(await fenced.evaluate((node) => getComputedStyle(node).whiteSpace), 'pre');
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
    await page.getByRole('link', { name: "Answer 'guide'", exact: true }).click();
    await page.getByRole('link', { name: "Explanation 'guide'", exact: true }).click();
    await page.waitForFunction(() => window.chatLinksFixture.opened.length === 5);
    assert.deepEqual(await page.evaluate(() => window.chatLinksFixture.opened), [
        'https://example.com/',
        'https://github.com/zync-sh/zync',
        'https://example.com/guide',
        'https://example.com/search?q=%27answer%27',
        'https://example.com/search?q=%27explanation%27',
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
