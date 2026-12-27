import { create } from 'zustand';

import { clearHostInventoryCache } from '../features/connections/domain/hostInventoryCache';
import { SYNC_RECONNECT_REQUIRED_CODE } from './syncError';
import {
    SYNC_STATUS_CHANGED_EVENT,
    type SyncCollectionStatus,
    type SyncProvider,
    type SyncProviderStatus,
    syncIpc,
} from './syncIpc';
import {
    getProviderReadiness,
    getSyncEncryptionStateLabel,
    type ProviderReadiness,
} from './syncProviderGate';
import { installSyncVerificationLifecycle } from './syncVerificationLifecycle';

/**
 * Single source of truth for provider OAuth + Google encryption readiness.
 *
 * Sync & Backup UI and All Hosts inventory both read from here so they cannot
 * diverge (e.g. Sync says "ready" while sidebar still says "Unlock…").
 *
 * Pure gate helpers live in `syncProviderGate.ts`; this store owns live state.
 */

export type SyncEncryptionLabel = ReturnType<typeof getSyncEncryptionStateLabel>;

const DEFAULT_PROVIDER: SyncProvider = 'google';

/** Monotonic token so out-of-order refresh() responses cannot clobber newer state. */
let refreshRequestSeq = 0;

/** Object identity distinguishes sign-in sessions even when the same account reconnects. */
export interface HostInventoryAccount {
    readonly key: string | undefined;
}

interface SyncReadinessState {
    provider: SyncProvider;
    /** Google Drive OAuth / connection status. */
    oauth: SyncProviderStatus | null;
    hostInventoryAccount: HostInventoryAccount | null;
    /** Collection encryption status (configured, keyCached, …). */
    collection: SyncCollectionStatus | null;
    isLoading: boolean;
    lastError?: string;

    /** Derived — always recomputed when oauth/collection change. */
    readiness: ProviderReadiness;
    encryptionLabel: SyncEncryptionLabel;

    refresh: (provider?: SyncProvider, forceVerification?: boolean) => Promise<void>;
    setOauth: (
        status:
            | SyncProviderStatus
            | null
            | ((prev: SyncProviderStatus | null) => SyncProviderStatus | null),
    ) => void;
    setCollection: (status: SyncCollectionStatus | null) => void;
    patchOauth: (patch: Partial<SyncProviderStatus>) => void;
}

function derive(
    oauth: SyncProviderStatus | null,
    collection: SyncCollectionStatus | null,
): Pick<SyncReadinessState, 'readiness' | 'encryptionLabel'> {
    return {
        readiness: getProviderReadiness(oauth, collection),
        encryptionLabel: getSyncEncryptionStateLabel(oauth, collection),
    };
}

/** Keep only the current account's cache, including across WebView reloads. */
function updateHostInventoryAccount(
    previous: SyncReadinessState,
    oauth: SyncProviderStatus | null,
): HostInventoryAccount | null {
    const active = previous.hostInventoryAccount;
    const key = oauth?.email?.trim().toLowerCase() || undefined;
    if (oauth?.connected && active && active.key === key) {
        return active;
    }
    if (oauth || previous.oauth) {
        clearHostInventoryCache(DEFAULT_PROVIDER, oauth?.connected ? key : undefined);
    }
    return oauth?.connected ? { key } : null;
}

