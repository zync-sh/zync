import { StateCreator } from 'zustand';

import {
    applyConnectionMetadata,
    getCloseTabPreActions,
    markConnectionConnected,
    markConnectionErrorIfNeeded,
    markConnectionStatus,
    reduceTabCloseState,
} from '../features/connections/application/connectionLifecycleService';
import {
    addFolderToState,
    deleteFolderFromState,
    mergeImportedConnections,
    renameFolderInState,
    updateConnectionFolderInState,
    upsertConnectionInState,
} from '../features/connections/application/connectionService';
import { ensureVaultCredentialForConnect } from '../features/connections/application/ensureVaultCredentialForConnect';
import { connectWithHostKeyVerification } from '../features/connections/application/hostKeyVerification';
import {
    clearVaultRequestedPassphrase,
    consumeVaultRequestedPassphrase,
    KeyPassphrasePromptCancelledError,
    KeyPassphraseVaultRequestedError,
    prepareConnectKeyPassphrases,
} from '../features/connections/application/keyPassphraseRuntime';
import {
    type LegacyAlgorithm,
    LegacySshApprovalDeclinedError,
    readSshAlgorithmSettingsSnapshot,
    type SshEndpoint,
    sameSshEndpoint,
    writeLegacyAlgorithms,
} from '../features/connections/application/legacySshAlgorithms';
import {
    cancelNetworkPrompts,
    NetworkSelectionCancelledError,
    prepareNetworkInterface,
} from '../features/connections/application/networkInterface';
import {
    activateExistingConnectionTab,
    createConnectionTabState,
    createLocalTerminalTabState,
    ensureGlobalSnippetsTab,
    ensureSingleTabByType,
    ensureSyncBackupTabState,
    ensureVaultTabState,
    findConnectionTab,
    GLOBAL_SNIPPETS_CONNECTION_ID,
    LOCAL_TERMINAL_CONNECTION_ID,
} from '../features/connections/application/tabService';
import { pinFeatureOnConnectionIfNeeded } from '../features/connections/application/tunnelAutoStartService';
import {
    buildConnectConfigResult,
    buildDefaultKeyVaultLabel,
    buildUniqueVaultLabel,
    connectConfigUsesVaultAuth,
    type ImportPlanItem,
    normalizeFolderPath,
    preserveVaultCredentialOnUpdate,
    shouldAutoConnectOnOpenTab,
} from '../features/connections/domain';
import { DEFAULT_SHOW_HOST_ADDRESSES_IN_LISTS } from '../features/connections/domain/connectionDisplay.js';
import { connectionErrorMessage } from '../features/connections/domain/errorSanitization';
import {
    hostIconOverride,
    isSameHostAppearanceTarget,
} from '../features/connections/domain/hostAppearance';
import { CONNECTIONS_CLEARED_EVENT } from '../features/connections/domain/hostInventoryCache';
import type { Connection, CoreTabView, Folder, Tab } from '../features/connections/domain/types.js';
import {
    clearCancelledConnectAttempt,
    recordConnectCancellation,
    registerConnectAttempt,
    shouldScheduleUnlockRetry,
} from '../features/connections/infrastructure/connectCancelState';
import {
    cancelConnectIpc,
    connectIpc,
    disconnectIpc,
    getRemoteCwdIpc,
    readLocalKeyFileIpc,
    transportLostIpc,
} from '../features/connections/infrastructure/connectionIpc';
import {
    hasQueuedSerializedConnectOp,
    hasSerializedConnectOp,
    runSerializedConnectionOp,
    runSerializedConnectOp,
} from '../features/connections/infrastructure/connectionOpQueue';
import {
    type LoadConnectionsIpcResult,
    loadConnectionsIpc,
    saveConnectionsIpc,
} from '../features/connections/infrastructure/connectionPersistence';
import { SshVerificationCancelledError } from '../features/connections/infrastructure/sshVerificationIpc';
import { type SerialProfile, sameSerialConnectionInputs } from '../features/serial/domain/profile';
import {
    restartTunnelsAfterConnect,
    snapshotActiveTunnelsForReconnect,
} from '../features/tunnels/application/tunnelReconnectService';
import {
    track,
    trackConnectFailure,
    trackConnectSuccess,
    usageFeatureForTabView,
} from '../features/usage';
import { type VncProfile, vncDestinationKey } from '../features/vnc/domain/profile';
import { terminalForConnectionStartup } from '../features/workspace/application/reconnectTerminal';
import {
    assertSupportedMainTabPresentations,
    changeMainTabPresentation,
    type MainTabPresentationAction,
    parseMainTabPresentation,
    reorderMainTabsById,
    stablePinnedMainTabs,
} from '../features/workspace/domain/mainTabPresentation';
import { normalizeDisplayAlias } from '../features/workspace/domain/presentation';
import {
    builtinWorkspaceViewLabel,
    canOpenFeatureInWorkspace,
} from '../features/workspace/domain/registrations';
import { seedRemoteGhostHistory } from '../lib/ghostSuggestions/client';
import { ghostDebug } from '../lib/ghostSuggestions/ghostDebug';
import { isPaneLayoutCloseBlocked } from '../lib/paneCloseBlockers';
import { isSplitFeatureId } from '../lib/paneLayout/types';
import { clearRemoteShellCache } from '../lib/shells/cache';
import { dispatchTerminalConnectionWakeup, resetTerminalPtyForReconnect } from '../lib/terminal';
import {
    markConnectionBackendLive,
    markConnectionBackendOffline,
} from '../lib/terminal/connectionBackend';
import { suspendAllTerminalsForConnection } from '../lib/terminal/suspendAllTerminals';
import { terminalCache } from '../lib/terminal/terminalCache';
import { vaultIpc } from '../vault/ipc';
import {
    DEFAULT_VAULT_PROFILE_ID,
    isVaultProfileId,
    type VaultProfileId,
} from '../vault/profileTypes';
import { useVaultStore } from '../vault/useVaultStore';
import { isVaultInUseError, VAULT_IN_USE_USER_MESSAGE } from '../vault/vaultLoading';
import { isVaultAccessError } from '../vault/vaultUnlockPrompt';
import type { TabSnapshot } from './sessionPersistence';
import { scheduleSaveSession } from './sessionSlice';
import type { AppStore } from './useAppStore';

export type { Connection, Folder, Tab } from '../features/connections/domain/types.js';

const activeConnectAttempts = new Map<string, string>();
const cancelledConnectAttempts = new Set<string>();
/** Cancel arrived while a connect op was queued but before attemptId was registered. */
const pendingConnectCancellations = new Set<string>();
const createConnectAttemptId = (connectionId: string): string =>
    `${connectionId}:${crypto.randomUUID()}`;

async function waitForTerminalStartup(termId: string, timeoutMs = 2500): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (performance.now() < deadline) {
        const cached = terminalCache.get(termId);
        if (cached?.spawned && !cached.starting) {
            return true;
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
    }
    return false;
}

export interface ConnectionSlice {
    connections: Connection[];
    tabs: Tab[];
    activeTabId: string | null;
    activeConnectionId: string | null;
    lastRealConnectionId: string | null;
    showWelcomeScreen: boolean;
    folders: Folder[];

    // UI State
    isAddConnectionModalOpen: boolean;
    editingConnectionId: string | null;
    setAddConnectionModalOpen: (open: boolean) => void;
    /** Open the add/edit connection modal. Pass a connection id to edit, omit to add new. */
    openConnectionModal: (id?: string | null) => void;

    // Actions
    addConnection: (conn: Connection, isTemp?: boolean) => Promise<void>;
    editConnection: (conn: Connection) => Promise<void>;
    /** Fills missing OS metadata without replacing other current host fields. */
    setDetectedOsIfMissing: (id: string, detectedOs: string) => Promise<void>;
    deleteConnection: (id: string) => void;
    importConnections: (conns: Connection[] | ImportPlanItem[], importedFolders?: Folder[]) => void;
    clearConnections: () => void;

    // Connection Actions
    connect: (
        id: string,
        options?: {
            skipVaultPrompt?: boolean;
            skipCredentialPull?: boolean;
            /** Connect host-backed content without creating or selecting a shell. */
            preserveWorkspace?: boolean;
            /** Cancel only this request and await any authentication retries it owns. */
            signal?: AbortSignal;
        },
    ) => Promise<void>;
    cancelConnect: (id: string) => Promise<void>;
    disconnect: (id: string) => Promise<void>;
    /** WiFi drop / SSH EOF — stop active tunnels, keep terminal tabs and scrollback. */
    handleTransportLost: (id: string) => Promise<void>;
    applyConnectionMetadata: (id: string, detectedOs?: string | null) => void;
    // Tab Actions
    openTab: (connectionId: string, startView?: CoreTabView) => void;
    openVncTab: (profileId: string, options?: { connect?: boolean }) => void;
    takeVncConnectRequest: (tabId: string, target: VncProfile) => boolean;
    openSerialTab: (profileId: string, options?: { connect?: boolean }) => void;
    takeSerialConnectRequest: (tabId: string, target: SerialProfile) => boolean;
    openPortForwardingTab: () => void;
    openSecurityAuditsTab: () => void;
    openPublicUrlsTab: () => void;
    openSnippetsTab: () => void;
    openReleaseNotesTab: () => void;
    openSettingsJsonTab: () => void;
    openVaultTab: (profileId?: VaultProfileId) => void;
    openSyncBackupTab: () => void;
    closeTab: (tabId: string) => void;
    activateTab: (tabId: string) => void;
    /** Deactivate all tabs and show the welcome screen without closing anything. */
    goHome: () => void;
    setTabView: (tabId: string, view: Tab['view'], options?: { trackUsage?: boolean }) => void;

