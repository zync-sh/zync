import type { AnchorHTMLAttributes } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { openExternalHttpUrl, parseExternalHttpUrl } from '../../lib/externalLinks';

const MARKDOWN_PLUGINS = [remarkGfm];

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
};

/** Render single-quoted technical terms such as 'index.js' as inline code. */
function formatTechnicalTerms(text: string): string {
    return text.replace(/'([^'\s]+)'/g, '`$1`');
}

/** Render formatted conversation text only when a reasoning message or summary needs it. */
export default function ConversationMarkdown({ children }: { children: string }) {
    return (
        <ReactMarkdown
            remarkPlugins={MARKDOWN_PLUGINS}
            components={MARKDOWN_COMPONENTS}
        >
            {formatTechnicalTerms(children)}
        </ReactMarkdown>
    );
}
