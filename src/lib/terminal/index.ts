export {
    createTerminalLinkHandler,
    handleTerminalLinkActivation,
} from '../externalLinks.js';
export { LOCAL_TERMINAL_CONNECTION_ID } from './connectionIds.js';
export {
    canSendTerminalInput,
    flushPendingInput,
    handleTerminalReady,
    queueTerminalInput,
} from './inputPipeline.js';
export {
    clearTerminalInputQueue,
    enqueueTerminalInputTask,
} from './inputQueue.js';
export { destroyTerminalInstance, getTerminalRecentLines } from './instanceApi.js';
export { disposeTerminalLigatures, setTerminalLigatures } from './ligatures.js';
export type { SpawnTerminalSessionOptions, SuspendTerminalPtyOptions } from './ptyLifecycle.js';
export {
    isTerminalIdleSuspended,
    resetTerminalPtyForReconnect,
    spawnTerminalSession,
    suspendTerminalPty,
} from './ptyLifecycle.js';
export type { SyncTerminalRendererOptions } from './rendererController.js';
export { reactivateTerminalWebgl, syncTerminalRenderer } from './rendererController.js';
export type {
    TerminalRendererDiagnostics,
    TerminalRendererDiagnosticsContext,
    TerminalRendererHealth,
} from './rendererDiagnostics.js';
export {
    describeTerminalRendererState,
    getTerminalRendererDiagnostics,
} from './rendererDiagnostics.js';
export {
    activateDomRenderer,
    disposeTerminalRenderer,
    ensureDomRenderer,
    refreshTerminalScreen,
} from './rendererLifecycle.js';
export type {
    TerminalRendererPolicyContext,
    TerminalRendererPreferences,
} from './rendererPolicy.js';
export {
    rendererKindLabel,
    resolveDesiredTerminalRenderer,
} from './rendererPolicy.js';
export {
    clearTerminalRendererSession,
    ensureDomRendererForSession,
    getTerminalRendererState,
    hasTerminalRendererSession,
} from './rendererSession.js';
export type {
    TerminalRendererSetupSettings,
    TerminalResizeSync,
} from './rendererSetup.js';
export {
    applyTerminalRendererAndLigatures,
    buildEffectiveRendererSettings,
    buildRendererRefitCallback,
    getTerminalRendererPreferences,
    needsTerminalRendererSetup,
} from './rendererSetup.js';
export { resolveShellExitConnectionId } from './shellExit.js';
export type { TerminalSpawnTabState } from './spawnContext.js';
export { resolveTerminalSpawnParams } from './spawnContext.js';
export { suspendAllTerminalsForConnection } from './suspendAllTerminals.js';
export type { TerminalCache } from './terminalCache.js';
export {
    clearTerminalPendingInput,
    disposeTerminalImageAddon,
    terminalCache,
} from './terminalCache.js';
export type { ConnectionWakeupContext } from './terminalConnectionWakeup.js';
export {
    dispatchTerminalConnectionWakeup,
    TERMINAL_CONNECTION_WAKEUP_EVENT,
    tryWakeTerminalOnReconnect,
} from './terminalConnectionWakeup.js';
export type { PaneTransientHold, ResizeScheduleOptions, ResizeScheduler } from './terminalFit.js';
export {
    beginPaneDividerDrag,
    beginPaneSplitIntro,
    createResizeScheduler,
    endPaneDividerDrag,
    endPaneSplitIntro,
    isPaneDividerDragging,
    isPaneSizeTransient,
    isTerminalDomMeasurable,
    isTerminalFitReady,
    safeFitTerminal,
} from './terminalFit.js';
export {
    cancelAllIdlePtySuspends,
    cancelIdlePtySuspend,
    DEFAULT_IDLE_HOST_PTY_SUSPEND_MINUTES,
    DEFAULT_IDLE_PTY_SUSPEND_MS,
    DEFAULT_SUSPEND_IDLE_HOST_PTYS,
    normalizeIdleHostPtySuspendMinutes,
    partitionBackgroundHostTabs,
    resolveIdleHostPtySuspendDelayMs,
    scheduleIdlePtySuspend,
    shouldIdleSuspendConnection,
} from './terminalIdlePty.js';
export { writeIdleHostSuspendNotice } from './terminalIdleSuspendNotice.js';
// Import image construction directly from terminalImage only inside the lazy terminal UI.
export type { TerminalImageAddon } from './terminalImage.js';
export type { LazyPtyAction, LazyPtyVisibility } from './terminalLazyPty.js';
export { resolveLazyPtyAction } from './terminalLazyPty.js';
export type { TerminalLifecycleEvent } from './terminalLifecycleListeners.js';
export { attachTerminalLifecycleListeners } from './terminalLifecycleListeners.js';
export {
    decodeTerminalOutputChannelFrame,
    type TerminalOutputChannelFrame,
} from './terminalOutputFrame.js';
export {
    decodeTerminalOutputData,
    type LegacyTerminalOutputData,
    type TerminalOutputData,
} from './terminalOutputPayload.js';
export { attachTerminalOutputChannel } from './terminalOutputStream.js';
export { restoreTerminalDisplay } from './terminalPanelRestore.js';
export { isTerminalSessionProcessBusy } from './terminalProcessActivity.js';
export {
    disposeTerminalOutputChannel,
    registerTerminalReloadTeardown,
    revokeTerminalOutputChannel,
    silenceTerminalOutputChannel,
    teardownTerminalsBeforeWebviewReload,
} from './terminalReloadTeardown.js';
export {
    clearTerminalResizeState,
    flushTerminalResize,
    syncTerminalResize,
} from './terminalResizeSync.js';
export { terminalService } from './terminalService.js';
export {
    SNIFF_FULL_MAX_BYTES,
    SNIFF_TAIL_BYTES,
    selectSnifferBytes,
} from './terminalSnifferBytes.js';
export type { SpawnTerminalFromStoreOptions } from './terminalSpawn.js';
export { spawnTerminalFromStoreContext } from './terminalSpawn.js';
export {
    applyTerminalTypography,
    buildWebglTypographyStamp,
    refreshAllCachedTerminalTypography,
    resolveTerminalFontWeightBold,
    resolveTerminalLetterSpacing,
} from './terminalTypography.js';
export type {
    TerminalRendererKind,
    TerminalRendererState,
} from './types.js';
export { createInitialRendererState } from './types.js';
export {
    isWebgl2Available,
    resetWebgl2AvailabilityCache,
} from './webglCapability.js';
export type { BuildXtermOptionsParams, TerminalXtermSettings } from './xtermOptions.js';
export {
    buildXtermOptions,
    shouldUseWindowsLocalPtyOptions,
    TERMINAL_SCROLLBACK_ROWS,
} from './xtermOptions.js';
