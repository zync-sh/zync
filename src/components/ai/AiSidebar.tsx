import { AnimatePresence, motion } from 'framer-motion';
import { FileCode, Send, Sparkles, Square, Terminal, Trash2, X } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import {
    clearBrainSessions,
    getSavedProviderKey,
    startAgentRun,
    stopAgentRun,
} from '../../ai/services/aiClient';
import { useAgentRunStore } from '../../ai/store/agentRunStore';
import { collectAiRequestContext } from '../../lib/aiContext';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { useVaultStore } from '../../vault/useVaultStore';
import { SidebarChrome, SidebarContent } from '../layout/sidebar/SidebarChrome';
import { IconButton } from '../ui/IconButton.js';
import { AgentIcon } from './AgentIcon';
import { AiChatMessage } from './AiChatMessage';
import { AiProviderModelPicker } from './AiProviderModelPicker';
import {
    formatMissingApiKeyMessage,
    NO_MODEL_SELECTED_MESSAGE,
    OLLAMA_NO_MODEL_MESSAGE,
    OLLAMA_NOT_RUNNING_MESSAGE,
    providerRequiresApiKey,
} from './aiSetupErrors';
import { ConversationThread } from './ConversationThread';
import { DEFAULT_MODEL, type ProviderValue } from './providerCatalog';
import { submitAgentGoal, submitAskQuery } from './sidebarSubmit';
import { useAiProviderModels } from './useAiProviderModels';
import { AI_SIDEBAR_WIDTH_LIMITS, useAiSidebarWidth } from './useAiSidebarWidth';

// ──────────────────────────────────────────────────────────────────────────
// Types & Constants
// ──────────────────────────────────────────────────────────────────────────

interface MessageListProps {
    connectionId: string | null;
    isLoading: boolean;
    streamingText: string;
    onRunCommand: (command: string) => void;
}