export const useSyncReadinessStore = create<SyncReadinessState>((set, get) => ({
    provider: DEFAULT_PROVIDER,
    oauth: null,
    hostInventoryAccount: null,
    collection: null,
    isLoading: false,
    lastError: undefined,
    ...derive(null, null),

    setOauth: (statusOrUpdater) => {
        const previous = get();
        const next =
            typeof statusOrUpdater === 'function'
                ? statusOrUpdater(previous.oauth)
                : statusOrUpdater;
        const hostInventoryAccount = updateHostInventoryAccount(previous, next);
        // An older status read cannot restore an account superseded by an OAuth event.
        const identityChanged =
            previous.hostInventoryAccount !== hostInventoryAccount ||
            (previous.oauth === null && next?.connected === false);
        if (identityChanged) {
            refreshRequestSeq++;
        }
        set({
            oauth: next,
            hostInventoryAccount,
            ...(identityChanged ? { isLoading: false } : {}),
            ...derive(next, previous.collection),
        });
    },

    setCollection: (collection) => {
        set({
            collection,
            ...derive(get().oauth, collection),
        });
    },

    patchOauth: (patch) => {
        get().setOauth((prev) => ({ ...prev, connected: prev?.connected ?? false, ...patch }));
    },

    /** Refresh authoritative readiness and prevent cached unlock from surviving a failed online check. */
    refresh: async (provider = DEFAULT_PROVIDER, forceVerification = false) => {
        const token = ++refreshRequestSeq;
        set({ isLoading: true, lastError: undefined, provider });
        try {
            const [oauth, collection] = await Promise.all([
                syncIpc.status(provider),
                syncIpc.collectionStatus(provider, forceVerification),
            ]);
            // Discard stale responses if a newer refresh started meanwhile.
            if (token !== refreshRequestSeq) {
                return;
            }
            // The concurrent OAuth snapshot may precede the collection check that discovers invalid_grant.
            const currentOauth =
                collection.verificationErrorCode === SYNC_RECONNECT_REQUIRED_CODE
                    ? {
                          ...oauth,
                          connected: false,
                          errorCode: SYNC_RECONNECT_REQUIRED_CODE,
                          lastErrorCode: SYNC_RECONNECT_REQUIRED_CODE,
                          error: collection.verificationError,
                          lastError: collection.verificationError,
                      }
                    : oauth;
            set({
                oauth: currentOauth,
                hostInventoryAccount: updateHostInventoryAccount(get(), currentOauth),
                collection,
                isLoading: false,
                ...derive(currentOauth, collection),
            });
        } catch (error) {
            if (token !== refreshRequestSeq) {
                return;
            }
            const message = error instanceof Error ? error.message : String(error);
            const collection = get().collection;
            const blocked = collection
                ? { ...collection, keyCached: false, verificationError: message }
                : null;
            set({
                isLoading: false,
                lastError: message,
                collection: blocked,
                ...derive(get().oauth, blocked),
            });
        }
    },
}));

// ── Global event bridge (once) ──────────────────────────────────────────────

let listenerAttached = false;

/**
 * Keep readiness in sync when connect/disconnect/unlock/lock/setup fire
 * `notifySyncStatusChanged`. Safe to call multiple times.
 */
export function ensureSyncReadinessListener(): void {
    if (listenerAttached || typeof window === 'undefined') {
        return;
    }
    listenerAttached = true;

    if (typeof document !== 'undefined') {
        installSyncVerificationLifecycle({
            target: window,
            document,
            /** Local-only or unconfigured users need no background Drive requests. */
            shouldVerify: () => {
                const { oauth, collection } = useSyncReadinessStore.getState();
                return Boolean(oauth?.connected && collection?.configured);
            },
            /** Resume and periodic checks bypass the native verification lease. */
            refresh: () => useSyncReadinessStore.getState().refresh(DEFAULT_PROVIDER, true),
        });
    }

    window.addEventListener(SYNC_STATUS_CHANGED_EVENT, ((event: Event) => {
        const detail = (
            event as CustomEvent<{
                provider?: string;
                status?: SyncProviderStatus;
            }>
        ).detail;

        if (detail?.provider && detail.provider !== DEFAULT_PROVIDER) {
            return;
        }

        // Optimistic OAuth patch when the event carries a full provider status.
        if (detail?.status) {
            useSyncReadinessStore.getState().setOauth(detail.status);
        }

        // Always re-fetch collection + oauth so keyCached cannot go stale.
        void useSyncReadinessStore.getState().refresh(DEFAULT_PROVIDER);
    }) as EventListener);
}

/** Convenience selector hook pieces for consumers that only need readiness. */
export function selectSyncReadiness(state: SyncReadinessState): ProviderReadiness {
    return state.readiness;
}

export function selectIsProviderReady(state: SyncReadinessState): boolean {
    return state.readiness.isProviderReady;
}
