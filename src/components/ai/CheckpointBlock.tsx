import { Button } from '../ui/Button.js';
/**
 * CheckpointBlock — rendered when the agent emits an `ask_user` tool call
 * or a safety-net approval prompt.
 */

import { CheckCircle2, HelpCircle, Play, ShieldCheck, Square, XCircle } from 'lucide-react';

import type { CheckpointMessage } from '../../ai/types/agent';
import { cn } from '../../lib/utils';

interface CheckpointBlockProps {
    message: CheckpointMessage;
    onContinue: () => void;
    onStop: () => void;
    /** Only provided when message.command is set — adds this command to the session whitelist. */
    onAlwaysAllow?: () => void;
}

/** Present an agent checkpoint and the available continuation choices. */
export function CheckpointBlock({
    message,
    onContinue,
    onStop,
    onAlwaysAllow,
}: CheckpointBlockProps) {
    const { question, response } = message;
    const answered = response !== null;

    return (
        <div
            className={cn(
                'rounded-xl border p-3 space-y-2.5',
                answered
                    ? 'border-app-border/20 bg-app-surface/10 opacity-60'
                    : 'border-yellow-500/20 bg-yellow-500/4',
            )}
        >
            {/* Question — renders backtick-wrapped segments as inline code */}
            <div className="flex items-start gap-2">
                <HelpCircle
                    size={12}
                    className={cn(
                        'shrink-0 mt-px',
                        answered ? 'text-app-muted/50' : 'text-app-warning',
                    )}
                />
                <div className="text-[length:var(--zync-ai-font-body)] text-app-text/80 leading-relaxed space-y-1.5">
                    {question
                        .split('\n')
                        .filter((line) => line.trim() !== '')
                        .map((line, i) => {
                            const parts = line.split(/(`[^`]+`)/g);
                            return (
                                <p key={i}>
                                    {parts.map((part, j) =>
                                        part.startsWith('`') && part.endsWith('`') ? (
                                            <code
                                                key={j}
                                                className="px-1.5 py-0.5 rounded bg-app-surface/60 border border-app-border/40 font-mono text-[length:var(--zync-ai-font-small)] text-app-accent break-all"
                                            >
                                                {part.slice(1, -1)}
                                            </code>
                                        ) : (
                                            part
                                        ),
                                    )}
                                </p>
                            );
                        })}
                </div>
            </div>

            {/* Buttons or answered badge */}
            {answered ? (
                <div className="flex items-center gap-1.5 text-[length:var(--zync-ai-font-caption)] font-medium pl-5 text-app-muted/50">
                    {response === 'continue' ? (
                        <>
                            <CheckCircle2
                                size={10}
                                className="text-app-success"
                            />
                            <span>Allowed</span>
                        </>
                    ) : (
                        <>
                            <XCircle
                                size={10}
                                className="text-app-danger"
                            />
                            <span>Stopped</span>
                        </>
                    )}
                </div>
            ) : (
                <div className="flex items-center gap-1.5 pl-5 flex-wrap">
                    <Button
                        size="custom"
                        variant="ghost"
                        type="button"
                        onClick={onContinue}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[length:var(--zync-ai-font-caption)] font-medium text-app-success bg-emerald-500/8 border border-emerald-500/20 hover:bg-emerald-500/15 transition-colors"
                    >
                        <Play
                            size={8}
                            fill="currentColor"
                        />
                        Allow
                    </Button>
                    {message.command && onAlwaysAllow && (
                        <Button
                            size="custom"
                            variant="ghost"
                            type="button"
                            onClick={onAlwaysAllow}
                            title="Allow this exact command for the rest of this session without asking again"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[length:var(--zync-ai-font-caption)] font-medium text-app-accent bg-app-accent/8 border border-app-accent/20 hover:bg-app-accent/15 transition-colors"
                        >
                            <ShieldCheck size={8} />
                            Always Allow
                        </Button>
                    )}
                    <Button
                        size="custom"
                        variant="ghost"
                        type="button"
                        onClick={onStop}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[length:var(--zync-ai-font-caption)] font-medium text-app-danger bg-red-500/8 border border-red-500/20 hover:bg-red-500/15 transition-colors"
                    >
                        <Square
                            size={8}
                            fill="currentColor"
                        />
                        Stop
                    </Button>
                </div>
            )}
        </div>
    );
}
