import assert from 'node:assert/strict';
import path from 'node:path';

import react from '@vitejs/plugin-react';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';

import { checkChatLinks } from './checkChatLinks';

const { chromium } = (await import(
    process.env.ZYNC_PLAYWRIGHT_MODULE || 'playwright-core'
)) as typeof import('playwright-core');
const server = await createServer({
    configFile: false,
    plugins: [
        {
            name: 'conversation-render-probe',
            enforce: 'pre',
            transform(code, id) {
                if (
                    !id.replaceAll('\\', '/').endsWith('/src/components/ai/ConversationThread.tsx')
                ) {
                    return;
                }
                const marker = 'const deferredText = useDeferredValue(text);';
                assert.ok(code.includes(marker));
                return code.replace(
                    marker,
                    `globalThis.conversationMarkdownRenders ??= 0; globalThis.conversationMarkdownRenders++; ${marker}`,
                );
            },
        },
        react(),
    ],
    cacheDir: path.resolve('node_modules/.vite-conversation-performance-tests'),
    server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/src-tauri/**', '**/.tmp*/**'] } },
    optimizeDeps: {
        entries: [
            'tests/ai/conversationPerformance.browser.html',
            'tests/ai/chatLinks.browser.html',
        ],
        include: ['@tauri-apps/api/mocks'],
        exclude: ['@enjoys/context-engine'],
    },
});

/** Opening output should keep its header in place. Following resumes at the bottom. */
async function checkToolExpansion(page: Page) {
    const scroller = page.locator('[data-conversation-scroll]');
    const tool = page.locator('[data-agent-message-id="fixture-203"]');
    const before = await scroller.evaluate(async (node) => {
        node.scrollTo({ top: node.scrollHeight, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        return { top: node.scrollTop, height: node.scrollHeight };
    });
    await tool.getByRole('button').click();
    await tool.locator('pre').waitFor();
    const after = await scroller.evaluate(async (node) => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return { top: node.scrollTop, height: node.scrollHeight };
    });
    assert.ok(after.height > before.height + 100);
    assert.equal(after.top, before.top, 'manual tool expansion must not scroll to the end');
    await scroller.evaluate(async (node) => {
        node.scrollTo({ top: node.scrollHeight, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        (
            window as unknown as { conversationFixture: { append(chunk: string): void } }
        ).conversationFixture.append('\nStreaming more output'.repeat(6));
    });
    await page.waitForFunction(
        (height) => {
            const node = document.querySelector('[data-conversation-scroll]')!;
            return (
                node.scrollHeight > height &&
                node.scrollHeight - node.clientHeight - node.scrollTop <= 1
            );
        },
        after.height,
        { timeout: 5000 },
    );
}

/** Release taller Markdown after the initial scroll settles, without sending another message. */
async function checkMarkdownScroll(
    page: Page,
    url: string,
    kind: 'thinking' | 'done',
    readHistory: boolean,
) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route(
        '**/ConversationMarkdown.tsx*',
        async (route) => {
            await gate;
            await route.continue();
        },
        { times: 1 },
    );
    await page.goto(url + '?' + kind, { waitUntil: 'domcontentloaded' });
    const message = page.locator('[data-agent-message-id="fixture-204"]');
    await message.getByText(/(Reasoning|Summary) step 23/).waitFor();
    const scroller = await message.evaluateHandle(
        (row) => row.closest<HTMLElement>('[data-conversation-scroll]')!,
    );
    await page.waitForFunction(
        (node) =>
            node.scrollTop > 0 &&
            node.scrollHeight - node.scrollTop - node.clientHeight <=
                parseFloat(getComputedStyle(node).paddingBottom) + 1,
        scroller,
    );
    const before = await scroller.evaluate(
        (node, { readHistory, kind }) => {
            if (readHistory) {
                const top = kind === 'done' ? node.scrollHeight - node.clientHeight - 150 : 100;
                node.scrollTo({ top, behavior: 'instant' });
            }
            return node.scrollHeight;
        },
        { readHistory, kind },
    );
    release();
    await message.locator(kind === 'thinking' ? 'ul' : 'table').waitFor();
    await page.evaluate(
        () =>
            new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
    );
    const after = await scroller.evaluate((node) => ({
        top: node.scrollTop,
        height: node.scrollHeight,
        remaining: node.scrollHeight - node.scrollTop - node.clientHeight,
        padding: parseFloat(getComputedStyle(node).paddingBottom),
    }));
    assert.ok(after.height > before + 20, 'Markdown must grow without a stream update');
    if (readHistory && kind === 'done') {
        assert.ok(
            after.remaining >= 149,
            'growth above the reader must not resume bottom following',
        );
    } else if (readHistory) {
        assert.equal(after.top, 100, 'keep the reading position in history');
    } else {
        assert.ok(
            after.remaining <= after.padding + 1,
            `${kind} Markdown left ${after.remaining}px below the viewport`,
        );
    }
    await scroller.dispose();
}

let browser: Browser | undefined;
try {
    await server.listen();
    browser = await chromium.launch({
        channel: process.env.ZYNC_BROWSER_CHANNEL || 'msedge',
        headless: true,
    });
    const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
    page.setDefaultTimeout(60000);
    await page.addInitScript(() => {
        Object.assign(window, {
            ipcRenderer: { invoke: async () => undefined, on: () => () => {}, off() {}, send() {} },
        });
    });
    await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.hostname === '127.0.0.1' || ['data:', 'blob:'].includes(url.protocol)
            ? route.continue()
            : route.abort();
    });
    const errors: string[] = [];
    let releaseMarkdown!: () => void;
    const markdown = new Promise<void>((resolve) => {
        releaseMarkdown = resolve;
    });
    await page.route('**/ConversationMarkdown.tsx*', async (route) => {
        await markdown;
        await route.continue();
    });
    page.on('pageerror', (error) => {
        errors.push(error.message);
        console.error('Conversation fixture:', error.message);
    });
    page.on('requestfailed', (request) =>
        console.error('Conversation fixture request:', request.url(), request.failure()),
    );
    const address = server.httpServer!.address();
    assert.ok(address && typeof address !== 'string');
    await page.goto(
        `http://127.0.0.1:${address.port}/tests/ai/conversationPerformance.browser.html`,
        { waitUntil: 'domcontentloaded' },
    );
    await page.getByText('First fragment', { exact: true }).waitFor();
    const reasoning = page.locator('[data-agent-message-id="fixture-200"]');
    await reasoning.getByText('Fixture message 200', { exact: true }).waitFor();
    assert.equal(await reasoning.locator('p').count(), 0);
    releaseMarkdown();
    await reasoning.locator('p').filter({ hasText: 'Fixture message 200' }).waitFor();
    assert.equal(await page.locator('[data-agent-message-id]').count(), 100);
    const renders = await page.evaluate(
        () =>
            (globalThis as unknown as { conversationMarkdownRenders: number })
                .conversationMarkdownRenders,
    );
    await page.evaluate(() =>
        (
            window as unknown as { conversationFixture: { append(): void } }
        ).conversationFixture.append(),
    );
    await page.getByText('First fragment and final fragment', { exact: true }).waitFor();
    assert.equal(
        await page.evaluate(
            () =>
                (globalThis as unknown as { conversationMarkdownRenders: number })
                    .conversationMarkdownRenders,
        ),
        renders,
        'streaming one tool must not reparse unchanged Markdown rows',
    );
    await page.getByRole('button', { name: 'Older messages', exact: true }).click();
    await page.getByRole('button', { name: 'Older messages', exact: true }).click();
    await page.getByText('Fixture message 0', { exact: true }).waitFor();
    await page.locator('[data-agent-message-id="fixture-5"]').getByRole('button').click();
    await page.getByText('Complete historical output', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Latest', exact: true }).click();
    await page.getByText('First fragment and final fragment', { exact: true }).waitFor();
    await checkToolExpansion(page);
    await page.getByRole('button', { name: 'Older messages', exact: true }).click();
    await page.getByText('Complete historical output', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-agent-message-id]').count(), 100);
    assert.equal(
        await page.evaluate(() =>
            (
                window as unknown as { conversationFixture: { count(): number } }
            ).conversationFixture.count(),
        ),
        205,
    );

    await page.evaluate(() =>
        (
            window as unknown as { conversationFixture: { finishRun(): void } }
        ).conversationFixture.finishRun(),
    );
    await page.getByRole('navigation', { name: 'Conversation pages' }).waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[data-agent-message-id]').count(), 100);
    const finished = await page
        .locator('p')
        .filter({ hasText: 'Finished fixture run' })
        .elementHandle();
    await page.waitForFunction(
        (element) => {
            const { top, bottom } = element.getBoundingClientRect();
            return top >= 0 && bottom <= window.innerHeight;
        },
        finished,
        { timeout: 5000 },
    );
    const fixture = page.url();
    for (const kind of ['thinking', 'done'] as const) {
        await checkMarkdownScroll(page, fixture, kind, false);
        await checkMarkdownScroll(page, fixture, kind, true);
    }
    await checkChatLinks(page, new URL(fixture).origin);
    // A failed optional renderer must leave the live thread usable.
    await page.route('**/ConversationMarkdown.tsx*', (route) =>
        route.fulfill({ contentType: 'application/javascript', body: 'throw Error("fixture");' }),
    );
    const fallback = page.waitForEvent('console', (message) =>
        message.text().includes('[AI] Markdown unavailable'),
    );
    await page.goto(fixture, { waitUntil: 'domcontentloaded' });
    await fallback;
    await reasoning.getByText('Fixture message 200', { exact: true }).waitFor();
    await page.getByText('First fragment', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
        'PASS bounded pages, full output access, stable Markdown, resumed auto-scroll, and Ask browser links',
    );
} finally {
    await browser?.close();
    await server.close();
}