    // Folder Actions
    addFolder: (name: string, tags?: string[]) => void;
    deleteFolder: (name: string) => void;
    renameFolder: (oldName: string, newName: string, newTags?: string[]) => void;
    updateConnectionFolder: (connectionId: string, folderName: string) => void;

    // Favorite Actions
    toggleFavorite: (connectionId: string) => void;

    // Feature Pinning
    toggleConnectionFeature: (connectionId: string, feature: string) => void;

    // Tab Reordering
    reorderTabs: (oldIndex: number, newIndex: number) => void;
    /** Stable-ID action shared by pointer and keyboard presentation controls. */
    reorderWorkspaceTab: (sourceId: string, targetId: string) => void;
    /** Pin visual order only; explicit close and retained content lifetime stay unchanged. */
    setTabPinned: (tabId: string, pinned: boolean) => boolean;
    /** Accept a display-only edit; persistence acknowledgement remains owned by session saving. */
    updateTabPresentation: (tabId: string, action: MainTabPresentationAction) => boolean;
    /** Empty/omitted alias restores the current feature-owned title. */
    setTabDisplayAlias: (tabId: string, alias: string | undefined) => boolean;

    // Session Restore
    /**
     * Restore persisted sidebar tabs on app start. Only called by sessionSlice.loadSession().
     * Share the loaded host index with pane restoration to skip deleted connections in one pass.
     */
    restoreTabState: (
        tabs: TabSnapshot[],
        activeTabId: string | null,
        activeConnectionId: string | null,
        showWelcomeScreen?: boolean,
        knownConnectionIds?: ReadonlySet<string>,
    ) => void;

    // Initialization
    loadConnections: () => Promise<void>;
}

const RESTORABLE_TAB_TYPES = new Set([
    'connection',
    'port-forwarding',
    'security-audits',
    'release-notes',
    'snippets',
    'settings',
    'vault',
    'sync',
    'public-urls',
    'vnc',
    'serial',
]);

type PersistedConnection = Omit<Connection, 'status'> & Partial<Pick<Connection, 'status'>>;

