import { AlertTriangle, Copy, Play, ShieldAlert, ShieldCheck, Terminal, User } from 'lucide-react';
import { memo, useCallback } from 'react';

import type { AiDisplayEntry } from '../../ai/types/common';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/Button.js';
import { AgentIcon } from './AgentIcon';
import { AiSetupErrorCard } from './AiSetupErrorCard';
import { ConversationMessageText } from './ConversationMessageText';
import type { ProviderValue } from './providerCatalog';

interface AiChatMessageProps {
    entry: AiDisplayEntry;
    onRunCommand?: (command: string) => void;
}

const SAFETY_CONFIG = {
    safe: {
        label: 'SAFE',
        icon: ShieldCheck,
        cls: 'text-app-success bg-emerald-500/10 border-emerald-500/20',
    },
    moderate: {
        label: 'MODERATE',
        icon: ShieldAlert,
        cls: 'text-app-warning bg-yellow-500/10 border-yellow-500/20',
    },
    dangerous: {
        label: 'DANGEROUS',
        icon: AlertTriangle,
        cls: 'text-app-danger bg-red-500/10 border-red-500/20',
    },
} as const;

const RESPONSE_TEXT_CLASSES =
    'leading-relaxed break-words [&_p]:whitespace-pre-wrap [&_p]:mb-1.5 [&_p:last-child]:mb-0 ' +
    '[&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 ' +
    '[&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-app-surface/80 ' +
    '[&_code]:font-mono [&_code]:text-app-accent [&_code]:text-[length:var(--zync-ai-font-small,11px)] ' +
    '[&_pre]:overflow-x-auto [&_pre]:whitespace-pre [&_pre]:rounded [&_pre]:p-2 ' +
    '[&_pre_code]:bg-transparent [&_pre_code]:p-0';

/** Copy the original response text independently of its rendered typography. */
function CopyButton({ text }: { text: string }) {
    const handleCopy = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            // Fallback for non-secure contexts
            const el = document.createElement('textarea');
            el.value = text;
            document.body.appendChild(el);
            el.select();
            document.execCommand('copy');
            document.body.removeChild(el);
        }
    }, [text]);

    return (
        <Button
            size="custom"
            variant="ghost"
            onClick={handleCopy}
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[length:var(--zync-ai-font-caption)] font-medium text-app-muted hover:text-app-text hover:bg-app-surface/60 transition-colors"
            title="Copy to clipboard"
        >
            <Copy size={10} />
            Copy
        </Button>
    );
}

