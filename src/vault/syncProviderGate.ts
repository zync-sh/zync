import { SYNC_RECONNECT_REQUIRED_CODE } from './syncError';
import type { SyncCollectionStatus, SyncProviderStatus } from './syncIpc';

/**
 * Pure readiness model for a sync provider.
 * Live state is owned by `useSyncReadinessStore` — do not re-derive
 * connected/configured/keyCached separately in UI modules.
 */
export interface ProviderReadiness {
    isConnected: boolean;
    isEncryptionConfigured: boolean;
    isEncryptionUnlocked: boolean;
    isProviderReady: boolean;
}

export type ProviderSyncAction = 'sync' | 'restore';

/** A terminal Google grant rejection needs interactive sign-in; transient failures retain their connection. */
export function requiresProviderReconnect(status: SyncProviderStatus | null | undefined): boolean {
    return (status?.lastErrorCode ?? status?.errorCode) === SYNC_RECONNECT_REQUIRED_CODE;
}

/** Derive availability while rejecting stale connected flags after a terminal authorization failure. */
export function getProviderReadiness(
    googleSync: SyncProviderStatus | null,
    googleCollection: SyncCollectionStatus | null,
): ProviderReadiness {
    const isConnected = Boolean(googleSync?.connected && !requiresProviderReconnect(googleSync));
    const isEncryptionConfigured = Boolean(googleCollection?.configured);
    const isEncryptionUnlocked = Boolean(googleCollection?.keyCached);
    return {
        isConnected,
        isEncryptionConfigured,
        isEncryptionUnlocked,
        isProviderReady: isConnected && isEncryptionConfigured && isEncryptionUnlocked,
    };
}

/** Explain the first readiness requirement without confusing provider sign-in with encryption unlock. */
export function getProviderGateReason(
    readiness: ProviderReadiness,
    options?: { isActionBlocked?: boolean },
): string | null {
    if (!readiness.isConnected) {
        return 'Connect Google Drive to enable Sync and Restore.';
    }
    if (!readiness.isEncryptionConfigured) {
        return 'Set up Google encryption to enable Sync and Restore.';
    }
    if (!readiness.isEncryptionUnlocked) {
        return 'Unlock Google encryption on this device to enable Sync and Restore.';
    }
    if (options?.isActionBlocked) {
        return 'Finish the current sync or Google encryption action first.';
    }
    return null;
}

/** Describe the missing provider prerequisite for a specific sync or restore action. */
export function getProviderActionBlockedMessage(
    readiness: ProviderReadiness,
    action: ProviderSyncAction,
    subject: string,
): string | null {
    if (!readiness.isConnected) {
        return `Connect Google Drive before ${action}ing ${subject}.`;
    }
    if (!readiness.isEncryptionConfigured) {
        return `Set up Google encryption before ${action}ing ${subject}.`;
    }
    if (!readiness.isEncryptionUnlocked) {
        return `Unlock Google encryption before ${action}ing ${subject}.`;
    }
    return null;
}

/** Present reconnect-required sessions as unavailable even when a stale OAuth snapshot says connected. */
export function getSyncEncryptionStateLabel(
    googleSync: SyncProviderStatus | null,
    googleCollection: SyncCollectionStatus | null,
): 'Connect provider first' | 'Not set up' | 'Locked' | 'Ready' {
    if (!googleSync?.connected || requiresProviderReconnect(googleSync)) {
        return 'Connect provider first';
    }
    if (!googleCollection?.configured) {
        return 'Not set up';
    }
    if (!googleCollection.keyCached) {
        return 'Locked';
    }
    return 'Ready';
}