/** Creates host/workspace actions with serialized persistence and guarded automatic metadata updates. */
export const createConnectionSlice: StateCreator<AppStore, [], [], ConnectionSlice> = (
    set,
    get,
) => ({
    connections: [],
    tabs: [],
    activeTabId: null,
    activeConnectionId: null,
    lastRealConnectionId: null,
    showWelcomeScreen: false,
    folders: [],
    isAddConnectionModalOpen: false,
    editingConnectionId: null,

    setAddConnectionModalOpen: (open) =>
        set(
            open
                ? { isAddConnectionModalOpen: true }
                : { isAddConnectionModalOpen: false, editingConnectionId: null },
        ),

    openConnectionModal: (id = null) =>
        set({ isAddConnectionModalOpen: true, editingConnectionId: id }),

    loadConnections: async () => {
        try {
            // console.error('[RENDERER] Migrating keys if needed...');
            // const migratedCount = await window.ipcRenderer.invoke('ssh:migrate-all-keys');
            // if (migratedCount > 0) {
            //     console.log(`[RENDERER] Migrated ${migratedCount} connection keys`);
            // }

            console.info('[RENDERER] Loading connections...');
            const loaded = await loadConnectionsIpc();
            if (loaded && (Array.isArray(loaded) || 'connections' in loaded)) {
                const payload = loaded as LoadConnectionsIpcResult;
                const conns: PersistedConnection[] = Array.isArray(payload)
                    ? payload
                    : payload.connections;
                const foldersSource: Array<Folder | string> = Array.isArray(payload)
                    ? []
                    : payload.folders || [];
                const folders: Folder[] = foldersSource.map((folder) =>
                    typeof folder === 'string' ? { name: folder } : folder,
                );

                // Deduplicate connections by ID to prevent React key collisions.
                // Map keeps the last occurrence for duplicate IDs by design.
                const uniqueConns = Array.from(
                    new Map(conns.map((connection) => [connection.id, connection])).values(),
                );

                if (uniqueConns.length !== conns.length) {
                    console.warn(
                        `[RENDERER] Found ${conns.length - uniqueConns.length} duplicate connection IDs. Deduplicated.`,
                    );
                }

                console.info(
                    `[RENDERER] Applying ${uniqueConns.length} connection(s) and ${folders.length} folder(s).`,
                );
                set({
                    connections: uniqueConns.map(
                        (connection): Connection => ({ ...connection, status: 'disconnected' }),
                    ),
                    folders,
                });
            } else {
                console.warn('No connections found in loaded data', loaded);
            }
        } catch (error) {
            console.error('Failed to load connections:', error);
        }
    },

    addConnection: async (conn, isTemp = false) => {
        const preSave = upsertConnectionInState(get(), conn);
        if (!isTemp) {
            await saveToMain(preSave.connections, preSave.folders);
        }
        const merged = upsertConnectionInState(get(), conn);
        set({ connections: merged.connections, folders: merged.folders });
    },

    editConnection: async (updatedConn) => {
        const mergeEdit = () => {
            const state = get();
            const existing = state.connections.find(
                (connection) => connection.id === updatedConn.id,
            );
            const detectedOs =
                existing && isSameHostAppearanceTarget(existing, updatedConn)
                    ? existing.detectedOs
                    : undefined;
            return upsertConnectionInState(state, { ...updatedConn, detectedOs });
        };
        await queueConnectionSave(mergeEdit);
        const latestExisting = get().connections.find(
            (connection) => connection.id === updatedConn.id,
        );
        const merged = mergeEdit();
        if (latestExisting && hasRemoteTargetChanged(latestExisting, updatedConn)) {
            clearRemoteShellCache(updatedConn.id);
        }
        set({ connections: merged.connections, folders: merged.folders });
    },

    /** Claims automatic metadata synchronously and reconciles after earlier queued manual saves. */
    setDetectedOsIfMissing: async (id, detectedOs) => {
        if (!detectedOs) {
            return;
        }
        let applied: Connection | undefined;
        let source: Connection | undefined;
        let previousDetectedOs: string | undefined;
        /** Fills in OS metadata for an automatic icon on an existing current host. */
        const applyMissingDetectedOs = () =>
            set((state) => {
                const current = state.connections.find((connection) => connection.id === id);
                if (!current || hostIconOverride(current.icon) || current.detectedOs) {
                    return state;
                }
                if (source && hasRemoteTargetChanged(source, current)) {
                    return state;
                }
                source ??= current;
                previousDetectedOs = current.detectedOs;
                const updated = { ...current, detectedOs };
                applied = updated;
                return {
                    connections: state.connections.map((connection) =>
                        connection === current ? updated : connection,
                    ),
                };
            });
        applyMissingDetectedOs();
        if (!applied) {
            return;
        }
        try {
            await queueConnectionSave(() => {
                // An earlier manual edit can publish after the optimistic claim.
                // Reapply only if the current host still needs OS metadata.
                applyMissingDetectedOs();
                return get();
            });
        } catch (error) {
            set((state) =>
                state.connections.some((connection) => connection === applied)
                    ? {
                          connections: state.connections.map((connection) =>
                              connection === applied
                                  ? { ...connection, detectedOs: previousDetectedOs }
                                  : connection,
                          ),
                      }
                    : state,
            );
            throw error;
        }
    },

    deleteConnection: (id) => {
        cancelNetworkPrompts(id);
        clearRemoteShellCache(id);
        set((state) => {
            const newConns = state.connections.filter((c) => c.id !== id);
            // Also close related tabs
            const newTabs = state.tabs.filter((t) => t.connectionId !== id);
            // If active tab was closed, pick new active
            let newActiveId = state.activeTabId;
            if (state.activeTabId && !newTabs.find((t) => t.id === state.activeTabId)) {
                newActiveId = newTabs.length > 0 ? newTabs[newTabs.length - 1].id : null;
            }
            const newActiveConnectionId =
                newTabs.find((t) => t.id === newActiveId)?.connectionId ?? null;

            saveToMain(newConns, state.folders);
            const showWelcomeScreen = newTabs.length === 0 ? true : state.showWelcomeScreen;
            return {
                connections: newConns,
                tabs: newTabs,
                activeTabId: newActiveId,
                activeConnectionId: newActiveConnectionId,
                showWelcomeScreen,
            };
        });
        get().saveSession();
    },

    importConnections: (newConns, importedFolders = []) => {
        set((state) => {
            console.log('[IMPORT] Raw Imported Connections:', newConns);
            const isPlanItems =
                Array.isArray(newConns) &&
                newConns.length > 0 &&
                typeof newConns[0] === 'object' &&
                newConns[0] !== null &&
                'connection' in (newConns[0] as object);

            let finalConns: Connection[];

            if (isPlanItems) {
                const planItems = newConns as ImportPlanItem[];
                let nextConnections = [...state.connections];
                const creates: Connection[] = [];

                // Pre-pass: build importedId → existingId remap and pendingAdds set for
                // the entire batch so jumpServerId references can be resolved even when the
                // jump server itself is later in the list (or not in this batch at all).
                const idRemap = new Map<string, string>();
                // pendingAdds: imported IDs that will land as new connections — either
                // they have no targetId, OR their targetId doesn't exist in nextConnections
                // (target was deleted since last import). Kept as a set so resolveJumpServerId
                // can preserve imported references for connections being added in this batch.
                const pendingAdds = new Set<string>();
                planItems.forEach((item) => {
                    if (item.targetId && item.connection.id !== item.targetId) {
                        idRemap.set(item.connection.id, item.targetId);
                    }
                    if (!item.targetId || !nextConnections.some((c) => c.id === item.targetId)) {
                        pendingAdds.add(item.connection.id);
                    }
                });

                // Resolves an imported jumpServerId to a stable store ID.
                // Two fallback semantics:
                // - UPDATE path (existingJumpId provided): if the imported ID doesn't
                //   resolve, fall back to the existing connection's jumpServerId so a
                //   partial re-import doesn't silently break a working jump chain.
                // - CREATE path (existingJumpId = undefined): if the imported ID doesn't
                //   resolve and no existing record exists, drop it (return undefined) to
                //   avoid persisting a dangling reference on brand-new connections.
                const resolveJumpServerId = (
                    importedJumpId: string | undefined,
                    existingJumpId: string | undefined,
                ): string | undefined => {
                    if (!importedJumpId) {
                        return importedJumpId;
                    }
                    // Follow the remap chain (jump server was also in this batch)
                    const remapped = idRemap.get(importedJumpId) ?? importedJumpId;
                    // If remapped ID exists in the store, use it
                    if (nextConnections.some((c) => c.id === remapped)) {
                        return remapped;
                    }
                    // Jump server is being added as new in this batch — keep imported reference
                    if (pendingAdds.has(importedJumpId)) {
                        return importedJumpId;
                    }
                    // importedJumpId doesn't resolve → preserve the existing working reference
                    return existingJumpId;
                };

                planItems.forEach((item) => {
                    const normalizedFolder = normalizeFolderPath(item.connection.folder || '');
                    const normalizedConnection = { ...item.connection, folder: normalizedFolder };

                    if (item.targetId) {
                        const targetIndex = nextConnections.findIndex(
                            (connection) => connection.id === item.targetId,
                        );
                        if (targetIndex >= 0) {
                            const existing = nextConnections[targetIndex];
                            const jumpServerId = resolveJumpServerId(
                                normalizedConnection.jumpServerId,
                                existing.jumpServerId,
                            );
                            const preservedMetadata: Partial<Connection> = {
                                isFavorite: existing.isFavorite,
                                pinnedFeatures: existing.pinnedFeatures,
                                icon: existing.icon,
                                detectedOs: isSameHostAppearanceTarget(existing, {
                                    ...normalizedConnection,
                                    jumpServerId,
                                })
                                    ? existing.detectedOs
                                    : undefined,
                                lastConnected: existing.lastConnected,
                                homePath: existing.homePath,
                                createdAt: existing.createdAt,
                            };
                            const secureConnection = preserveVaultCredentialOnUpdate(
                                existing,
                                normalizedConnection,
                            );
                            nextConnections[targetIndex] = {
                                ...secureConnection,
                                ...preservedMetadata,
                                id: existing.id,
                                status: existing.status,
                                jumpServerId,
                            };
                            return;
                        }
                    }

                    creates.push({
                        ...normalizedConnection,
                        jumpServerId: resolveJumpServerId(
                            normalizedConnection.jumpServerId,
                            undefined,
                        ),
                    });
                });

                finalConns =
                    creates.length > 0
                        ? mergeImportedConnections(nextConnections, creates)
                        : nextConnections;
            } else {
                finalConns = mergeImportedConnections(state.connections, newConns as Connection[]);
            }

            finalConns = finalConns.map((connection) => ({
                ...connection,
                folder: normalizeFolderPath(connection.folder || ''),
            }));
            const existingById = new Map(
                state.connections.map((connection) => [connection.id, connection] as const),
            );
            finalConns.forEach((connection) => {
                const existing = existingById.get(connection.id);
                if (!existing) {
                    return;
                }
                if (!hasRemoteTargetChanged(existing, connection)) {
                    return;
                }
                clearRemoteShellCache(connection.id);
            });
            const folderMap = new Map(
                state.folders.map((folder) => [normalizeFolderPath(folder.name), folder] as const),
            );
            importedFolders.forEach((folder) => {
                const normalized = normalizeFolderPath(folder.name);
                if (!normalized) {
                    return;
                }
                const existing = folderMap.get(normalized);
                if (existing) {
                    if (folder.tags && folder.tags.length > 0) {
                        folderMap.set(normalized, { ...existing, tags: folder.tags });
                    }
                    return;
                }
                folderMap.set(normalized, { ...folder, name: normalized });
            });
            finalConns.forEach((connection) => {
                const normalized = normalizeFolderPath(connection.folder || '');
                if (!normalized) {
                    return;
                }
                if (!folderMap.has(normalized)) {
                    folderMap.set(normalized, { name: normalized });
                }
            });
            const updatedFolders = Array.from(folderMap.values());

            saveToMain(finalConns, updatedFolders);
            return { connections: finalConns, folders: updatedFolders };
        });
    },

    clearConnections: () => {
        get().connections.forEach((conn) => {
            clearRemoteShellCache(conn.id);
        });
        set({
            connections: [],
            folders: [],
            tabs: [],
            activeTabId: null,
            activeConnectionId: null,
            showWelcomeScreen: true,
        });
        saveToMain([], []);
        get().saveSession();
        // Catalog drops inventory via CONNECTIONS_CLEARED_EVENT (single owner).
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(CONNECTIONS_CLEARED_EVENT));
        }
    },

    applyConnectionMetadata: (id, detectedOs) => {
        set((state) => {
            const connections = applyConnectionMetadata(state.connections, id, detectedOs);
            if (connections === state.connections) {
                return state;
            }
            void queueConnectionSave(get);
            return { connections };
        });
    },

    /** Own a foreground connection attempt through trust, verification, and workspace startup. */
    connect: async (id, options) => {
        const signal = options?.signal;
        const skipCredentialPull = options?.skipCredentialPull ?? false;

        /** Keep scoped retries in this queue slot while legacy callers keep their deferred retry. */
        const retryAfterUnlock = () => {
            if (signal) {
                set((state) => ({
                    connections: markConnectionStatus(state.connections, id, 'disconnected'),
                }));
                return true;
            }
            queueMicrotask(() => {
                void get().connect(id, {
                    ...options,
                    skipVaultPrompt: true,
                    skipCredentialPull,
                });
            });
        };

        /** Run one native attempt with a distinct cancellation identity. */
        const connectOnce = async (skipVaultPrompt: boolean): Promise<boolean | void> => {
            const attemptId = createConnectAttemptId(id);
            activeConnectAttempts.set(id, attemptId);
            const inheritedQueuedCancel = registerConnectAttempt({
                connectionId: id,
                attemptId,
                pending: pendingConnectCancellations,
                cancelledAttempts: cancelledConnectAttempts,
            });
            const finishCancelledConnect = async (disconnectBackend = false): Promise<boolean> => {
                if (!clearCancelledConnectAttempt(cancelledConnectAttempts, attemptId)) {
                    return false;
                }
                if (activeConnectAttempts.get(id) === attemptId) {
                    activeConnectAttempts.delete(id);
                }
                markConnectionBackendOffline(id);
                if (disconnectBackend) {
                    snapshotActiveTunnelsForReconnect(id, get().tunnels[id] || []);
                    try {
                        await disconnectIpc(id);
                    } catch (error) {
                        console.error('Failed to cleanup cancelled connection:', error);
                    } finally {
                        get().markAllTunnelsStoppedForConnection(id);
                    }
                    // Same as disconnect/transport-lost: freeze PTYs and keep tabs
                    // pendingRestore so a late cancel cannot leave live terminals
                    // talking to a disconnected backend.
                    suspendAllTerminalsForConnection(get().terminals[id]);
                }
                if (id !== 'local' && disconnectBackend) {
                    const tabs = get().terminals[id] || [];
                    if (tabs.length > 0) {
                        set((state) => ({
                            connections: markConnectionStatus(
                                state.connections,
                                id,
                                'disconnected',
                            ),
                            terminals: {
                                ...state.terminals,
                                [id]: tabs.map((t) => ({ ...t, pendingRestore: true })),
                            },
                        }));
                        return true;
                    }
                }
                set((state) => ({
                    connections: markConnectionStatus(state.connections, id, 'disconnected'),
                }));
                return true;
            };

            if (inheritedQueuedCancel) {
                await finishCancelledConnect();
                return;
            }

            let cancellation: Promise<void> | undefined;
            /** Cancel this native attempt without setting the host-wide queued-cancel flag. */
            const cancelOwnedAttempt = () => {
                if (
                    activeConnectAttempts.get(id) !== attemptId ||
                    get().connections.some((host) => host.id === id && host.status === 'connected')
                ) {
                    return;
                }
                cancelledConnectAttempts.add(attemptId);
                cancelNetworkPrompts(id);
                cancellation = cancelConnectIpc(id, attemptId).catch((error) => {
                    console.error('Failed to cancel the SSH attempt:', error);
                });
            };
            signal?.addEventListener('abort', cancelOwnedAttempt, { once: true });

            try {
                set((state) => ({
                    connections: markConnectionStatus(state.connections, id, 'connecting'),
                }));
                if (id === 'local') {
                    return; // Local connects instantly usually
                }

                const connections = get().connections;
                const conn = connections.find((c) => c.id === id);
                if (!conn) {
                    throw new Error('Connection not found');
                }

                const configResult = buildConnectConfigResult(connections, id);
                if (configResult.status === 'error') {
                    const message =
                        configResult.reason === 'missing-auth'
                            ? `Connection "${conn.name}" has no authentication configured. Add a password, private key, or vault credential.`
                            : configResult.reason === 'missing-agent-key'
                              ? `Connection "${conn.name}" cannot forward its selected key because that key connection is missing or no longer uses a private key.`
                              : configResult.reason === 'jump-host-failure'
                                ? `Couldn't build connection config for "${conn.name}". Its jump host is missing on this device — keep the jump host from your sync provider (or restore the connection chain), then try again.`
                                : `Couldn't build connection config for "${conn.name}".`;
                    set((state) => ({
                        connections: markConnectionErrorIfNeeded(state.connections, id, message),
                    }));
                    get().showToast('error', message, 8000);
                    trackConnectFailure();
                    return;
                }
                const fullConfig = configResult.config;
                fullConfig.connect_attempt_id = attemptId;
                const legacyLocalKeyPassphraseIds = new Set<string>();
                const collectLegacyKeyPassphrases = (
                    config: typeof fullConfig,
                    visited: Set<string> = new Set(),
                    depth = 0,
                ) => {
                    if (depth > 10 || visited.has(config.id)) {
                        return;
                    }
                    visited.add(config.id);
                    const source = connections.find((connection) => connection.id === config.id);
                    if (
                        config.auth_method.type === 'PrivateKey' &&
                        source?.privateKeyPath &&
                        source.password &&
                        !source.authRef
                    ) {
                        legacyLocalKeyPassphraseIds.add(source.id);
                    }
                    if (config.agent_forwarding?.auth_method.type === 'PrivateKey') {
                        const forwardedSource = connections.find(
                            (connection) =>
                                connection.id === config.agent_forwarding?.source_connection_id,
                        );
                        if (
                            forwardedSource?.privateKeyPath &&
                            forwardedSource.password &&
                            !forwardedSource.authRef
                        ) {
                            legacyLocalKeyPassphraseIds.add(forwardedSource.id);
                        }
                    }
                    if (config.jump_host) {
                        collectLegacyKeyPassphrases(config.jump_host, visited, depth + 1);
                    }
                };
                collectLegacyKeyPassphrases(fullConfig);

                if (!skipVaultPrompt && connectConfigUsesVaultAuth(fullConfig)) {
                    const unlocked = await useVaultStore.getState().requestUnlock();
                    if (await finishCancelledConnect()) {
                        return;
                    }
                    if (!unlocked) {
                        if (isVaultInUseError(useVaultStore.getState().error)) {
                            get().showToast('error', VAULT_IN_USE_USER_MESSAGE, 8000);
                        }
                        set((state) => ({
                            connections: markConnectionStatus(
                                state.connections,
                                id,
                                'disconnected',
                            ),
                        }));
                        return;
                    }
                }

                if (!skipCredentialPull && connectConfigUsesVaultAuth(fullConfig)) {
                    const credentialState = await ensureVaultCredentialForConnect({
                        connectionId: id,
                        connections: get().connections,
                    });
                    if (await finishCancelledConnect()) {
                        return;
                    }
                    if (credentialState === 'missing') {
                        get().showToast(
                            'info',
                            'This host uses a vault key that is not on this device yet. Create or unlock Local Vault, then connect Google Drive to pull it — or add the key in Vault.',
                            8000,
                        );
                        set((state) => ({
                            connections: markConnectionStatus(
                                state.connections,
                                id,
                                'disconnected',
                            ),
                        }));
                        return;
                    }
                }

                await prepareConnectKeyPassphrases(fullConfig);
                if (await finishCancelledConnect()) {
                    return;
                }
                await prepareNetworkInterface(fullConfig, {
                    /** Deleting a host while a picker/read is pending invalidates that operation too. */
                    cancelled: () =>
                        cancelledConnectAttempts.has(attemptId) ||
                        !get().connections.some((connection) => connection.id === id),
                });
                if (await finishCancelledConnect()) {
                    return;
                }

                const approvedLegacy: Array<{
                    endpoint: SshEndpoint;
                    algorithms: LegacyAlgorithm[];
                }> = [];
                const algorithmSettingsAtStart = new Map<string, string | null | undefined>();
                for (let hop: typeof fullConfig | null = fullConfig; hop; hop = hop.jump_host) {
                    algorithmSettingsAtStart.set(hop.id, readSshAlgorithmSettingsSnapshot(hop));
                }
                const isSavedEndpoint = (endpoint: SshEndpoint) =>
                    get().connections.some(
                        (connection) =>
                            !connection.id.startsWith('temp-') &&
                            sameSshEndpoint(connection, endpoint),
                    );
                const response = await connectWithHostKeyVerification(
                    fullConfig,
                    signal
                        ? (config) => {
                              if (signal.aborted) {
                                  throw new Error('SSH connection cancelled.');
                              }
                              return connectIpc(config);
                          }
                        : connectIpc,
                    async (options) => {
                        if (cancelledConnectAttempts.has(attemptId) || signal?.aborted) {
                            return false;
                        }
                        const approved = await get().showConfirmDialog(options);
                        return (
                            approved && !cancelledConnectAttempts.has(attemptId) && !signal?.aborted
                        );
                    },
                    {
                        savedWhen: (endpoint) =>
                            isSavedEndpoint(endpoint) ? 'on-success' : undefined,
                        onSuccess: (endpoint, algorithms) =>
                            approvedLegacy.push({ endpoint, algorithms }),
                    },
                );
                if (await finishCancelledConnect(true)) {
                    return;
                }
                for (const { endpoint, algorithms } of approvedLegacy) {
                    const initialSettings = algorithmSettingsAtStart.get(endpoint.id);
                    if (!isSavedEndpoint(endpoint) || initialSettings === undefined) {
                        continue;
                    }
                    try {
                        // A late connection result must not overwrite a newer editor save.
                        writeLegacyAlgorithms(endpoint, algorithms, initialSettings);
                    } catch {
                        get().showToast(
                            'info',
                            'Connected, but the legacy SSH exception could not be remembered on this device.',
                        );
                    }
                }
                markConnectionBackendLive(id);

                // Reset existing terminal bindings while the host is still marked as
                // connecting. If we wait until after the connected state update,
                // React can start a PTY and this reset immediately replaces it.
                const existingTermIds = (get().terminals[id] ?? []).map((tab) => tab.id);
                for (const termId of existingTermIds) {
                    resetTerminalPtyForReconnect(termId);
                }
                // Feature actions only reconnect existing shells; terminal actions may
                // bootstrap the first one through the normal workspace selection flow.
                const primaryTermId = options?.preserveWorkspace
                    ? (get().activeTerminalIds[id] ?? null)
                    : get().ensureTerminal(id);
                const startupTermId = terminalForConnectionStartup(get(), id, primaryTermId);

                set((state) => {
                    if (cancelledConnectAttempts.has(attemptId)) {
                        return state;
                    }
                    const connected = markConnectionConnected(
                        state.connections,
                        id,
                        '',
                        response?.detected_os,
                    );
                    const newConns =
                        legacyLocalKeyPassphraseIds.size > 0
                            ? connected.map((connection) =>
                                  legacyLocalKeyPassphraseIds.has(connection.id)
                                      ? { ...connection, password: undefined }
                                      : connection,
                              )
                            : connected;
                    saveToMain(newConns, state.folders);
                    return { connections: newConns };
                });
                if (await finishCancelledConnect(true)) {
                    return;
                }
                if (id !== 'local') {
                    trackConnectSuccess(
                        get().connections.find((connection) => connection.id === id),
                    );
                }
                if (legacyLocalKeyPassphraseIds.size > 0) {
                    get().showToast(
                        'info',
                        'Legacy key passphrases were removed from host records. Choose remember on device or save to Vault the next time Zync asks.',
                        8000,
                    );
                }
                if (await finishCancelledConnect(true)) {
                    return;
                }

                // Clear pendingRestore so SSH terminal tabs can now spawn their PTYs.
                get().clearPendingRestore(id);
                const termIds = (get().terminals[id] ?? []).map((tab) => tab.id);
                dispatchTerminalConnectionWakeup(termIds);

                // Give a visible terminal the first SSH session channel. Ubuntu's
                // PAM MOTD is one-shot and would otherwise be consumed by SFTP.
                const terminalReady =
                    !startupTermId || (await waitForTerminalStartup(startupTermId));
                if (await finishCancelledConnect(true)) {
                    return;
                }

                const applyHomePath = async () => {
                    if (cancelledConnectAttempts.has(attemptId)) {
                        return;
                    }
                    let homePath = '';
                    try {
                        homePath = (await getRemoteCwdIpc(id)).trim();
                    } catch (e) {
                        console.error('[CONNECT] Failed to fetch home path:', e);
                        return;
                    }
                    if (!homePath || cancelledConnectAttempts.has(attemptId)) {
                        return;
                    }
                    set((state) => {
                        const connections = markConnectionConnected(
                            state.connections,
                            id,
                            homePath,
                        );
                        saveToMain(connections, state.folders);
                        return { connections };
                    });
                    const ghostSettings = get().settings.ghostSuggestions;
                    if (
                        ghostSettings.importRemoteHistoryOnConnect &&
                        ghostSettings.providers.history &&
                        ghostSettings.inlineEnabled
                    ) {
                        void seedRemoteGhostHistory({
                            connectionId: id,
                            scope: id,
                            homePath,
                        })
                            .then((result) => {
                                ghostDebug('seed', {
                                    connectionId: id,
                                    imported: result.imported,
                                    skippedReason: result.skippedReason ?? null,
                                });
                            })
                            .catch(() => {});
                    }
                };

                if (terminalReady) {
                    await applyHomePath();
                } else if (startupTermId) {
                    void waitForTerminalStartup(startupTermId, 20_000).then((ready) => {
                        if (ready) {
                            return applyHomePath();
                        }
                        return undefined;
                    });
                }
                if (await finishCancelledConnect(true)) {
                    return;
                }

                try {
                    await get().loadTunnels(id);
                    if (await finishCancelledConnect(true)) {
                        return;
                    }
                    const tunnels = get().tunnels[id] || [];
                    const startTunnel = get().startTunnel;

                    const restartedCount = await restartTunnelsAfterConnect({
                        connectionId: id,
                        tunnels,
                        startTunnel,
                        onTunnelError: (tunnel, error) => {
                            const label = tunnel.name || tunnel.id;
                            const message = error instanceof Error ? error.message : String(error);
                            console.error(`Failed to restart tunnel ${label}:`, error);
                            get().showToast(
                                'error',
                                `Tunnel "${label}" failed to start: ${message}`,
                                6000,
                            );
                        },
                    });
                    if (await finishCancelledConnect(true)) {
                        return;
                    }

                    if (restartedCount > 0) {
                        // 1. Pin 'port-forwarding' feature if not already pinned
                        const conn = get().connections.find((c) => c.id === id);
                        if (conn) {
                            pinFeatureOnConnectionIfNeeded<Connection>(
                                conn,
                                'port-forwarding',
                                (next) => get().editConnection(next),
                            );
                        }

                        // User requested silent open, so we do NOT switch view.
                        // The terminal view remains active by default.
                    }
                } catch (err) {
                    console.error('Failed to load/start tunnels:', err);
                }
            } catch (error) {
                if (await finishCancelledConnect()) {
                    return;
                }
                if (
                    error instanceof KeyPassphrasePromptCancelledError ||
                    error instanceof LegacySshApprovalDeclinedError ||
                    error instanceof NetworkSelectionCancelledError ||
                    error instanceof SshVerificationCancelledError
                ) {
                    set((state) => ({
                        connections: markConnectionStatus(state.connections, id, 'disconnected'),
                    }));
                    return;
                }
                if (error instanceof KeyPassphraseVaultRequestedError) {
                    set((state) => ({
                        connections: markConnectionStatus(state.connections, id, 'disconnected'),
                    }));
                    const target = get().connections.find(
                        (connection) => connection.id === error.connectionId,
                    );
                    if (!target || target.privateKeyPath !== error.keyPath) {
                        clearVaultRequestedPassphrase(error.connectionId, error.keyPath);
                        get().showToast(
                            'error',
                            'The private-key host changed before it could be saved to Vault.',
                        );
                        return;
                    }

                    const unlocked = await useVaultStore.getState().requestUnlock();
                    if (await finishCancelledConnect()) {
                        clearVaultRequestedPassphrase(error.connectionId, error.keyPath);
                        return;
                    }
                    if (!unlocked) {
                        clearVaultRequestedPassphrase(error.connectionId, error.keyPath);
                        if (isVaultInUseError(useVaultStore.getState().error)) {
                            get().showToast('error', VAULT_IN_USE_USER_MESSAGE, 8000);
                        }
                        return;
                    }

                    let createdVaultItemId: string | null = null;
                    try {
                        const status = await vaultIpc.status();
                        if (status.status === 'unlocked') {
                            useVaultStore.setState({ status });
                        }
                        if (status.status !== 'unlocked' || !status.vaultId) {
                            throw new Error('Vault must be unlocked to store this private key.');
                        }
                        const vaultId = status.vaultId;
                        const [privateKey, existingItems] = await Promise.all([
                            readLocalKeyFileIpc(error.keyPath),
                            vaultIpc.itemList(),
                        ]);
                        if (await finishCancelledConnect()) {
                            clearVaultRequestedPassphrase(error.connectionId, error.keyPath);
                            return;
                        }
                        const baseLabel = buildDefaultKeyVaultLabel(target);
                        const label = buildUniqueVaultLabel(
                            baseLabel,
                            existingItems.map((item) => item.label),
                        );
                        const passphrase = consumeVaultRequestedPassphrase(
                            error.connectionId,
                            error.keyPath,
                        );
                        if (!passphrase) {
                            throw new Error(
                                'The private-key passphrase expired before it could be saved to Vault. Try connecting again.',
                            );
                        }
                        const item = await vaultIpc.itemCreate(label, 'ssh-private-key', {
                            privateKey,
                            passphrase,
                        });
                        createdVaultItemId = item.id;
                        await get().editConnection({
                            ...target,
                            status: 'disconnected',
                            password: undefined,
                            privateKeyPath: undefined,
                            authRef: {
                                vaultId,
                                credentialId: item.logicalId,
                                itemId: item.id,
                                itemKind: 'ssh-private-key',
                                purpose: 'ssh-auth',
                            },
                        });
                        try {
                            await useVaultStore.getState().refreshItems();
                        } catch {
                            // The credential and host are already saved; the Vault list can refresh later.
                        }
                        get().showToast('success', `Saved "${label}" to Vault. Connecting...`);
                        if (await finishCancelledConnect()) {
                            return;
                        }
                        return retryAfterUnlock();
                    } catch (vaultError: unknown) {
                        clearVaultRequestedPassphrase(error.connectionId, error.keyPath);
                        if (createdVaultItemId) {
                            try {
                                await vaultIpc.itemDelete(createdVaultItemId);
                            } catch {
                                get().showToast(
                                    'error',
                                    'Vault conversion failed and its temporary item could not be removed. Delete it from Vault manually.',
                                );
                            }
                        }
                        get().showToast(
                            'error',
                            `Could not save this key to Vault: ${vaultError instanceof Error ? vaultError.message : String(vaultError)}`,
                            8000,
                        );
                    }
                    return;
                }
                const message = connectionErrorMessage(error);
                if (!skipVaultPrompt && isVaultAccessError(message)) {
                    const unlocked = await useVaultStore.getState().requestUnlock();
                    if (shouldScheduleUnlockRetry(unlocked, cancelledConnectAttempts, attemptId)) {
                        return retryAfterUnlock();
                    }
                    set((state) => ({
                        connections: markConnectionStatus(state.connections, id, 'disconnected'),
                    }));
                    return;
                }
                console.error('Connection failed:', message);
                if (id !== 'local') {
                    trackConnectFailure();
                }
                get().showToast('error', `Connection failed: ${message}`, 10000);
                // Only update to error state if not already in error to prevent loops
                set((state) => {
                    const nextConnections = markConnectionErrorIfNeeded(
                        state.connections,
                        id,
                        message,
                    );
                    if (nextConnections === state.connections) {
                        return state;
                    }
                    return { connections: nextConnections };
                });
            } finally {
                signal?.removeEventListener('abort', cancelOwnedAttempt);
                if (cancellation) {
                    await cancellation;
                }
                await finishCancelledConnect(true);
                if (activeConnectAttempts.get(id) === attemptId) {
                    activeConnectAttempts.delete(id);
                }
            }
        };
        return runSerializedConnectOp(id, async () => {
            let skipVaultPrompt = options?.skipVaultPrompt ?? false;
            // A scoped request may have waited behind a connection established by another caller.
            while (!signal?.aborted) {
                if (
                    signal &&
                    get().connections.some((host) => host.id === id && host.status === 'connected')
                ) {
                    return;
                }
                if (!(await connectOnce(skipVaultPrompt))) {
                    return;
                }
                skipVaultPrompt = true;
            }
        });
    },

    cancelConnect: async (id) => {
        if (id === 'local') {
            return;
        }
        cancelNetworkPrompts(id);

        const attemptId = activeConnectAttempts.get(id);
        recordConnectCancellation({
            connectionId: id,
            activeAttemptId: attemptId,
            hasQueuedConnect: hasQueuedSerializedConnectOp(id),
            hasSerializedConnect: hasSerializedConnectOp(id),
            pending: pendingConnectCancellations,
            cancelledAttempts: cancelledConnectAttempts,
        });
        markConnectionBackendOffline(id);
        snapshotActiveTunnelsForReconnect(id, get().tunnels[id] || []);
        get().markAllTunnelsStoppedForConnection(id);
        set((state) => ({
            connections: markConnectionStatus(state.connections, id, 'disconnected'),
        }));

        try {
            await cancelConnectIpc(id, attemptId);
        } catch (error) {
            console.error('Failed to cancel connection backend state:', error);
        }
    },

    handleTransportLost: async (id) => {
        return runSerializedConnectionOp(id, async () => {
            markConnectionBackendOffline(id);

            try {
                await get().loadTunnels(id);
                snapshotActiveTunnelsForReconnect(id, get().tunnels[id] || []);
            } catch (err) {
                console.error('[TUNNEL] Failed to snapshot tunnels on transport lost:', err);
            }

            try {
                await transportLostIpc(id);
            } catch (error) {
                console.error('Failed to mark transport lost on backend:', error);
            }

            const tabs = get().terminals[id] || [];
            if (id !== 'local' && tabs.length > 0) {
                set((state) => ({
                    connections: markConnectionStatus(state.connections, id, 'disconnected'),
                    terminals: {
                        ...state.terminals,
                        [id]: tabs.map((t) => ({ ...t, pendingRestore: true })),
                    },
                }));
            } else {
                set((state) => ({
                    connections: markConnectionStatus(state.connections, id, 'disconnected'),
                }));
            }

            await get().reconcileTunnelsForConnection(id);
        });
    },

    disconnect: async (id) => {
        return runSerializedConnectionOp(id, async () => {
            markConnectionBackendOffline(id);

            try {
                await get().loadTunnels(id);
                snapshotActiveTunnelsForReconnect(id, get().tunnels[id] || []);
            } catch (err) {
                console.error('[TUNNEL] Failed to snapshot tunnels before disconnect:', err);
            }

            try {
                await disconnectIpc(id);
            } catch (error) {
                console.error('Failed to disconnect backend:', error);
            } finally {
                // Suspend PTYs but keep xterm scrollback/tabs — avoids WebGL teardown blank screens.
                suspendAllTerminalsForConnection(get().terminals[id]);
                get().markAllTunnelsStoppedForConnection(id);
            }

            // Preserve pendingRestore metadata on SSH tabs so reconnect can respawn PTY without losing tab list (roadmap 5.9)
            // (moved out of finally so return does not suppress prior exceptions)
            if (id !== 'local') {
                const tabs = get().terminals[id] || [];
                if (tabs.length > 0) {
                    set((state) => ({
                        connections: markConnectionStatus(state.connections, id, 'disconnected'),
                        terminals: {
                            ...state.terminals,
                            [id]: tabs.map((t) => ({ ...t, pendingRestore: true })),
                        },
                    }));
                    return; // avoid double set
                }
            }

            set((state) => ({
                connections: markConnectionStatus(state.connections, id, 'disconnected'),
            }));
        });
    },

    /** Open a valid host/local workspace and count explicit host-audit access, including reuse. */
    openTab: (connectionId, startView: CoreTabView = 'terminal') => {
        let connectAfterOpen: string | null = null;

        set((state) => {
            if (connectionId === LOCAL_TERMINAL_CONNECTION_ID) {
                return {
                    ...createLocalTerminalTabState(state.tabs),
                    lastRealConnectionId: LOCAL_TERMINAL_CONNECTION_ID,
                    showWelcomeScreen: false,
                };
            }

            const conn = state.connections.find((c) => c.id === connectionId);
            if (!conn) {
                console.warn('[connectionSlice] openTab: missing connection', {
                    connectionId,
                    connectionCount: state.connections.length,
                });
                return state;
            }

            if (shouldAutoConnectOnOpenTab(state.connections, conn)) {
                connectAfterOpen = conn.id;
            }

            const existingTab = findConnectionTab(state.tabs, conn.id);

            if (existingTab) {
                return {
                    ...activateExistingConnectionTab(state.tabs, existingTab, startView),
                    lastRealConnectionId: conn.id,
                    showWelcomeScreen: false,
                };
            }

            const showHostAddressesInLists =
                get().settings.privacy?.showHostAddressesInLists ??
                DEFAULT_SHOW_HOST_ADDRESSES_IN_LISTS;
            return {
                ...createConnectionTabState(state.tabs, conn, startView, {
                    showHostAddressesInLists,
                }),
                lastRealConnectionId: conn.id,
                showWelcomeScreen: false,
            };
        });

        if (
            startView === 'security' &&
            get().connections.some((connection) => connection.id === connectionId)
        ) {
            track('security_audit');
        }

        // Explicitly opening Local Terminal bootstraps its first shell.
        // Existing shells, including hidden and docked shells, retain their owners.
        if (connectionId === LOCAL_TERMINAL_CONNECTION_ID) {
            get().ensureTerminal(connectionId);
        }

        if (connectAfterOpen) {
            void get().connect(connectAfterOpen);
        }

        // Dirty-checked in sessionSlice — redundant calls are harmless.
        get().saveSession();
    },

    /** Open or reuse a saved VNC viewer; count each valid explicit open once, before connecting. */
    openVncTab: (profileId, options) => {
        const state = get();
        const profile = state.settings.vncProfiles?.find((item) => item.id === profileId);
        if (!profile) {
            return;
        }
        track('vnc');
        const { host, port, credentialId, ssh, tlsUsername } = profile;
        const request = options?.connect
            ? { host, port, credentialId, ...(ssh && { ssh }), ...(tlsUsername && { tlsUsername }) }
            : undefined;
        const existing = state.tabs.find(
            (tab) => tab.type === 'vnc' && tab.vncProfileId === profileId,
        );
        if (existing) {
            if (request) {
                set({
                    tabs: state.tabs.map((tab) =>
                        tab === existing ? { ...tab, vncConnectRequest: request } : tab,
                    ),
                });
            }
            state.activateTab(existing.id);
            return;
        }
        const tab: Tab = {
            id: crypto.randomUUID(),
            type: 'vnc',
            title: profile.name,
            vncProfileId: profileId,
            ...(request && { vncConnectRequest: request }),
            view: 'vnc',
        };
        set({
            tabs: [...state.tabs, tab],
            activeTabId: tab.id,
            activeConnectionId: null,
            showWelcomeScreen: false,
        });
        void get().saveSession();
    },

    /** Consume the active tab's request once, after verifying its saved connection inputs. */
    takeVncConnectRequest: (tabId, target) => {
        const state = get();
        const tab = state.tabs.find((item) => item.id === tabId && item.type === 'vnc');
        if (
            state.activeTabId !== tabId ||
            tab?.vncProfileId !== target.id ||
            !tab.vncConnectRequest
        ) {
            return false;
        }
        const { vncConnectRequest: request, ...updatedTab } = tab;
        const profile = state.settings.vncProfiles?.find((item) => item.id === target.id);
        /** Match the captured endpoint and credential without tying display settings to a connection request. */
        const matchesRequest = (candidate: VncProfile | undefined) =>
            candidate?.host === request.host &&
            vncDestinationKey(candidate) === vncDestinationKey(request) &&
            candidate.credentialId === request.credentialId;
        const stillSaved = matchesRequest(profile);
        if (stillSaved && !matchesRequest(target)) {
            // A save can publish before the viewer commits the new profile props.
            return false;
        }
        set({
            tabs: state.tabs.map((item) => (item === tab ? updatedTab : item)),
        });
        return stillSaved;
    },

    /** Open or reuse a saved Serial console; count each valid explicit open once, before connecting. */
    openSerialTab: (profileId, options) => {
        const state = get();
        const profile = state.settings.serialProfiles?.find((item) => item.id === profileId);
        if (!profile) {
            return;
        }
        track('serial');
        const request = options?.connect
            ? {
                  portId: profile.portId,
                  settings: { ...profile.settings },
                  lineEnding: profile.lineEnding,
              }
            : undefined;
        const existing = state.tabs.find(
            (tab) => tab.type === 'serial' && tab.serialProfileId === profileId,
        );
        if (existing) {
            if (request) {
                set({
                    tabs: state.tabs.map((tab) =>
                        tab === existing ? { ...tab, serialConnectRequest: request } : tab,
                    ),
                });
            }
            state.activateTab(existing.id);
            return;
        }
        const tab: Tab = {
            id: crypto.randomUUID(),
            type: 'serial',
            title: profile.name,
            serialProfileId: profileId,
            ...(request && { serialConnectRequest: request }),
            view: 'serial',
        };
        set({
            tabs: [...state.tabs, tab],
            activeTabId: tab.id,
            activeConnectionId: null,
            showWelcomeScreen: false,
        });
        void get().saveSession();
    },

    /** Consume an active explicit open once; changed hardware inputs invalidate stale requests. */
    takeSerialConnectRequest: (tabId, target) => {
        const state = get();
        const tab = state.tabs.find((item) => item.id === tabId && item.type === 'serial');
        if (
            state.activeTabId !== tabId ||
            tab?.serialProfileId !== target.id ||
            !tab.serialConnectRequest
        ) {
            return false;
        }
        const { serialConnectRequest: request, ...updatedTab } = tab;
        const profile = state.settings.serialProfiles?.find((item) => item.id === target.id);
        const stillSaved = sameSerialConnectionInputs(profile, request);
        if (stillSaved && !sameSerialConnectionInputs(target, request)) {
            // Wait for the component to commit the newly saved inputs before starting hardware.
            return false;
        }
        set({ tabs: state.tabs.map((item) => (item === tab ? updatedTab : item)) });
        return stillSaved;
    },

    openPortForwardingTab: () => {
        set((state) => {
            return {
                ...ensureSingleTabByType(state.tabs, 'port-forwarding', () => ({
                    id: crypto.randomUUID(),
                    type: 'port-forwarding',
                    title: 'Port Forwarding',
                    view: 'port-forwarding',
                })),
                showWelcomeScreen: false,
            };
        });
        track('tunnels');
        // Dirty-checked in sessionSlice — redundant calls are harmless.
        get().saveSession();
    },

    /** Open or reuse the offline audit library and count one explicit feature access. */
    openSecurityAuditsTab: () => {
        get().setGlobalSidebarSection(null);
        set((state) => ({
            ...ensureSingleTabByType(state.tabs, 'security-audits', () => ({
                id: crypto.randomUUID(),
                type: 'security-audits',
                title: builtinWorkspaceViewLabel('security'),
                view: 'security',
            })),
            showWelcomeScreen: false,
        }));
        track('security_audit');
        get().saveSession();
    },

    openPublicUrlsTab: () => {
        set((state) => {
            return {
                ...ensureSingleTabByType(state.tabs, 'public-urls', () => ({
                    id: crypto.randomUUID(),
                    type: 'public-urls',
                    title: 'Public URLs',
                    view: 'terminal',
                })),
                showWelcomeScreen: false,
            };
        });
        track('public_urls');
        get().saveSession();
    },

    openReleaseNotesTab: () => {
        set((state) => {
            return {
                ...ensureSingleTabByType(state.tabs, 'release-notes', () => ({
                    id: crypto.randomUUID(),
                    type: 'release-notes',
                    title: "What's New",
                    view: 'terminal', // placeholder, not used for this type
                })),
                showWelcomeScreen: false,
            };
        });
        // Dirty-checked in sessionSlice — redundant calls are harmless.
        get().saveSession();
    },

    openSettingsJsonTab: () => {
        set((state) => {
            // Reuse a single settings.json workspace tab instance.
            return {
                ...ensureSingleTabByType(state.tabs, 'settings', () => ({
                    id: crypto.randomUUID(),
                    type: 'settings',
                    title: 'settings.json',
                    view: 'terminal',
                })),
                showWelcomeScreen: false,
            };
        });
        get().saveSession();
    },

    openVaultTab: (profileId = DEFAULT_VAULT_PROFILE_ID) => {
        set((state) => {
            return {
                ...ensureVaultTabState(state.tabs, profileId),
                showWelcomeScreen: false,
            };
        });
        track('vault');
        get().saveSession();
    },

    openSyncBackupTab: () => {
        set((state) => ({
            ...ensureSyncBackupTabState(state.tabs),
            showWelcomeScreen: false,
        }));
        get().saveSession();
    },

    openSnippetsTab: () => {
        set((state) => {
            return { ...ensureGlobalSnippetsTab(state.tabs), showWelcomeScreen: false };
        });
        track('snippets');
        // Dirty-checked in sessionSlice — redundant calls are harmless.
        get().saveSession();
    },

    closeTab: (tabId) => {
        const state = get();
        const tab = state.tabs.find((t) => t.id === tabId);
        const connectionId = tab?.connectionId;
        if (
            connectionId &&
            Object.values(state.paneLayouts[connectionId] ?? {}).some((layout) =>
                isPaneLayoutCloseBlocked(connectionId, layout),
            )
        ) {
            get().showToast('warning', 'Close the unsaved editor before closing this tab.');
            return;
        }

        const preActions = getCloseTabPreActions(tab, state.tabs, state.connections);
        if (preActions.disconnectConnectionId) {
            get().disconnect(preActions.disconnectConnectionId);
        }
        if (preActions.cancelConnectConnectionId) {
            get().cancelConnect(preActions.cancelConnectConnectionId);
        }
        if (preActions.clearLocalTerminals) {
            get().clearTerminals('local');
        }

        set((state) => {
            const next = reduceTabCloseState(state.tabs, state.activeTabId, tabId);
            return {
                ...next,
                showWelcomeScreen: next.tabs.length === 0 || next.activeTabId === null,
            };
        });
        // Dirty-checked in sessionSlice — redundant calls are harmless.
        get().saveSession();
    },

    activateTab: (tabId) => {
        let didActivate = false;
        set((state) => {
            const tab = state.tabs.find((t) => t.id === tabId);
            if (!tab) {
                return state;
            }
            didActivate = true;
            const newConnId = tab.connectionId || null;
            const isReal = newConnId !== null && newConnId !== GLOBAL_SNIPPETS_CONNECTION_ID;

            // Tab bar switch only focuses UI. Do not auto-connect restored/disconnected
            // hosts — that requires explicit openTab (sidebar) or Reconnect.
            return {
                activeTabId: tabId,
                activeConnectionId: newConnId,
                showWelcomeScreen: false,
                ...(isReal && { lastRealConnectionId: newConnId }),
            };
        });
        if (!didActivate) {
            return;
        }
        scheduleSaveSession(() => get().saveSession());
    },

    goHome: () => {
        set({ activeTabId: null, activeConnectionId: null, showWelcomeScreen: true });
        get().saveSession();
    },

    /** Select an existing view; recovery may suppress usage while explicit access keeps its default. */
    setTabView: (tabId, view, options) => {
        if (!get().tabs.some((tab) => tab.id === tabId)) {
            return;
        }
        set((state) => {
            const scope = state.tabs.find((tab) => tab.id === tabId)?.connectionId;
            return {
                tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, view } : t)),
                ...(scope &&
                    state.workspaceDockFocus?.[scope] && {
                        workspaceDockFocus: { ...state.workspaceDockFocus, [scope]: null },
                    }),
            };
        });
        const feature = usageFeatureForTabView(view);
        if (feature && options?.trackUsage !== false) {
            track(feature);
        }
    },

    addFolder: (name, tags) => {
        set((state) => {
            const next = addFolderToState(state, name, tags);
            if (next.folders === state.folders) {
                return state;
            }
            saveToMain(state.connections, next.folders);
            return { folders: next.folders };
        });
    },

    deleteFolder: (name) => {
        // Simplified Logic: Just remove for now, full recursive logic is huge to copy-paste blindly.
        // We should really try to preserve that logic if possible.
        // Implementation note: The original deleteFolder logic was complex.
        // I will copy the simple removal for now to ensure structural integrity,
        // then we can refine the recursive move logic.
        /* 
           Original Context logic was handling sub-folders and moving connections up.
           For this migration step, let's implement basic deletion to pass Typescript.
        */
        set((state) => {
            const next = deleteFolderFromState(state, name);
            saveToMain(next.connections, next.folders);
            return { folders: next.folders, connections: next.connections };
        });
    },

    renameFolder: (oldName, newName, newTags) => {
        set((state) => {
            const next = renameFolderInState(state, oldName, newName, newTags);

            saveToMain(next.connections, next.folders);
            return { folders: next.folders, connections: next.connections };
        });
    },

    updateConnectionFolder: (connectionId, folderName) => {
        set((state) => {
            const next = updateConnectionFolderInState(state, connectionId, folderName);
            saveToMain(next.connections, next.folders);
            return { connections: next.connections, folders: next.folders };
        });
    },

    reorderTabs: (oldIndex, newIndex) => {
        const tabs = get().tabs;
        if (!Number.isInteger(oldIndex) || !Number.isInteger(newIndex)) {
            return;
        }
        const source = tabs[oldIndex];
        const target = tabs[newIndex];
        if (source && target) {
            get().reorderWorkspaceTab(source.id, target.id);
        }
    },

    reorderWorkspaceTab: (sourceId, targetId) => {
        if (!get().sessionLoaded || get().isRestoring || get().sessionPersistenceBlocked) {
            return;
        }
        try {
            assertSupportedMainTabPresentations(get().tabs);
        } catch {
            void get().saveSession();
            return;
        }
        set((state) => {
            const tabs = reorderMainTabsById(state.tabs, sourceId, targetId);
            return tabs === state.tabs ? state : { tabs };
        });
        // Dirty-checked in sessionSlice — redundant calls are harmless.
        get().saveSession();
    },

    setTabPinned: (tabId, pinned) =>
        get().updateTabPresentation(tabId, { type: 'set-pinned', pinned }),

    updateTabPresentation: (tabId, action) => {
        const state = get();
        if (!state.sessionLoaded || state.isRestoring || state.sessionPersistenceBlocked) {
            return false;
        }
        try {
            assertSupportedMainTabPresentations(state.tabs);
        } catch {
            void get().saveSession();
            return false;
        }
        const target = state.tabs.find((tab) => tab.id === tabId);
        if (!target || state.tabs.filter((tab) => tab.id === tabId).length !== 1) {
            return false;
        }
        const result = changeMainTabPresentation(target.presentation, action);
        if (!result.ok) {
            return false;
        }
        if (!result.changed) {
            return true;
        }
        const tabs = state.tabs.map<Tab>((tab) => {
            if (tab !== target) {
                return tab;
            }
            if (result.value) {
                return { ...tab, presentation: result.value };
            }
            const { presentation: _presentation, ...undecorated } = tab;
            return undecorated;
        });
        set({ tabs: stablePinnedMainTabs(tabs) });
        void get().saveSession();
        return true;
    },

    setTabDisplayAlias: (tabId, alias) => {
        const state = get();
        if (!state.sessionLoaded || state.isRestoring || state.sessionPersistenceBlocked) {
            return false;
        }
        try {
            assertSupportedMainTabPresentations(state.tabs);
        } catch {
            void get().saveSession();
            return false;
        }
        const target = state.tabs.find((tab) => tab.id === tabId);
        if (!target || state.tabs.filter((tab) => tab.id === tabId).length !== 1) {
            return false;
        }
        const displayAlias = normalizeDisplayAlias(alias);
        if (target.displayAlias === displayAlias) {
            return true;
        }
        set({ tabs: state.tabs.map((tab) => (tab === target ? { ...tab, displayAlias } : tab)) });
        void get().saveSession();
        return true;
    },

    /** Restore pane inventory and view selection before any transport can open. */
    restoreTabState: (
        snapshots,
        activeTabId,
        activeConnectionId,
        showWelcomeScreen = false,
        knownConnectionIds = new Set(get().connections.map((connection) => connection.id)),
    ) => {
        assertSupportedMainTabPresentations(snapshots);
        set((state) => {
            const seen = new Set<string>();
            const seenVncProfiles = new Set<string>();
            const seenSerialProfiles = new Set<string>();
            const vncProfiles = new Map(
                state.settings?.vncProfiles?.map((profile) => [profile.id, profile]),
            );
            const serialProfiles = new Map(
                state.settings?.serialProfiles?.map((profile) => [profile.id, profile]),
            );
            const tabs: Tab[] = stablePinnedMainTabs(
                snapshots
                    .filter((s) => s && typeof s.id === 'string' && s.id.trim())
                    .filter((s) => RESTORABLE_TAB_TYPES.has(s.tabType))
                    .filter((s) => {
                        // Drop connection tabs whose connection was deleted.
                        // 'local' is always valid — it is not in the connections array.
                        if (s.tabType === 'connection') {
                            return (
                                s.connectionId === 'local' ||
                                (typeof s.connectionId === 'string' &&
                                    knownConnectionIds.has(s.connectionId))
                            );
                        }
                        if (s.tabType === 'vnc') {
                            return (
                                typeof s.vncProfileId === 'string' &&
                                vncProfiles.has(s.vncProfileId)
                            );
                        }
                        if (s.tabType === 'serial') {
                            return (
                                typeof s.serialProfileId === 'string' &&
                                serialProfiles.has(s.serialProfileId)
                            );
                        }
                        return true;
                    })
                    .filter((s) => {
                        if (seen.has(s.id)) {
                            return false;
                        }
                        if (s.tabType === 'vnc' && s.vncProfileId) {
                            if (seenVncProfiles.has(s.vncProfileId)) {
                                return false;
                            }
                            seenVncProfiles.add(s.vncProfileId);
                        }
                        if (s.tabType === 'serial' && s.serialProfileId) {
                            if (seenSerialProfiles.has(s.serialProfileId)) {
                                return false;
                            }
                            seenSerialProfiles.add(s.serialProfileId);
                        }
                        seen.add(s.id);
                        return true;
                    })
                    .map((s) => {
                        const parsed = parseMainTabPresentation(s.presentation);
                        const presentation = parsed.ok ? parsed.value : undefined;
                        const isLegacySnippetsTab = s.tabType === 'snippets';
                        const isPluginView =
                            typeof s.view === 'string' && s.view.startsWith('plugin:');
                        const scope =
                            s.connectionId === LOCAL_TERMINAL_CONNECTION_ID ? 'local' : 'remote';
                        const isBuiltinFeature =
                            isSplitFeatureId(s.view) && canOpenFeatureInWorkspace(s.view, scope);
                        const view: Tab['view'] =
                            s.tabType === 'serial'
                                ? 'serial'
                                : isLegacySnippetsTab
                                  ? 'snippets'
                                  : isBuiltinFeature || isPluginView
                                    ? (s.view as Tab['view'])
                                    : 'terminal';
                        return {
                            id: s.id,
                            type: isLegacySnippetsTab ? 'connection' : (s.tabType as Tab['type']),
                            title:
                                s.tabType === 'vnc'
                                    ? (vncProfiles.get(s.vncProfileId ?? '')?.name ?? s.title)
                                    : s.tabType === 'serial'
                                      ? (serialProfiles.get(s.serialProfileId ?? '')?.name ??
                                        s.title)
                                      : s.title,
                            displayAlias: normalizeDisplayAlias(s.displayAlias),
                            ...(presentation && { presentation }),
                            connectionId: isLegacySnippetsTab
                                ? GLOBAL_SNIPPETS_CONNECTION_ID
                                : s.tabType === 'security-audits' ||
                                    s.tabType === 'vnc' ||
                                    s.tabType === 'serial'
                                  ? undefined
                                  : s.connectionId,
                            ...(s.tabType === 'vnc' && { vncProfileId: s.vncProfileId }),
                            ...(s.tabType === 'serial' && { serialProfileId: s.serialProfileId }),
                            vaultProfileId:
                                s.tabType === 'vault'
                                    ? isVaultProfileId(s.vaultProfileId)
                                        ? s.vaultProfileId
                                        : DEFAULT_VAULT_PROFILE_ID
                                    : undefined,
                            view,
                        };
                    }),
            );

            if (tabs.length === 0) {
                return {
                    tabs: [],
                    activeTabId: null,
                    activeConnectionId: null,
                    showWelcomeScreen: true,
                };
            }

            const resolvedActiveId =
                activeTabId && seen.has(activeTabId) ? activeTabId : tabs[0].id;
            const resolvedTab = tabs.find((t) => t.id === resolvedActiveId);
            // Validate activeConnectionId against loaded connections before using as fallback.
            const activeConnectionIdValid =
                activeConnectionId === 'local' ||
                (activeConnectionId !== null && knownConnectionIds.has(activeConnectionId));
            const resolvedConnId =
                resolvedTab?.type === 'security-audits' ||
                resolvedTab?.type === 'vnc' ||
                resolvedTab?.type === 'serial'
                    ? null
                    : (resolvedTab?.connectionId ??
                      (activeConnectionIdValid ? activeConnectionId : null));

            // When the restored active tab is the global snippets tab (a pseudo-tab with
            // no real connection), fall back to the most recent real connection tab so
            // SnippetsManager has a valid target even before the user switches tabs.
            const lastConnectionTabIdFallback =
                [...tabs]
                    .reverse()
                    .find(
                        (t: Tab) =>
                            t.type === 'connection' &&
                            !!t.connectionId &&
                            t.connectionId !== GLOBAL_SNIPPETS_CONNECTION_ID,
                    )?.connectionId ?? null;
            const lastRealConnectionId =
                resolvedConnId !== null && resolvedConnId !== GLOBAL_SNIPPETS_CONNECTION_ID
                    ? resolvedConnId
                    : lastConnectionTabIdFallback;

            return showWelcomeScreen
                ? {
                      tabs,
                      activeTabId: null,
                      activeConnectionId: null,
                      lastRealConnectionId,
                      showWelcomeScreen: true,
                  }
                : {
                      tabs,
                      activeTabId: resolvedActiveId,
                      activeConnectionId: resolvedConnId,
                      lastRealConnectionId,
                      showWelcomeScreen: false,
                  };
        });
    },

    toggleFavorite: (connectionId) => {
        set((state) => {
            const newConns = state.connections.map((c) =>
                c.id === connectionId ? { ...c, isFavorite: !c.isFavorite } : c,
            );
            saveToMain(newConns, state.folders);
            return { connections: newConns };
        });
    },

    toggleConnectionFeature: (connectionId, feature) => {
        if (connectionId === 'local') {
            const current = get().settings.localTerm?.pinnedFeatures || [];
            const updated = current.includes(feature)
                ? current.filter((f) => f !== feature)
                : [...current, feature];
            // Use specific store method to sync pinned features to local terminal settings.
            void get()
                .updateLocalTermSettings({ pinnedFeatures: updated })
                .catch((error) => {
                    console.error('Failed to update local terminal pinned features:', error);
                    get().showToast(
                        'error',
                        `Failed to save pinned features: ${error instanceof Error ? error.message : String(error)}`,
                        5000,
                    );
                });
            return;
        }

        set((state) => {
            const newConns = state.connections.map((c) => {
                if (c.id !== connectionId) {
                    return c;
                }
                const current = c.pinnedFeatures || [];
                const updated = current.includes(feature)
                    ? current.filter((f) => f !== feature)
                    : [...current, feature];
                return { ...c, pinnedFeatures: updated };
            });
            saveToMain(newConns, state.folders);
            return { connections: newConns };
        });
    },
});

let pendingSave: Promise<void> = Promise.resolve();

/** Changing an auth identity invalidates cached remote-shell metadata just like changing the target. */
function hasRemoteTargetChanged(previous: Connection, next: Connection): boolean {
    return (
        previous.host !== next.host ||
        previous.port !== next.port ||
        previous.username !== next.username ||
        previous.jumpServerId !== next.jumpServerId ||
        previous.privateKeyPath !== next.privateKeyPath ||
        previous.certificatePath !== next.certificatePath ||
        previous.password !== next.password
    );
}

/** Serializes writes while allowing automatic metadata to resolve its snapshot at execution time. */
const queueConnectionSave = (
    snapshot: () => Pick<AppStore, 'connections' | 'folders'>,
): Promise<void> => {
    const save = pendingSave.then(() => {
        const { connections, folders } = snapshot();
        return saveConnectionsIpc(connections, folders);
    });
    pendingSave = save.catch((error) => {
        console.error('Failed to save connections:', connectionErrorMessage(error));
    });
    return save;
};

/** Preserves explicit user saves as the same captured snapshot used by their existing call sites. */
const saveToMain = (connections: Connection[], folders: Folder[]): Promise<void> =>
    queueConnectionSave(() => ({ connections, folders }));
