import { lazy, Suspense } from 'react';

/** Preserve the original message if formatting is still loading or unavailable. */
function PlainMessage({ children }: { children: string }) {
    return <span className="whitespace-pre-wrap">{children}</span>;
}

const ConversationMarkdown = lazy(() =>
    import('./ConversationMarkdown').catch((error) => {
        console.warn('[AI] Markdown unavailable, displaying plain text', error);
        return { default: PlainMessage };
    }),
);

/** Share lazy Markdown and safe external links across Ask replies and Agent messages. */
export function ConversationMessageText({ text }: { text: string }) {
    return (
        <Suspense fallback={<PlainMessage>{text}</PlainMessage>}>
            <ConversationMarkdown>{text}</ConversationMarkdown>
        </Suspense>
    );
}
