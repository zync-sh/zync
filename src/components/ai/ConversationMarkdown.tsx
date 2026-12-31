import type { InlineCode, Nodes, Text } from 'mdast';
import type { AnchorHTMLAttributes } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { openExternalHttpUrl, parseExternalHttpUrl } from '../../lib/externalLinks';

const MARKDOWN_PLUGINS = [remarkGfm, formatTechnicalTerms];

/** Render validated HTTP(S) conversation links through the system browser opener. */
export function ConversationLink({ href, children }: AnchorHTMLAttributes<HTMLAnchorElement>) {
    const safeHref = parseExternalHttpUrl(href);
    if (!safeHref) {
        return <span>{children}</span>;
    }

    return (
        <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-app-accent underline-offset-2 hover:underline"
            onClick={(event) => {
                event.preventDefault();
                void openExternalHttpUrl(safeHref);
            }}
        >
            {children}
        </a>
    );
}

const MARKDOWN_COMPONENTS: Components = {
    a: ConversationLink,
    /** Keep model-provided image sources inert while retaining their descriptions. */
    img: ({ alt }) => <span>{alt}</span>,
};

/** Format quoted prose terms after parsing, preserving code and complete link subtrees. */
function formatTechnicalTerms() {
    /** Replace prose text nodes without changing Markdown destinations or literal code. */
    function visit(node: Nodes): void {
        if (!('children' in node) || node.type === 'link' || node.type === 'linkReference') {
            return;
        }
        const children: Nodes[] = node.children;
        for (let index = children.length - 1; index >= 0; index--) {
            const child = children[index];
            if (child.type !== 'text') {
                visit(child);
                continue;
            }
            const parts = child.value.split(/'([^'\s]+)'/g);
            if (parts.length > 1) {
                children.splice(
                    index,
                    1,
                    ...parts.map<Text | InlineCode>((value, part) => ({
                        type: part % 2 === 0 ? 'text' : 'inlineCode',
                        value,
                    })),
                );
            }
        }
    }
    return visit;
}

/** Render AI replies, reasoning and summaries with Markdown and safe external links. */
export default function ConversationMarkdown({ children }: { children: string }) {
    return (
        <ReactMarkdown
            remarkPlugins={MARKDOWN_PLUGINS}
            components={MARKDOWN_COMPONENTS}
        >
            {children}
        </ReactMarkdown>
    );
}
