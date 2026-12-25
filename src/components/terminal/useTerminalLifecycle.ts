import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { type ITheme, Terminal as XTerm } from '@xterm/xterm';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
    activateDomRenderer,
    applyTerminalRendererAndLigatures,
    attachTerminalLifecycleListeners,
    buildEffectiveRendererSettings,
    buildXtermOptions,
    clearTerminalPendingInput,
    createResizeScheduler,
    getTerminalRendererState,
    isPaneSizeTransient,
    isTerminalDomMeasurable,
    isTerminalIdleSuspended,
    needsTerminalRendererSetup,
    resolveLazyPtyAction,
    restoreTerminalDisplay,
    safeFitTerminal,
    shouldUseWindowsLocalPtyOptions,
    spawnTerminalFromStoreContext,
    suspendTerminalPty,
    syncTerminalResize,
    TERMINAL_CONNECTION_WAKEUP_EVENT,
    terminalCache,
    tryWakeTerminalOnReconnect,
    writeIdleHostSuspendNotice,
} from '../../lib/terminal';
import { flushPendingInput } from '../../lib/terminal/inputPipeline';
import { getTerminalDocument } from '../../lib/terminal/terminalDocument';
import {
    loadTerminalImageAddon,
    rebuildTerminalImageLayer,
} from '../../lib/terminal/terminalImage';
import { canTrackTerminalShell } from '../../lib/terminal/terminalShellContext';
import { useAppStore } from '../../store/useAppStore';
import type { TerminalSettingsSlice } from './useTerminalTheme';

/** Run heavy renderer work after the next paint so tab/UI clicks feel instant. */
function deferAfterPaint(task: () => void): () => void {
    let cancelled = false;
    let frame = requestAnimationFrame(() => {
        if (cancelled) {
            return;
        }
        frame = requestAnimationFrame(() => {
            if (!cancelled) {
                task();
            }
        });
    });
    return () => {
        cancelled = true;
        cancelAnimationFrame(frame);
    };
}

export interface TerminalMountContext {
    term: XTerm;
    sessionId: string;
    isNewTerminal: boolean;
}

export interface UseTerminalLifecycleOptions {
    containerRef: RefObject<HTMLDivElement | null>;
    termRef: RefObject<XTerm | null>;
    fitAddonRef: RefObject<FitAddon | null>;
    searchAddonRef: RefObject<SearchAddon | null>;
    activeConnectionId: string | null | undefined;
    sessionId: string;
    terminalKey: string;
    spawnConnectionId: string;
    isConnected: boolean;
    isVisible?: boolean;
    isWorkspaceActive?: boolean;
    isTerminalView?: boolean;
    isActiveTab?: boolean;
    /** Keyboard owner among split panes. Defaults to isActiveTab. */
    isFocused?: boolean;
    remoteReady: boolean;
    terminalSettings: TerminalSettingsSlice & {
        padding?: number;
        gpuAcceleration: boolean;
        fontLigatures: boolean;
    };
    resolveInitialTheme: () => ITheme;
    onCreateTerminal?: (term: XTerm) => void;
    onBindMount?: (ctx: TerminalMountContext) => () => void;
}