/** Renders plain text with inline code detection */
function FormattedText({ text }: { text: string }) {
    if (!text) {
        return null;
    }
    // Split on backtick-wrapped inline code
    const parts = text.split(/(`[^`]+`)/g);
    return (
        <span>
            {parts.map((part, i) =>
                part.startsWith('`') && part.endsWith('`') ? (
                    <code
                        key={i}
                        className="px-1 py-0.5 rounded bg-app-surface/80 font-mono text-app-accent text-[length:var(--zync-ai-font-small)]"
                    >
                        {part.slice(1, -1)}
                    </code>
                ) : (
                    <span key={i}>{part}</span>
                ),
            )}
        </span>
    );
}

export const AiChatMessage = memo(function AiChatMessage({
    entry,
    onRunCommand,
}: AiChatMessageProps) {
    const { query, result, error, contextSnapshot, timestamp } = entry;
    const aiProvider = useAppStore((s) => s.settings.ai?.provider) as ProviderValue | undefined;
    const time = new Date(timestamp).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });

    return (
        <div className="group flex flex-col gap-2 px-3 py-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
            {/* User Query */}
            <div className="flex items-start gap-2.5">
                <div className="shrink-0 mt-0.5 w-6 h-6 rounded-full bg-app-surface/80 border border-app-border/60 shadow-sm flex items-center justify-center">
                    <User
                        size={12}
                        className="text-app-muted"
                    />
                </div>
                <div className="flex-1 min-w-0 pt-0.5">
                    <p className="text-[length:var(--zync-ai-font-query)] font-medium text-app-text/90 leading-relaxed whitespace-pre-wrap break-words">
                        <FormattedText text={query} />
                    </p>
                    {/* Context Snapshot Badge */}
                    {contextSnapshot && (
                        <div className="mt-1.5 flex items-center gap-1 text-[length:var(--zync-ai-font-caption)] text-app-muted/70">
                            <Terminal size={9} />
                            <span>terminal context attached</span>
                        </div>
                    )}
                </div>
                <span className="shrink-0 text-[length:var(--zync-ai-font-caption)] text-app-muted/50 mt-0.5">
                    {time}
                </span>
            </div>

            {/* AI Response */}
            <div className="flex items-start gap-2.5 ml-1 mt-1">
                <div className="shrink-0 mt-0 w-6 h-6 rounded-full bg-gradient-to-br from-purple-500/20 to-app-accent/20 border border-purple-500/30 shadow-sm flex items-center justify-center relative">
                    <div className="absolute inset-0 bg-purple-500/10 blur-sm rounded-full" />
                    <AgentIcon
                        size={13}
                        className="text-purple-400 relative z-10"
                    />
                </div>
                <div className="flex-1 min-w-0 space-y-3 pt-0.5">
                    {error ? (
                        <AiSetupErrorCard
                            message={error}
                            provider={aiProvider}
                        />
                    ) : result ? (
                        <>
                            {/* Main Answer (for conversational / Q&A responses) */}
                            {result.answer && (
                                <div
                                    className={cn(
                                        'text-[length:var(--zync-ai-font-body)] text-app-text',
                                        RESPONSE_TEXT_CLASSES,
                                    )}
                                >
                                    <ConversationMessageText text={result.answer} />
                                </div>
                            )}

                            {/* Command Block */}
                            {result.command && (
                                <div className="rounded-xl bg-app-surface/30 border border-app-border/30 overflow-hidden shadow-sm">
                                    <div className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 bg-app-surface/60 backdrop-blur-sm border-b border-app-border/20">
                                        <div className="flex items-center gap-1.5 text-[length:var(--zync-ai-font-caption)] text-app-muted">
                                            <Terminal
                                                size={11}
                                                className="text-app-accent/80"
                                            />
                                            <span className="font-mono font-medium tracking-wide">
                                                COMMAND
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1">
                                            {/* Safety badge */}
                                            {result.safety &&
                                                (() => {
                                                    const cfg = SAFETY_CONFIG[result.safety];
                                                    if (!cfg) {
                                                        return null;
                                                    }
                                                    const Icon = cfg.icon;
                                                    return (
                                                        <span
                                                            className={cn(
                                                                'flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[length:var(--zync-ai-font-micro)] font-bold tracking-wider',
                                                                cfg.cls,
                                                            )}
                                                        >
                                                            <Icon size={8} />
                                                            {cfg.label}
                                                        </span>
                                                    );
                                                })()}
                                            <CopyButton text={result.command} />
                                        </div>
                                    </div>
                                    <div className="relative">
                                        <pre className="px-3.5 py-3 text-[length:var(--zync-ai-font-body)] font-mono text-app-text/90 leading-relaxed overflow-x-auto whitespace-pre-wrap break-all [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-app-border/30">
                                            {result.command}
                                        </pre>
                                    </div>
                                    {onRunCommand && (
                                        <div className="px-3 py-2 border-t border-app-border/20 bg-app-surface/40">
                                            <Button
                                                size="custom"
                                                variant="primary"
                                                onClick={() => onRunCommand(result.command)}
                                                className="group flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[length:var(--zync-ai-font-small)] font-bold tracking-wide bg-app-accent/10 text-app-accent border border-app-accent/20 hover:bg-app-accent hover:text-control-on-primary transition-all w-fit shadow-sm shadow-app-accent/5"
                                            >
                                                <Play
                                                    size={10}
                                                    className="group-hover:text-control-on-primary transition-colors"
                                                    fill="currentColor"
                                                />
                                                RUN IN TERMINAL
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Explanation */}
                            {result.explanation && (
                                <div
                                    className={cn(
                                        'text-[length:var(--zync-ai-font-small)] text-app-muted',
                                        RESPONSE_TEXT_CLASSES,
                                    )}
                                >
                                    <ConversationMessageText text={result.explanation} />
                                </div>
                            )}
                        </>
                    ) : null}
                </div>
            </div>

            {/* Subtle divider */}
            <div className="mt-1 border-b border-app-border/20 group-last:border-transparent" />
        </div>
    );
});