const MessageList = memo(function MessageList({
    connectionId,
    isLoading,
    streamingText,
    onRunCommand,
}: MessageListProps) {
    const history = useAppStore(
        useShallow((s) => (connectionId ? (s.aiDisplayHistory?.[connectionId] ?? []) : [])),
    );
    const endRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [history, streamingText]);

    return (
        <div className="flex-1 overflow-y-auto min-h-0 py-2">
            {history.length === 0 && !isLoading && (
                <div className="flex flex-col items-center justify-center h-full gap-3 pb-8 px-4">
                    <div className="w-10 h-10 rounded-full bg-app-accent/10 flex items-center justify-center">
                        <Sparkles
                            size={18}
                            className="text-app-accent"
                        />
                    </div>
                    <div className="text-center space-y-1">
                        <p className="text-[length:var(--zync-ai-font-body)] font-medium text-app-text">
                            AI Assistant
                        </p>
                        <p className="text-[length:var(--zync-ai-font-small)] text-app-muted leading-relaxed max-w-[200px]">
                            Ask about your connections, get help with SSH commands, or debug issues.
                        </p>
                    </div>
                </div>
            )}

            {history.map((entry, i) => (
                <AiChatMessage
                    key={entry.id ?? i}
                    entry={entry}
                    onRunCommand={onRunCommand}
                />
            ))}

            {/* Streaming indicator */}
            {isLoading && (
                <div className="px-3 py-2 animate-in fade-in duration-200">
                    <div className="flex items-start gap-2 ml-1">
                        <div className="shrink-0 mt-1 w-5 h-5 rounded-full bg-purple-500/15 flex items-center justify-center">
                            <AgentIcon
                                size={11}
                                className="text-purple-400"
                            />
                        </div>
                        <div className="flex-1 min-w-0">
                            {streamingText ? (
                                <p className="text-[length:var(--zync-ai-font-body)] text-app-text leading-relaxed whitespace-pre-wrap break-words">
                                    {streamingText}
                                    <span className="inline-block w-0.5 h-3.5 ml-0.5 bg-app-accent animate-pulse rounded-sm" />
                                </p>
                            ) : (
                                <div className="flex items-center gap-1.5 py-1">
                                    <div className="w-1.5 h-1.5 rounded-full bg-app-accent/60 animate-bounce [animation-delay:0ms]" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-app-accent/60 animate-bounce [animation-delay:150ms]" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-app-accent/60 animate-bounce [animation-delay:300ms]" />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <div
                ref={endRef}
                className="h-2"
            />
        </div>
    );
});

// ──────────────────────────────────────────────────────────────────────────
// AiSidebar
// ──────────────────────────────────────────────────────────────────────────

interface AiSidebarProps {
    connectionId: string | null;
    activeTermId?: string | null;
    onRunCommand?: (connectionId: string, command: string) => void;
}

/** Coordinate conversation modes, attached context and input for the active terminal. */
export function AiSidebar({
    connectionId,
    activeTermId: activeTermIdProp,
    onRunCommand,
}: AiSidebarProps) {
    const requestVaultUnlock = useVaultStore((state) => state.requestUnlock);
    const activeTermIdFromStore = useAppStore((state) =>
        connectionId ? (state.activeTerminalIds[connectionId] ?? null) : null,
    );
    const activeTermId = activeTermIdProp !== undefined ? activeTermIdProp : activeTermIdFromStore;

    // ── Store: UI & Ask ──────────────────────────────────────────────────
    const isOpen = useAppStore((s) => s.isAiSidebarOpen);
    const closeAiSidebar = useAppStore((s) => s.closeAiSidebar);
    const isLoading = useAppStore((s) => s.aiLoading);
    const streamingText = useAppStore((s) => s.aiStreamingText);
    const submitAiQuery = useAppStore((s) => s.submitAiQuery);
    const clearDisplayHistory = useAppStore((s) => s.clearDisplayHistory);
    const addToDisplayHistory = useAppStore((s) => s.addToDisplayHistory);
    const pushAiHistory = useAppStore((s) => s.pushAiHistory);
    const aiSettings = useAppStore((s) => s.settings.ai);
    const updateAiSettings = useAppStore((s) => s.updateAiSettings);
    const checkOllama = useAppStore((s) => s.checkOllama);
    const getOllamaModels = useAppStore((s) => s.getOllamaModels);
    const fetchProviderModels = useAppStore((s) => s.getProviderModels);
    const attachedContext = useAppStore((s) => s.aiAttachedContext);
    const setAttachedContext = useAppStore((s) => s.setAiAttachedContext);
    const showToast = useAppStore((s) => s.showToast);

    // ── Store: Agent V2 ──────────────────────────────────────────────────
    const aiMode = useAppStore((s) => s.aiMode);
    const setAiMode = useAppStore((s) => s.setAiMode);
    // Connection name for brain folder naming (e.g. "production-server")
    const connectionName = useAppStore((s) =>
        connectionId ? (s.connections.find((c) => c.id === connectionId)?.name ?? null) : null,
    );

    const agentScope = connectionId ?? 'global';
    // Use getState for mutations only — never subscribe to the whole store (causes infinite re-render).
    const agentAct = useAgentRunStore.getState;
    const activeRunId = useAgentRunStore((s) => s.activeRunIds[agentScope] ?? null);

    // ── Local state ──────────────────────────────────────────────────────
    const [query, setQuery] = useState('');
    const inputRef = useRef<HTMLTextAreaElement>(null);

    const isAgentMode = aiMode === 'agent';
    const agentRunning = activeRunId !== null;

    // ── Resize ───────────────────────────────────────────────────────────
    const { width, saveWidth } = useAiSidebarWidth();
    // Provider / Model
    const activeProviderValue = (aiSettings?.provider ?? 'ollama') as ProviderValue;
    const {
        activeProvider,
        currentModels,
        activeModel,
        modelShort,
        providerNeedsSetup,
        ollamaAvailable,
    } = useAiProviderModels({
        isOpen,
        provider: activeProviderValue,
        configuredModel: aiSettings?.model,
        checkOllama,
        getOllamaModels,
        fetchProviderModels,
    });

    /**
     * Auto-heal Ollama model selection:
     * - if provider is Ollama,
     * - Ollama is reachable,
     * - model list exists,
     * - current configured model is empty or no longer present,
     * then select the first available model so the user isn't stuck in a
     * permanent "No model selected" state.
     */
    useEffect(() => {
        if (!isOpen || activeProviderValue !== 'ollama' || !ollamaAvailable) {
            return;
        }
        if (currentModels.length === 0) {
            return;
        }

        const configuredModel = (aiSettings?.model ?? '').trim();
        const isConfiguredModelValid =
            configuredModel.length > 0 &&
            currentModels.some((model) => model.value === configuredModel);

        if (isConfiguredModelValid) {
            return;
        }

        const fallbackModel = currentModels[0]?.value;
        if (!fallbackModel) {
            return;
        }
        void updateAiSettings({ model: fallbackModel }).catch((error: unknown) => {
            console.error('Failed to auto-select fallback model', error);
            showToast(
                'warning',
                'Could not auto-select the fallback model. Please choose one manually.',
            );
        });
    }, [
        isOpen,
        activeProviderValue,
        ollamaAvailable,
        currentModels,
        aiSettings?.model,
        updateAiSettings,
        showToast,
    ]);

    useEffect(() => {
        const h = (e: Event) => {
            setQuery((e as CustomEvent<string>).detail);
            inputRef.current?.focus();
        };
        window.addEventListener('ai-sidebar:suggestion', h);
        return () => window.removeEventListener('ai-sidebar:suggestion', h);
    }, []);

    // ── Handlers ─────────────────────────────────────────────────────────
    const handleInput = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setQuery(e.target.value);
        const ta = e.target;
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
    }, []);

    const handleRunCommand = useCallback(
        (cmd: string) => {
            if (connectionId && onRunCommand) {
                onRunCommand(connectionId, cmd);
            }
        },
        [connectionId, onRunCommand],
    );

    const handleClearHistory = useCallback(() => {
        if (connectionId) {
            clearDisplayHistory(connectionId);
        }
    }, [connectionId, clearDisplayHistory]);

    // Ask mode
    const handleSubmitAsk = useCallback(
        async (trimmed: string) => {
            await submitAskQuery({
                trimmed,
                connectionId,
                /** Clear the query and restore the composer height. */
                resetInput: () => {
                    setQuery('');
                    if (inputRef.current) {
                        inputRef.current.style.height = 'auto';
                    }
                },
                /** Collect the active connection and terminal context when a request starts. */
                collectContext: () =>
                    collectAiRequestContext(
                        connectionId ?? undefined,
                        activeTermId ?? null,
                        attachedContext,
                        { includeRecentOutput: true },
                    ),
                submitAiQuery,
            });
        },
        [connectionId, activeTermId, attachedContext, submitAiQuery],
    );

    // ── Agent V2 handlers ────────────────────────────────────────────────

    /** Collect terminal context snapshot (redaction always on) */
    const getCtx = useCallback(async (): Promise<Record<string, unknown>> => {
        return collectAiRequestContext(
            connectionId ?? undefined,
            activeTermId ?? null,
            attachedContext,
            { includeRecentOutput: true },
        );
    }, [connectionId, activeTermId, attachedContext]);

    const handleSubmitAgent = useCallback(
        async (goal: string) => {
            await submitAgentGoal({
                goal,
                agentRunning,
                agentScope,
                connectionId,
                connectionLabel: connectionName,
                /** Clear the query and restore the composer height. */
                resetInput: () => {
                    setQuery('');
                    if (inputRef.current) {
                        inputRef.current.style.height = 'auto';
                    }
                },
                collectContext: getCtx,
                agentActions: agentAct(),
                startAgentRun,
            });
        },
        [agentRunning, agentScope, connectionId, connectionName, getCtx],
    );

    const handleStopAgent = useCallback(async () => {
        if (!activeRunId) {
            return;
        }
        try {
            await stopAgentRun(activeRunId);
        } catch (error) {
            console.error('[AiSidebar] Failed to stop agent run', { activeRunId, error });
            showToast('error', `Failed to stop agent run ${activeRunId}. Please try again.`);
        }
    }, [activeRunId, showToast]);

    /** Post a setup/auth error into the visible chat thread (Ask or Agent). */
    const postSetupErrorInChat = useCallback(
        (userQuery: string, setupMessage: string) => {
            if (isAgentMode) {
                // Show the user turn + error in the agent thread without starting a network run.
                const localRunId = crypto.randomUUID();
                agentAct().startRun(agentScope, localRunId, userQuery);
                agentAct().addError(agentScope, setupMessage);
                agentAct().endRun(agentScope);
                return;
            }

            if (connectionId) {
                addToDisplayHistory(connectionId, {
                    id: crypto.randomUUID(),
                    query: userQuery,
                    result: null,
                    error: setupMessage,
                    contextSnapshot: attachedContext?.content ?? null,
                    timestamp: Date.now(),
                });
                return;
            }

            // No host selected — still surface the message.
            showToast('warning', setupMessage);
        },
        [isAgentMode, agentScope, connectionId, attachedContext, addToDisplayHistory, showToast],
    );

    const handleSubmit = useCallback(async () => {
        const trimmed = query.trim();
        if (!trimmed || isLoading || agentRunning) {
            return;
        }
        pushAiHistory(trimmed);

        if (providerNeedsSetup) {
            const setupMessage =
                activeProviderValue === 'ollama'
                    ? !ollamaAvailable
                        ? OLLAMA_NOT_RUNNING_MESSAGE
                        : OLLAMA_NO_MODEL_MESSAGE
                    : NO_MODEL_SELECTED_MESSAGE;

            postSetupErrorInChat(trimmed, setupMessage);
            setQuery('');
            if (inputRef.current) {
                inputRef.current.style.height = 'auto';
            }
            return;
        }

        // BYOK providers: fail fast in-chat with a Settings CTA instead of a raw network error.
        if (providerRequiresApiKey(activeProviderValue)) {
            try {
                if (!(await requestVaultUnlock())) {
                    return;
                }
                const key = await getSavedProviderKey(activeProviderValue);
                if (!key?.trim()) {
                    postSetupErrorInChat(trimmed, formatMissingApiKeyMessage(activeProviderValue));
                    setQuery('');
                    if (inputRef.current) {
                        inputRef.current.style.height = 'auto';
                    }
                    return;
                }
            } catch (error) {
                console.error('[AiSidebar] Failed to check provider API key', error);
                // Fall through to normal submit; backend will still return a clear key error.
            }
        }

        // Agent mode always uses the agent path — do not silently flip to Ask
        // for greetings (that made it look like the wrong mode was responding).
        if (isAgentMode) {
            await handleSubmitAgent(trimmed);
        } else {
            await handleSubmitAsk(trimmed);
        }
    }, [
        query,
        isLoading,
        agentRunning,
        isAgentMode,
        pushAiHistory,
        providerNeedsSetup,
        activeProviderValue,
        ollamaAvailable,
        postSetupErrorInChat,
        handleSubmitAgent,
        handleSubmitAsk,
        requestVaultUnlock,
    ]);

    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
            }
        },
        [handleSubmit],
    );

    const handleClearAgentThread = useCallback(async () => {
        const sessionPaths = agentAct().getSessionPaths(agentScope);
        agentAct().clearConversation(agentScope);

        if (sessionPaths.length > 0) {
            try {
                await clearBrainSessions(sessionPaths);
            } catch (err) {
                console.error('[AiSidebar] Failed to clear brain sessions:', err);
            }
        }
    }, [agentScope]);

    // ── Render ───────────────────────────────────────────────────────────
    return (
        <SidebarChrome
            position="right"
            collapsed={!isOpen}
            savedWidth={width}
            onResize={saveWidth}
            widthLimits={AI_SIDEBAR_WIDTH_LIMITS}
            resizeLabel="Resize AI panel"
            landmarkLabel="AI Assistant"
            order={2}
            className="bg-app-bg"
        >
            {/* Inner panel */}
            {isOpen && (
                <SidebarContent className="flex flex-col shrink-0 bg-app-bg h-full">
                    {/* ── Header (clean & minimalist) ── */}
                    <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 bg-app-bg z-10 w-full relative">
                        <div className="flex items-center gap-2 min-w-0">
                            <Sparkles
                                size={14}
                                className="text-app-accent shrink-0"
                            />
                            <span className="text-[length:var(--zync-ai-font-small)] font-bold uppercase tracking-[0.2em] text-app-text/40 truncate">
                                Assistant
                            </span>
                        </div>
                        <div className="flex items-center gap-0.5">
                            <IconButton
                                size="custom"
                                variant="ghost"
                                onClick={isAgentMode ? handleClearAgentThread : handleClearHistory}
                                className="p-1 rounded hover:bg-app-surface/60 text-app-muted hover:text-app-danger transition-colors"
                                title="Clear"
                                label="Clear"
                                icon={
                                    <>
                                        <Trash2 size={13} />
                                    </>
                                }
                            />
                            <IconButton
                                size="custom"
                                variant="ghost"
                                onClick={closeAiSidebar}
                                className="p-1 rounded hover:bg-app-surface/60 text-app-muted hover:text-app-text transition-colors"
                                title="Close"
                                label="Close"
                                icon={
                                    <>
                                        <X size={13} />
                                    </>
                                }
                            />
                        </div>
                    </div>

                    {/* ── Content area — chat OR agent feed ── */}
                    <AnimatePresence
                        mode="wait"
                        initial={false}
                    >
                        {!isAgentMode ? (
                            <motion.div
                                key="ask-content"
                                className="flex-1 min-h-0 flex flex-col"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.15 }}
                            >
                                <MessageList
                                    connectionId={connectionId}
                                    isLoading={isLoading}
                                    streamingText={streamingText}
                                    onRunCommand={handleRunCommand}
                                />
                            </motion.div>
                        ) : (
                            <motion.div
                                key="agent-content"
                                className="flex-1 min-h-0 flex flex-col"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 8 }}
                                transition={{ duration: 0.18, ease: 'easeOut' }}
                            >
                                <ConversationThread
                                    scope={agentScope}
                                    activeRunId={activeRunId}
                                    isLocal={connectionId === null}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* ── Input area (Restored & Refined) ── */}
                    <div className="shrink-0 border-t border-app-border/40 bg-app-panel/30 p-2.5 space-y-2">
                        {/* Attached context pill */}
                        {attachedContext && (
                            <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-app-accent/8 border border-app-accent/20 text-[length:var(--zync-ai-font-caption)] text-app-accent">
                                {attachedContext.type === 'terminal' ? (
                                    <Terminal size={9} />
                                ) : (
                                    <FileCode size={9} />
                                )}
                                <span className="truncate flex-1">{attachedContext.label}</span>
                                <IconButton
                                    size="custom"
                                    variant="ghost"
                                    onClick={() => setAttachedContext(null)}
                                    className="shrink-0 hover:text-app-danger transition-colors"
                                    label="Remove attached context"
                                    icon={
                                        <>
                                            <X size={9} />
                                        </>
                                    }
                                />
                            </div>
                        )}

                        {/* Textarea + send (Restored Bounding Box for Chat Consistency) */}
                        <div className="relative flex items-end gap-1.5 p-1 bg-app-surface/30 border border-app-border/40 rounded-xl focus-within:border-app-accent/40 focus-within:bg-app-surface/50 focus-within:ring-2 focus-within:ring-app-accent/10 transition-all shadow-sm">
                            <textarea
                                ref={inputRef}
                                value={query}
                                onChange={handleInput}
                                onKeyDown={handleKeyDown}
                                placeholder={
                                    isAgentMode ? 'Describe a task for the agent…' : 'Ask anything…'
                                }
                                disabled={isLoading || agentRunning}
                                rows={1}
                                className={cn(
                                    'flex-1 resize-none bg-transparent border-none px-2.5 py-1.5 text-[length:var(--zync-ai-font-body)] text-app-text placeholder:text-app-muted/50 outline-none focus:ring-0 leading-[1.6]',
                                    'min-h-[32px] max-h-[120px] overflow-y-auto',
                                    (isLoading || agentRunning) && 'opacity-60 cursor-not-allowed',
                                )}
                            />
                            {agentRunning ? (
                                <IconButton
                                    size="custom"
                                    variant="ghost"
                                    onClick={handleStopAgent}
                                    className="shrink-0 flex items-center justify-center w-8 h-8 rounded-lg bg-app-danger/10 text-app-danger hover:bg-app-danger/20 active:scale-95 transition-all outline-none"
                                    title="Stop Agent"
                                    label="Stop Agent"
                                    icon={
                                        <>
                                            <Square
                                                size={12}
                                                fill="currentColor"
                                            />
                                        </>
                                    }
                                />
                            ) : (
                                <IconButton
                                    size="custom"
                                    variant={isLoading || !query.trim() ? 'ghost' : 'primary'}
                                    onClick={handleSubmit}
                                    disabled={isLoading || !query.trim()}
                                    className={cn(
                                        'shrink-0 flex items-center justify-center w-8 h-8 rounded-lg transition-all outline-none',
                                        isLoading
                                            ? 'bg-app-surface/60 text-app-accent animate-pulse cursor-not-allowed'
                                            : query.trim()
                                              ? 'bg-app-accent text-control-on-primary shadow shadow-app-accent/20 enabled:hover:bg-control-primary-hover active:scale-95'
                                              : 'bg-app-surface/60 text-app-muted/50 cursor-not-allowed',
                                    )}
                                    label="Send message"
                                    icon={
                                        <>
                                            {isLoading ? (
                                                <Square
                                                    size={12}
                                                    fill="currentColor"
                                                />
                                            ) : (
                                                <Send
                                                    size={13}
                                                    className="-ml-0.5"
                                                />
                                            )}
                                        </>
                                    }
                                />
                            )}
                        </div>

                        {/* Bottom bar: Agent toggle pill + provider/model pickers */}
                        <div className="flex flex-wrap items-center gap-2 px-0.5">
                            {/* Shared grid tracks size the highlight from the selected mode button. */}
                            <div
                                role="group"
                                aria-label="AI mode"
                                className="relative grid grid-cols-[auto_auto] items-stretch bg-app-surface/60 rounded-full p-0.5 border border-app-border/40"
                            >
                                <motion.div
                                    aria-hidden="true"
                                    layout
                                    className={cn(
                                        'row-start-1 bg-app-bg border border-app-border/40 shadow-sm rounded-full pointer-events-none',
                                        isAgentMode ? 'col-start-2' : 'col-start-1',
                                    )}
                                    initial={false}
                                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                                />
                                <button
                                    type="button"
                                    aria-pressed={!isAgentMode}
                                    onClick={() => setAiMode('ask')}
                                    className={cn(
                                        'relative row-start-1 col-start-1 z-10 px-3 py-0.5 text-[length:var(--zync-ai-font-caption)] font-bold transition-colors',
                                        !isAgentMode
                                            ? 'text-app-text'
                                            : 'text-app-muted/50 hover:text-app-muted',
                                    )}
                                >
                                    ASK
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={isAgentMode}
                                    onClick={() => setAiMode('agent')}
                                    className={cn(
                                        'relative row-start-1 col-start-2 z-10 px-3 py-0.5 text-[length:var(--zync-ai-font-caption)] font-bold transition-colors',
                                        isAgentMode
                                            ? 'text-app-accent'
                                            : 'text-app-muted/50 hover:text-app-muted',
                                    )}
                                >
                                    AGENT
                                </button>
                            </div>

                            {/* Provider / Model */}
                            <div className="ml-auto min-w-0 max-w-full">
                                <AiProviderModelPicker
                                    activeProvider={activeProvider}
                                    activeProviderValue={activeProviderValue}
                                    activeModel={activeModel}
                                    modelShort={modelShort}
                                    currentModels={currentModels}
                                    onSelectProvider={(provider) => {
                                        updateAiSettings({
                                            provider,
                                            model: DEFAULT_MODEL[provider] ?? '',
                                        });
                                    }}
                                    onSelectModel={(model) => {
                                        updateAiSettings({ model });
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                </SidebarContent>
            )}
        </SidebarChrome>
    );
}