/** Bind a cached xterm instance to its pane and coordinate rendering, input and PTY lifetime. */
export function useTerminalLifecycle({
    containerRef,
    termRef,
    fitAddonRef,
    searchAddonRef,
    activeConnectionId,
    sessionId,
    terminalKey,
    spawnConnectionId,
    isConnected,
    isVisible = true,
    isWorkspaceActive = true,
    isTerminalView = true,
    isActiveTab = true,
    isFocused,
    remoteReady,
    terminalSettings,
    resolveInitialTheme,
    onCreateTerminal,
    onBindMount,
}: UseTerminalLifecycleOptions) {
    const onCreateTerminalRef = useRef(onCreateTerminal);
    const onBindMountRef = useRef(onBindMount);
    const resolveInitialThemeRef = useRef(resolveInitialTheme);
    const terminalSettingsRef = useRef(terminalSettings);

    useEffect(() => {
        onCreateTerminalRef.current = onCreateTerminal;
    }, [onCreateTerminal]);

    useEffect(() => {
        onBindMountRef.current = onBindMount;
    }, [onBindMount]);

    useEffect(() => {
        resolveInitialThemeRef.current = resolveInitialTheme;
    }, [resolveInitialTheme]);

    const syncTerminalTheme = useCallback((term: XTerm) => {
        term.options.theme = resolveInitialThemeRef.current();
        try {
            const lastRow = Math.max(0, term.rows - 1);
            term.refresh(0, lastRow);
        } catch {
            // Ignore refresh failures during renderer transitions.
        }
    }, []);

    useEffect(() => {
        terminalSettingsRef.current = terminalSettings;
    }, [terminalSettings]);

    const resizeSchedulerRef = useRef<ReturnType<typeof createResizeScheduler> | null>(null);
    const isLayoutTransitioning = useRef(false);
    const layoutTransitionSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [layoutTransitioning, setLayoutTransitioning] = useState(false);
    const isVisibleRef = useRef(isVisible);
    const isWorkspaceActiveRef = useRef(isWorkspaceActive);
    const isTerminalViewRef = useRef(isTerminalView);
    const isActiveTabRef = useRef(isActiveTab);
    const isKeyboardOwnerRef = useRef(isFocused ?? isActiveTab);
    const isConnectedRef = useRef(isConnected);
    const sessionIdRef = useRef(sessionId);
    const lastAppliedRendererSettingsBySessionRef = useRef(new Map<string, string>());

    useEffect(() => {
        isVisibleRef.current = isVisible;
    }, [isVisible]);

    useEffect(() => {
        isWorkspaceActiveRef.current = isWorkspaceActive;
    }, [isWorkspaceActive]);

    useEffect(() => {
        isTerminalViewRef.current = isTerminalView;
    }, [isTerminalView]);

    useEffect(() => {
        isActiveTabRef.current = isActiveTab;
    }, [isActiveTab]);

    useEffect(() => {
        isKeyboardOwnerRef.current = isFocused ?? isActiveTab;
    }, [isFocused, isActiveTab]);

    useEffect(() => {
        isConnectedRef.current = isConnected;
    }, [isConnected]);

    useEffect(() => {
        sessionIdRef.current = sessionId;
    }, [sessionId]);

    const clearLayoutWidthPin = useCallback(() => {
        if (!containerRef.current) {
            return;
        }
        containerRef.current.style.width = '';
        containerRef.current.style.flexShrink = '';
        containerRef.current.style.height = '';
        containerRef.current.style.maxHeight = '';
    }, [containerRef]);

    const refreshTerminalScreen = useCallback((term: XTerm) => {
        try {
            const bufferLength = term.buffer?.active?.length ?? 0;
            const lastRow = Math.max(0, Math.max(term.rows - 1, bufferLength - 1));
            term.refresh(0, lastRow);
        } catch {
            // Ignore refresh failures; geometry is still updated by fit().
        }
    }, []);

    const refitTerminal = useCallback(
        (options?: { forceSync?: boolean; syncBackend?: boolean }) => {
            if (!isVisibleRef.current || !isConnectedRef.current) {
                return;
            }

            const fit = fitAddonRef.current;
            const term = termRef.current;
            const container = containerRef.current;
            if (!fit || !term || !container) {
                return;
            }

            clearLayoutWidthPin();

            const nextWidth = container.clientWidth;
            const nextHeight = container.clientHeight;
            if (nextWidth <= 0 || nextHeight <= 0) {
                return;
            }

            if (!safeFitTerminal(fit, term)) {
                return;
            }

            try {
                refreshTerminalScreen(term);
                if (!isPaneSizeTransient()) {
                    rebuildTerminalImageLayer(
                        term,
                        terminalCache.get(sessionIdRef.current)?.imageAddon,
                    );
                }
                const shouldSyncBackend = options?.syncBackend ?? true;
                if (shouldSyncBackend) {
                    if (options?.forceSync) {
                        const cached = terminalCache.get(sessionIdRef.current);
                        if (cached) {
                            cached.lastResize = null;
                        }
                    }
                    syncTerminalResize(sessionIdRef.current, term);
                }
            } catch (e) {
                console.warn('Terminal refit failed', e);
            }
        },
        [clearLayoutWidthPin, refreshTerminalScreen, containerRef, fitAddonRef, termRef],
    );

    useEffect(() => {
        resizeSchedulerRef.current = createResizeScheduler(refitTerminal);
        return () => {
            resizeSchedulerRef.current?.cancel();
            resizeSchedulerRef.current = null;
        };
    }, [refitTerminal]);

    const finishLayoutTransition = useCallback(() => {
        if (layoutTransitionSafetyTimerRef.current) {
            clearTimeout(layoutTransitionSafetyTimerRef.current);
            layoutTransitionSafetyTimerRef.current = null;
        }

        isLayoutTransitioning.current = false;
        setLayoutTransitioning(false);
        clearLayoutWidthPin();

        resizeSchedulerRef.current?.schedule({ forceSync: true, immediate: true });
    }, [clearLayoutWidthPin]);

    const terminalGpuAllowed = Boolean(isVisible && isWorkspaceActive && isTerminalView);
    const terminalRendererSettingsKey = useMemo(
        () =>
            [
                terminalSettings.gpuAcceleration,
                terminalSettings.fontLigatures,
                terminalSettings.fontFamily,
                terminalSettings.fontSize,
                terminalSettings.fontWeight,
                terminalSettings.fontWeightBold,
                terminalSettings.lineHeight,
                terminalSettings.cursorStyle,
            ].join('|'),
        [
            terminalSettings.gpuAcceleration,
            terminalSettings.fontLigatures,
            terminalSettings.fontFamily,
            terminalSettings.fontSize,
            terminalSettings.fontWeight,
            terminalSettings.fontWeightBold,
            terminalSettings.lineHeight,
            terminalSettings.cursorStyle,
        ],
    );

    useEffect(() => {
        const term = termRef.current ?? terminalCache.get(sessionId)?.term ?? null;
        if (!isConnected || !term) {
            return;
        }

        const owner = terminalCache.get(sessionId);
        if (!owner || owner.term !== term) {
            return;
        }
        let cancelled = false;
        let cancelDeferred = () => {};

        /** Prevent late renderer callbacks from acting on a replaced or disconnected shell. */
        const ownsTerminal = () =>
            !cancelled &&
            terminalCache.get(sessionId) === owner &&
            owner.term === term &&
            termRef.current === term &&
            isConnectedRef.current;

        /** Limit GPU setup to the visible terminal in the active workspace. */
        const isForeground = () =>
            ownsTerminal() &&
            isVisibleRef.current &&
            isWorkspaceActiveRef.current &&
            isTerminalViewRef.current;

        /** Cancel queued frames and invalidate setup already in progress. */
        const cleanup = () => {
            cancelled = true;
            cancelDeferred();
        };
        const rendererState = getTerminalRendererState(sessionId);

        // Inactive shell tabs: release WebGL so we do not exhaust browser context limits.
        // Keep GPU when Files/Dashboard is open (isTerminalView=false) — scrollback fix.
        if (isTerminalView && !isVisible) {
            if (rendererState.webglAddon) {
                cancelDeferred = deferAfterPaint(() => {
                    if (!ownsTerminal() || !isTerminalViewRef.current || isVisibleRef.current) {
                        return;
                    }
                    void activateDomRenderer(term, rendererState);
                });
            }
            return cleanup;
        }

        if (!isVisible || !terminalGpuAllowed) {
            return cleanup;
        }

        const effectiveSettings = buildEffectiveRendererSettings(
            terminalSettings,
            terminalGpuAllowed,
        );
        const gpuDesired = Boolean(effectiveSettings.gpuAcceleration);
        const lastAppliedKey = lastAppliedRendererSettingsBySessionRef.current.get(sessionId);
        const settingsChanged = lastAppliedKey !== terminalRendererSettingsKey;
        const needsSetup = needsTerminalRendererSetup(rendererState, gpuDesired);

        if (!needsSetup && !settingsChanged) {
            if (rendererState.webglContextLossBlocked && rendererState.kind !== 'dom') {
                void activateDomRenderer(term, rendererState).then(() => {
                    if (!isForeground()) {
                        return;
                    }
                    restoreTerminalDisplay(term, fitAddonRef.current);
                });
            } else {
                restoreTerminalDisplay(term, fitAddonRef.current);
            }
            return cleanup;
        }

        cancelDeferred = deferAfterPaint(() => {
            if (!isForeground()) {
                return;
            }
            void applyTerminalRendererAndLigatures(
                sessionId,
                term,
                effectiveSettings,
                fitAddonRef.current,
                syncTerminalResize,
            ).then(() => {
                if (!isForeground()) {
                    return;
                }
                lastAppliedRendererSettingsBySessionRef.current.set(
                    sessionId,
                    terminalRendererSettingsKey,
                );
                safeFitTerminal(fitAddonRef.current, term);
                syncTerminalTheme(term);
            });

            safeFitTerminal(fitAddonRef.current, term);
        });
        return cleanup;
    }, [
        sessionId,
        terminalRendererSettingsKey,
        terminalGpuAllowed,
        isConnected,
        isVisible,
        isTerminalView,
        termRef,
        fitAddonRef,
        terminalSettings,
        syncTerminalTheme,
    ]);

    const prevIsVisibleRef = useRef(isVisible);
    const prevIsTerminalViewRef = useRef(isTerminalView);

    useEffect(() => {
        if (!isVisible || !isConnected || !isTerminalView) {
            prevIsVisibleRef.current = isVisible;
            prevIsTerminalViewRef.current = isTerminalView;
            return;
        }

        const shellTabSwitch =
            prevIsTerminalViewRef.current && prevIsVisibleRef.current !== isVisible;
        const returningFromFeatureView = !prevIsTerminalViewRef.current && isTerminalView;
        prevIsVisibleRef.current = isVisible;
        prevIsTerminalViewRef.current = isTerminalView;

        if (shellTabSwitch && !returningFromFeatureView) {
            let cancelled = false;
            const frame = requestAnimationFrame(() => {
                if (cancelled) {
                    return;
                }
                try {
                    resizeSchedulerRef.current?.schedule({ forceSync: true, immediate: true });
                    const term = termRef.current;
                    if (term) {
                        refreshTerminalScreen(term);
                    }
                    if (isKeyboardOwnerRef.current) {
                        term?.focus();
                    }
                } catch (e) {
                    console.warn('Fit/Focus failed on shell tab switch', e);
                }
            });

            return () => {
                cancelled = true;
                cancelAnimationFrame(frame);
            };
        }

        let cancelled = false;
        let timer: ReturnType<typeof setTimeout>;
        let frame2 = 0;

        const frame1 = requestAnimationFrame(() => {
            frame2 = requestAnimationFrame(() => {
                if (cancelled) {
                    return;
                }
                timer = setTimeout(() => {
                    if (cancelled) {
                        return;
                    }
                    try {
                        resizeSchedulerRef.current?.schedule({ forceSync: true, immediate: true });
                        const term = termRef.current;
                        if (term) {
                            refreshTerminalScreen(term);
                        }
                        if (isKeyboardOwnerRef.current) {
                            term?.focus();
                        }
                    } catch (e) {
                        console.warn('Fit/Focus failed on visibility change', e);
                    }
                }, 100);
            });
        });

        return () => {
            cancelled = true;
            cancelAnimationFrame(frame1);
            if (frame2) {
                cancelAnimationFrame(frame2);
            }
            if (timer) {
                clearTimeout(timer);
            }
        };
    }, [isVisible, isConnected, isTerminalView, refitTerminal, refreshTerminalScreen, termRef]);

    useEffect(() => {
        if (!isTerminalView || !isConnected || !isVisible) {
            return;
        }

        let cancelled = false;
        let frame2 = 0;
        const frame1 = requestAnimationFrame(() => {
            frame2 = requestAnimationFrame(() => {
                if (cancelled) {
                    return;
                }
                restoreTerminalDisplay(termRef.current, fitAddonRef.current);
            });
        });

        return () => {
            cancelled = true;
            cancelAnimationFrame(frame1);
            if (frame2) {
                cancelAnimationFrame(frame2);
            }
        };
    }, [isTerminalView, isConnected, sessionId, isVisible, termRef, fitAddonRef]);

    useEffect(() => {
        if (!isConnected || !sessionId || !termRef.current) {
            return;
        }

        const cached = terminalCache.get(sessionId);
        const action = resolveLazyPtyAction(
            { isWorkspaceActive, isTerminalView, isActiveTab },
            Boolean(cached?.spawned),
        );

        if (action === 'suspend_panel') {
            suspendTerminalPty(sessionId, { panelHide: true });
            return;
        }

        if (action === 'spawn' && cached && !isTerminalIdleSuspended(sessionId)) {
            const store = useAppStore.getState();
            let frame = 0;
            let attempts = 0;

            /** Wait up to 30 frames for usable dimensions before requesting a PTY. */
            const trySpawn = () => {
                const term = termRef.current;
                if (!term || !terminalCache.get(sessionId)) {
                    return;
                }
                if (!isTerminalDomMeasurable(term)) {
                    attempts += 1;
                    if (attempts < 30) {
                        frame = requestAnimationFrame(trySpawn);
                    }
                    return;
                }
                spawnTerminalFromStoreContext({
                    sessionId,
                    connectionId: spawnConnectionId,
                    terminalKey,
                    term,
                    clearBuffer: false,
                    terminals: store.terminals,
                    windowsShell: store.settings.localTerm?.windowsShell,
                    remoteReady,
                });
            };
            trySpawn();
            return () => {
                if (frame) {
                    cancelAnimationFrame(frame);
                }
            };
        }
    }, [
        isWorkspaceActive,
        isTerminalView,
        isActiveTab,
        isConnected,
        sessionId,
        terminalKey,
        spawnConnectionId,
        remoteReady,
        termRef,
    ]);

    useEffect(() => {
        /** Defer fitting during a layout transition and guard against a missing end event. */
        const handleStart = () => {
            isLayoutTransitioning.current = true;
            setLayoutTransitioning(true);
            clearLayoutWidthPin();

            if (layoutTransitionSafetyTimerRef.current) {
                clearTimeout(layoutTransitionSafetyTimerRef.current);
            }
            layoutTransitionSafetyTimerRef.current = setTimeout(() => {
                layoutTransitionSafetyTimerRef.current = null;
                if (isLayoutTransitioning.current) {
                    console.warn('[Terminal] Layout transition safety timeout — forcing refit');
                    finishLayoutTransition();
                }
            }, 500);
        };

        /** Resume fitting once the layout transition settles. */
        const handleEnd = () => {
            finishLayoutTransition();
        };

        /** Fit immediately and only send stable pane dimensions to the PTY. */
        const handlePaneResizeEnd = () => {
            resizeSchedulerRef.current?.schedule({
                forceSync: true,
                immediate: true,
                syncBackend: !isPaneSizeTransient(),
            });
        };

        window.addEventListener('zync:layout-transition-start', handleStart);
        window.addEventListener('zync:layout-transition-end', handleEnd);
        window.addEventListener('zync:pane-resize-end', handlePaneResizeEnd);
        return () => {
            window.removeEventListener('zync:layout-transition-start', handleStart);
            window.removeEventListener('zync:layout-transition-end', handleEnd);
            window.removeEventListener('zync:pane-resize-end', handlePaneResizeEnd);
            if (layoutTransitionSafetyTimerRef.current) {
                clearTimeout(layoutTransitionSafetyTimerRef.current);
                layoutTransitionSafetyTimerRef.current = null;
            }
        };
    }, [clearLayoutWidthPin, finishLayoutTransition]);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;

        /** Coalesce window resizes into a single layout or PTY update. */
        const handleWindowResize = () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (isLayoutTransitioning.current) {
                    finishLayoutTransition();
                } else {
                    resizeSchedulerRef.current?.schedule({ forceSync: true });
                }
            }, 100);
        };

        window.addEventListener('resize', handleWindowResize);
        return () => {
            window.removeEventListener('resize', handleWindowResize);
            clearTimeout(timer);
        };
    }, [finishLayoutTransition]);

    useEffect(() => {
        if (!containerRef.current || !activeConnectionId || !sessionId || !isConnected) {
            return;
        }

        let term: XTerm;
        let fitAddon: FitAddon;
        let searchAddon: SearchAddon;
        let isNewTerminal = false;
        let focusTimer: ReturnType<typeof setTimeout> | undefined;

        const cached = terminalCache.get(sessionId);
        if (cached) {
            term = cached.term;
            fitAddon = cached.fitAddon;
            searchAddon = cached.searchAddon;
            if (containerRef.current) {
                if (term.element) {
                    if (!containerRef.current.contains(term.element)) {
                        containerRef.current.appendChild(term.element);
                    }
                } else {
                    term.open(containerRef.current);
                }
                if (isVisibleRef.current && isKeyboardOwnerRef.current) {
                    focusTimer = setTimeout(() => {
                        if (
                            !isVisibleRef.current ||
                            !isKeyboardOwnerRef.current ||
                            !isWorkspaceActiveRef.current ||
                            !isTerminalViewRef.current
                        ) {
                            return;
                        }
                        term.focus();
                    }, 50);
                }
            }
        } else {
            isNewTerminal = true;

            const settings = terminalSettingsRef.current;
            const initialTheme = resolveInitialThemeRef.current();

            term = new XTerm({
                ...buildXtermOptions({
                    settings,
                    theme: initialTheme,
                    windowsLocalPty: shouldUseWindowsLocalPtyOptions(terminalKey),
                }),
                documentOverride: getTerminalDocument(containerRef.current.ownerDocument),
            });

            fitAddon = new FitAddon();
            const webLinksAddon = new WebLinksAddon();
            searchAddon = new SearchAddon();

            term.loadAddon(fitAddon);
            term.loadAddon(webLinksAddon);
            term.loadAddon(searchAddon);

            term.parser.registerOscHandler(7, (data) => {
                const owner = terminalCache.get(sessionId);
                // Explicit shell CWD reports do not depend on suggestion tracking being active.
                if (!owner || owner.term !== term || !canTrackTerminalShell(term)) {
                    return true;
                }
                try {
                    let path = data;
                    if (path.startsWith('file://')) {
                        path = path.replace(/^file:\/\/[^/]*/, '');
                    }
                    path = decodeURIComponent(path);
                    if (/^\/[a-zA-Z]:/.test(path)) {
                        path = path.slice(1);
                    }
                    if (path) {
                        // Parsing may finish after reconnect/command submission. The output
                        // callback, not the permanent parser, owns provenance validation.
                        owner.pendingOsc7Cwd = path;
                    }
                } catch {
                    /* ignore malformed OSC 7 */
                }
                return true;
            });

            term.open(containerRef.current);
            const imageAddon = loadTerminalImageAddon(term);

            terminalCache.set(sessionId, {
                term,
                fitAddon,
                searchAddon,
                imageAddon,
                generation: 0,
                spawned: false,
                starting: false,
                listenerAttached: false,
                pendingInput: '',
                pendingInputBytes: 0,
                inputFlushTimer: null,
                desiredResize: null,
                lastResize: null,
                ligaturesAddon: undefined,
                ligaturesEnabled: false,
            });

            onCreateTerminalRef.current?.(term);

            if (isVisibleRef.current && isKeyboardOwnerRef.current) {
                focusTimer = setTimeout(() => {
                    if (
                        !isVisibleRef.current ||
                        !isKeyboardOwnerRef.current ||
                        !isWorkspaceActiveRef.current ||
                        !isTerminalViewRef.current
                    ) {
                        return;
                    }
                    term.focus();
                }, 100);
            }
        }

        const unbindMount =
            onBindMountRef.current?.({ term, sessionId, isNewTerminal }) ?? (() => {});

        fitAddonRef.current = fitAddon;
        searchAddonRef.current = searchAddon;
        termRef.current = term;
        syncTerminalTheme(term);

        attachTerminalLifecycleListeners(sessionId, term);

        if (terminalCache.get(sessionId)?.suspendedByIdle) {
            writeIdleHostSuspendNotice(sessionId);
        }

        const rendererState = getTerminalRendererState(sessionId);
        const gpuAllowed = Boolean(
            isVisibleRef.current && isWorkspaceActiveRef.current && isTerminalViewRef.current,
        );
        const effectiveSettings = buildEffectiveRendererSettings(
            terminalSettingsRef.current,
            gpuAllowed,
        );
        const gpuDesired = Boolean(effectiveSettings.gpuAcceleration);

        if (needsTerminalRendererSetup(rendererState, gpuDesired)) {
            void applyTerminalRendererAndLigatures(
                sessionId,
                term,
                effectiveSettings,
                fitAddon,
                syncTerminalResize,
            ).then(() => {
                lastAppliedRendererSettingsBySessionRef.current.set(
                    sessionId,
                    terminalRendererSettingsKey,
                );
                safeFitTerminal(fitAddon, term);
                syncTerminalTheme(term);
            });
        } else {
            lastAppliedRendererSettingsBySessionRef.current.set(
                sessionId,
                terminalRendererSettingsKey,
            );
            safeFitTerminal(fitAddon, term);
            restoreTerminalDisplay(term, fitAddon);
        }

        const cachedEntry = terminalCache.get(sessionId);
        if (
            cachedEntry &&
            !cachedEntry.spawned &&
            !cachedEntry.suspendedByIdle &&
            isWorkspaceActiveRef.current &&
            isTerminalViewRef.current &&
            isActiveTabRef.current
        ) {
            const store = useAppStore.getState();
            spawnTerminalFromStoreContext({
                sessionId,
                connectionId: spawnConnectionId,
                terminalKey,
                term,
                clearBuffer: isNewTerminal,
                terminals: store.terminals,
                windowsShell: store.settings.localTerm?.windowsShell,
                remoteReady,
            });
        }

        const resizeObserver = new ResizeObserver(() => {
            try {
                if (!isVisibleRef.current || !term.element || !containerRef.current) {
                    return;
                }

                const nextWidth = containerRef.current.clientWidth;
                const nextHeight = containerRef.current.clientHeight;
                if (nextWidth <= 0 || nextHeight <= 0) {
                    return;
                }

                if (isLayoutTransitioning.current) {
                    return;
                }

                resizeSchedulerRef.current?.schedule({
                    syncBackend: !isPaneSizeTransient(),
                });
            } catch (e) {
                console.warn('Xterm fit resize failed', e);
            }
        });

        if (containerRef.current) {
            resizeObserver.observe(containerRef.current);
        }

        return () => {
            if (focusTimer !== undefined) {
                clearTimeout(focusTimer);
            }
            resizeObserver.disconnect();
            resizeSchedulerRef.current?.cancel();

            const cachedForCleanup = terminalCache.get(sessionId);
            if (cachedForCleanup?.onDataDisposable) {
                cachedForCleanup.onDataDisposable.dispose();
                cachedForCleanup.onDataDisposable = undefined;
            }
            if (cachedForCleanup?.spawned) {
                flushPendingInput(sessionId);
            } else {
                clearTerminalPendingInput(sessionId);
            }
            unbindMount();

            const term = cachedForCleanup?.term;
            if (term?.element?.parentElement) {
                term.element.parentElement.removeChild(term.element);
            }

            termRef.current = null;
            fitAddonRef.current = null;
            searchAddonRef.current = null;
        };
    }, [
        activeConnectionId,
        sessionId,
        isConnected,
        containerRef,
        termRef,
        fitAddonRef,
        searchAddonRef,
        terminalKey,
        spawnConnectionId,
        remoteReady,
        syncTerminalTheme,
        terminalRendererSettingsKey,
    ]);

    useEffect(() => {
        /** Resume only the terminal targeted by the connection wakeup event. */
        const handleWakeup = (e: Event) => {
            if (!sessionId || !termRef.current) {
                return;
            }
            if ((e as CustomEvent).detail !== sessionId) {
                return;
            }

            const store = useAppStore.getState();
            tryWakeTerminalOnReconnect({
                sessionId,
                connectionId: spawnConnectionId,
                terminalKey,
                term: termRef.current,
                isVisible: Boolean(isVisibleRef.current),
                terminals: store.terminals,
                windowsShell: store.settings.localTerm?.windowsShell,
                remoteReady: true,
            });
        };

        window.addEventListener(TERMINAL_CONNECTION_WAKEUP_EVENT, handleWakeup);
        return () => window.removeEventListener(TERMINAL_CONNECTION_WAKEUP_EVENT, handleWakeup);
    }, [sessionId, spawnConnectionId, terminalKey, termRef]);

    return {
        layoutTransitioning,
        isVisibleRef,
        isConnectedRef,
        sessionIdRef,
    };
}
