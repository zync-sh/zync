import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isValidElement, type MouseEvent as ReactMouseEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import ConversationMarkdown, {
    ConversationLink,
} from '../../src/components/ai/ConversationMarkdown.js';

/** Install a temporary global window double and restore the previous descriptor on cleanup. */
function withWindowDouble(
    value: Record<string, unknown>,
    run: () => void | Promise<void>,
): Promise<void> {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value,
    });
    return Promise.resolve()
        .then(run)
        .finally(() => {
            if (previous) {
                Object.defineProperty(globalThis, 'window', previous);
            } else {
                Reflect.deleteProperty(globalThis, 'window');
            }
        });
}

test('ConversationMarkdown renders HTTP(S) links as external anchors and neutralizes unsafe links', () => {
    const html = renderToStaticMarkup(
        <ConversationMarkdown>
            {
                'See [Zync](https://zync.thesudoer.in), [Local](http://localhost:8080), [File](file:///etc/passwd), and [Script](javascript:alert(1)).'
            }
        </ConversationMarkdown>,
    );

    assert.match(
        html,
        /<a href="https:\/\/zync\.thesudoer\.in\/" target="_blank" rel="noopener noreferrer"/,
    );
    assert.match(
        html,
        /<a href="http:\/\/localhost:8080\/" target="_blank" rel="noopener noreferrer"/,
    );
    assert.equal(html.includes('file:///etc/passwd'), false);
    assert.equal(html.includes('javascript:alert(1)'), false);
    assert.match(html, /<span>File<\/span>/);
    assert.match(html, /<span>Script<\/span>/);
});

test('ConversationLink prevents default WebView navigation and invokes shell:open', async () => {
    const element = ConversationLink({
        href: 'https://github.com/zync-sh/zync',
        children: 'Repository',
    });
    assert.equal(isValidElement(element), true);
    assert.equal(element.type, 'a');

    const props = element.props as {
        href?: string;
        target?: string;
        rel?: string;
        onClick?: (event: ReactMouseEvent<HTMLAnchorElement>) => void;
    };
    assert.equal(props.href, 'https://github.com/zync-sh/zync');
    assert.equal(props.target, '_blank');
    assert.equal(props.rel, 'noopener noreferrer');
    assert.equal(typeof props.onClick, 'function');

    const calls: Array<{ channel: string; url: unknown }> = [];
    let prevented = false;

    await withWindowDouble(
        {
            ipcRenderer: {
                invoke: async (channel: string, url: unknown) => {
                    calls.push({ channel, url });
                },
            },
        },
        async () => {
            props.onClick?.({
                preventDefault: () => {
                    prevented = true;
                },
            } as ReactMouseEvent<HTMLAnchorElement>);
            await Promise.resolve();
        },
    );

    assert.equal(prevented, true);
    assert.deepEqual(calls, [{ channel: 'shell:open', url: 'https://github.com/zync-sh/zync' }]);
});

test('ConversationLink renders non-HTTP(S) links as inert spans', () => {
    for (const href of [undefined, '', '/local/path', 'file:///etc/hosts', 'javascript:void(0)']) {
        const element = ConversationLink({ href, children: 'Blocked' });
        assert.equal(isValidElement(element), true);
        assert.equal(element.type, 'span');
    }
});

test('Markdown images render as inert alt text while normal links remain anchors', () => {
    const html = renderToStaticMarkup(
        <ConversationMarkdown>
            {[
                '![Example image](https://images.example.com/image.png)',
                '![Reference image][image]',
                '[image]: https://images.example.com/reference.png',
                '![](https://images.example.com/empty.png)',
                '[Example](https://example.com)',
            ].join('\n\n')}
        </ConversationMarkdown>,
    );

    assert.equal(html.includes('<img'), false);
    assert.equal(html.includes('images.example.com'), false);
    assert.match(html, /<span>Example image<\/span>/);
    assert.match(html, /<span>Reference image<\/span>/);
    assert.match(html, /<a href="https:\/\/example\.com\/"[^>]*>Example<\/a>/);
});

test('technical-term formatting preserves code, link labels and destinations', () => {
    const html = renderToStaticMarkup(
        <ConversationMarkdown>
            {[
                "Open 'index.js' and **'config.json'**.",
                "Run `printf '%s\\n' 'hello'`.",
                "```sh\nprintf '%s\\n' 'hello'\n```",
                "[Quoted 'guide'](https://example.com/search?q='hello')",
                "[Reference 'guide'][guide]",
                "[guide]: https://example.com/search?q='world'",
            ].join('\n\n')}
        </ConversationMarkdown>,
    );

    assert.match(
        html,
        /Open <code>index\.js<\/code> and <strong><code>config\.json<\/code><\/strong>/,
    );
    assert.match(html, /<code>printf &#x27;%s\\n&#x27; &#x27;hello&#x27;<\/code>/);
    assert.match(
        html,
        /<pre><code class="language-sh">printf &#x27;%s\\n&#x27; &#x27;hello&#x27;\n<\/code><\/pre>/,
    );
    assert.match(html, /href="https:\/\/example\.com\/search\?q=%27hello%27"/);
    assert.match(html, />Quoted &#x27;guide&#x27;<\/a>/);
    assert.match(html, /href="https:\/\/example\.com\/search\?q=%27world%27"/);
    assert.match(html, />Reference &#x27;guide&#x27;<\/a>/);
});
