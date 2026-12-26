import { mockIPC } from '@tauri-apps/api/mocks';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { GoogleEncryptionSecurityControls } from '../../src/components/settings/tabs/vault/googleEncryption/GoogleEncryptionSecurityControls';
import { useVaultPanelActions } from '../../src/components/settings/tabs/vault/hooks/useVaultPanelActions';
import { SyncCollectionSetupModal } from '../../src/components/settings/tabs/vault/SyncCollectionSetupModal';
import { SyncCollectionUnlockModal } from '../../src/components/settings/tabs/vault/SyncCollectionUnlockModal';
import { VaultSyncCard } from '../../src/components/settings/tabs/vault/VaultSyncCard';
import { Button } from '../../src/components/ui/Button';
import { GlobalConfirmDialog } from '../../src/components/ui/GlobalConfirmDialog';
import { RecoveryKeyModal } from '../../src/components/vault/RecoveryKeyModal';
import {
    SYNC_STATUS_CHANGED_EVENT,
    type SyncCollectionSetupArgs,
    type SyncCollectionStatus,
    type SyncCollectionUnlockArgs,
    syncIpc,
} from '../../src/vault/syncIpc';
import '../../src/index.css';
import '../uiOverlays.browser.css';

let collection: SyncCollectionStatus = {
    provider: 'google',
    configured: true,
    keyCached: true,
    hasRecoveryKey: true,
    rememberOnDevice: true,
    keyCacheTtlSecs: 43200,
};
const calls: Array<{ command: string; args: unknown }> = [];
let attempts = 0;
let recoveryAttempts = 0;
let completeChange: (() => void) | undefined;
let completeForget: (() => void) | undefined;
window.addEventListener('fixture:complete-change', () => completeChange?.());
window.addEventListener('fixture:complete-forget', () => completeForget?.());
window.addEventListener('fixture:expire-key', () => {
    collection = { ...collection, keyCached: false };
});
mockIPC(async (command, args) => {
    calls.push({ command, args });
    document.body.dataset.calls = JSON.stringify(calls);
    if (command === 'sync_status') {
        return { provider: 'google', connected: true };
    }
    if (command === 'sync_collection_status') {
        return collection;
    }
    if (command === 'sync_collection_regenerate_recovery_key') {
        recoveryAttempts++;
        return recoveryAttempts === 1
            ? {
                  status: collection,
                  recoveryKey: 'fixture-uncertain-key',
                  incompleteRotation: {
                      code: 'sync_collection_recovery_rotation_inconsistent',
                      warning: 'Rotation incomplete. Save the new key and keep the previous one.',
                  },
              }
            : { status: collection, recoveryKey: 'fixture-confirmed-key' };
    }
    if (command === 'sync_collection_discover_remote') {
        return { collections: [] };
    }
    if (command === 'sync_collection_change_passphrase') {
        if (!collection.keyCached) {
            throw '[sync_collection_key_missing] Unlock Google encryption first.';
        }
        attempts++;
        if (attempts === 1) {
            throw '[sync_collection_passphrase_mismatch] Current backup passphrase did not unlock the backup.';
        }
        return new Promise((resolve) => {
            completeChange = () => resolve(collection);
        });
    }
    if (command === 'sync_collection_forget_key') {
        return new Promise((resolve) => {
            completeForget = () => {
                collection = { ...collection, keyCached: false, rememberOnDevice: false };
                resolve(collection);
            };
        });
    }
    if (command === 'sync_collection_unlock' || command === 'sync_collection_setup') {
        const input = (args as { args: SyncCollectionUnlockArgs }).args;
        collection = { ...collection, keyCached: true, rememberOnDevice: input.rememberOnDevice };
        return command === 'sync_collection_setup' ? { status: collection } : collection;
    }
    throw new Error(`Unexpected native command ${command}`);
});

/** Domain actions stay inert while their actual disabled behavior is exercised. */
const idle = () => {};
/** Keep unrelated native lifecycle callbacks inert in the recovery presentation fixture. */
const idleAsync = async () => {};
const idleDomainProps = {
    isSyncingVault: false,
    isRestoringVault: false,
    isSyncingHosts: false,
    isRestoringHosts: false,
    isPreviewingConnections: false,
    isRestoringConnections: false,
    isSyncingTunnels: false,
    isRestoringTunnels: false,
    isSyncingSnippets: false,
    isRestoringSnippets: false,
    isSyncingSettings: false,
    isRestoringSettings: false,
    hostsSyncEnabled: true,
    isUpdatingDomainPolicy: false,
    domainPolicies: [],
    isSettingUpCollection: false,
    isUnlockingCollection: false,
    isLockingCollection: false,
    isRegeneratingCollectionRecoveryKey: false,
    hasVaultConfigured: true,
    isVaultUnlocked: true,
    onConnect: idle,
    onDisconnect: idle,
    onSetupCollection: idle,
    onUnlockCollection: idle,
    onLockCollection: idle,
    onRegenerateCollectionRecoveryKey: idle,
    onUpload: idle,
    onDownload: idle,
    onSyncHosts: idle,
    onRestoreHosts: idle,
    onRestoreConnections: idle,
    onRestoreGlobalSnippets: idle,
    onSetHostsSyncEnabled: idle,
    onSetDomainPolicyEnabled: idle,
    onSyncTunnels: idle,
    onRestoreTunnels: idle,
    onSyncSnippets: idle,
    onRestoreSnippets: idle,
    onSyncSettings: idle,
    onRestoreSettings: idle,
};

