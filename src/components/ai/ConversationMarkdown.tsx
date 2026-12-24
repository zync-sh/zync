import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const MARKDOWN_PLUGINS = [remarkGfm];

/** Render single-quoted technical terms such as 'index.js' as inline code. */
function formatTechnicalTerms(text: string): string {
    return text.replace(/'([^'\s]+)'/g, '`$1`');
}

/** Render formatted conversation text only when a reasoning message or summary needs it. */
export default function ConversationMarkdown({ children }: { children: string }) {
    return (
        <ReactMarkdown remarkPlugins={MARKDOWN_PLUGINS}>
            {formatTechnicalTerms(children)}
        </ReactMarkdown>
    );
}