/** Exercise the actual action hook and key display for incomplete and confirmed rotation results. */
function RecoveryFlowFixture() {
    const [toast, setToast] = useState<{ type: string; message: string } | null>(null);
    const panel = useVaultPanelActions({
        connections: [],
        tabs: [],
        showToast: (type, message) => setToast({ type, message }),
        showConfirmDialog: async () => true,
        onLocked: idleAsync,
        onRefresh: idleAsync,
        onRefreshItems: idleAsync,
        onLoadConnections: idleAsync,
        onDisconnectConnection: idleAsync,
    });
    return (
        <>
            <Button
                onClick={() => void panel.handleRegenerateGoogleCollectionRecoveryKey()}
                disabled={panel.isRegeneratingCollectionRecoveryKey}
            >
                Generate recovery result
            </Button>
            <output data-testid="recovery-feedback">{JSON.stringify(toast)}</output>
            <RecoveryKeyModal
                isOpen={panel.isRecoveryModalOpen}
                recoveryKey={panel.recoveryKey}
                onClose={panel.closeRecoveryModal}
                title={panel.recoveryKeyTitle}
                subtitle={panel.recoveryKeySubtitle}
                fileTitle={panel.recoveryKeyFileTitle}
                fileDescription={panel.recoveryKeyFileDescription}
                downloadFileName={panel.recoveryKeyDownloadFileName}
            />
        </>
    );
}

/** Mount real security controls against isolated native command responses, including a delayed mutation. */
function Fixture() {
    const [status, setStatus] = useState(collection);
    const [pending, setPending] = useState(false);
    const [unlock, setUnlock] = useState(false);
    const [setup, setSetup] = useState(false);
    const [oauthBusy, setOAuthBusy] = useState(false);
    useEffect(() => {
        const refreshStatus = () => {
            void syncIpc.collectionStatus('google').then(setStatus);
        };
        window.addEventListener(SYNC_STATUS_CHANGED_EVENT, refreshStatus);
        return () => window.removeEventListener(SYNC_STATUS_CHANGED_EVENT, refreshStatus);
    }, []);
    /** Refresh through the production IPC boundary after each successful security mutation. */
    const refresh = async () => setStatus(await syncIpc.collectionStatus('google'));
    /** Exercise the production unlock command with the form's exact native payload. */
    const submitUnlock = async (args: SyncCollectionUnlockArgs) => {
        setStatus(await syncIpc.collectionUnlock('google', args));
    };
    /** Exercise setup without creating a real backup or touching the OS keyring. */
    const submitSetup = async (args: SyncCollectionSetupArgs) => {
        setStatus((await syncIpc.collectionSetup('google', args)).status);
    };
    return (
        <main className="p-6 bg-app-panel text-app-text min-h-screen">
            <Button onClick={() => setOAuthBusy((value) => !value)}>Toggle OAuth busy</Button>
            <div data-testid="domain-card">
                <VaultSyncCard
                    {...idleDomainProps}
                    googleSync={{ connected: true }}
                    googleCollection={status}
                    isSyncing={oauthBusy}
                    isCollectionSecurityBusy={pending}
                />
            </div>
            <GoogleEncryptionSecurityControls
                collection={status}
                connected
                disabled={false}
                onChanged={refresh}
                onPendingChange={setPending}
            />
            <Button onClick={() => setUnlock(true)}>Open unlock prompt</Button>
            <Button onClick={() => setSetup(true)}>Open setup prompt</Button>
            <output data-testid="pending">{String(pending)}</output>
            <output data-testid="status">{JSON.stringify(status)}</output>
            <SyncCollectionUnlockModal
                isOpen={unlock}
                isSubmitting={false}
                hasRecoveryKey
                rememberOnDevice={status.rememberOnDevice}
                keyCacheTtlSecs={status.keyCacheTtlSecs}
                onClose={() => setUnlock(false)}
                onSubmit={submitUnlock}
            />
            <SyncCollectionSetupModal
                isOpen={setup}
                isSubmitting={false}
                hasLocalVaultConfigured={false}
                onClose={() => setSetup(false)}
                onSubmit={submitSetup}
            />
            <GlobalConfirmDialog />
            <RecoveryFlowFixture />
        </main>
    );
}
document.body.dataset.overlayGalleryTheme = 'dark';
createRoot(document.getElementById('root')!).render(<Fixture />);
