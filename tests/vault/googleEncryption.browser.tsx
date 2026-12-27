import { Provider as TooltipProvider } from '@radix-ui/react-tooltip';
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
import { useHostTheme } from '../../src/features/appearance/presentation/useHostTheme';
import {
    SYNC_STATUS_CHANGED_EVENT,
    type SyncCollectionSetupArgs,
    type SyncCollectionStatus,
    type SyncCollectionUnlockArgs,
    type SyncDomainPolicy,
    type SyncProviderStatus,
    syncIpc,
} from '../../src/vault/syncIpc';
import '../../src/index.css';
import '../uiOverlays.browser.css';

let collection: SyncCollectionStatus = {
    provider: 'google',
    configured: true,
    syncCollectionId: 'fixture-existing-collection',
    keyCached: true,
    hasRecoveryKey: true,
    rememberOnDevice: true,
    keyCacheTtlSecs: 43200,
};
const calls: Array<{ command: string; args: unknown }> = [];
let attempts = 0;
let recoveryAttempts = 0;
let unlockFailure: string | undefined;
let providerStatus: SyncProviderStatus = {
    provider: 'google',
    connected: true,
    email: 'fixture@example.test',
};
let completeReconnect: (() => void) | undefined;
let completeChange: (() => void) | undefined;
let completeForget: (() => void) | undefined;
let groupedFailure: string | undefined;
let holdGrouped = false;
let completeGrouped: (() => void) | undefined;
let groupedPolicies: SyncDomainPolicy[] = [];
window.addEventListener('fixture:grouped-options', (event) => {
    const options = (event as CustomEvent<{ failure?: string; hold?: boolean }>).detail;
    groupedFailure = options.failure;
    holdGrouped = options.hold ?? false;
});
window.addEventListener('fixture:complete-grouped', () => completeGrouped?.());
window.addEventListener('fixture:complete-change', () => completeChange?.());
window.addEventListener('fixture:complete-forget', () => completeForget?.());
window.addEventListener('fixture:complete-reconnect', () => completeReconnect?.());
window.addEventListener('fixture:authorization-expired', () => {
    providerStatus = {
        ...providerStatus,
        connected: false,
        lastErrorCode: 'oauth_reconnect_required',
        lastError: 'Google sign-in expired. Reconnect Google Drive.',
    };
    collection = {
        ...collection,
        keyCached: false,
        verificationErrorCode: 'oauth_reconnect_required',
        verificationError: providerStatus.lastError,
    };
    window.dispatchEvent(
        new CustomEvent(SYNC_STATUS_CHANGED_EVENT, {
            detail: { provider: 'google', status: providerStatus },
        }),
    );
});
window.addEventListener('fixture:unlock-failure', (event) => {
    unlockFailure = (event as CustomEvent<string | undefined>).detail;
});
window.addEventListener('fixture:expire-key', () => {
    collection = { ...collection, keyCached: false };
});
window.addEventListener('fixture:verification-failed', () => {
    collection = {
        ...collection,
        keyCached: false,
        verificationError:
            'Cannot verify the current Google encryption settings. HTTP status client error (403 Forbidden) while reading Google Drive encryption metadata.',
    };
    window.dispatchEvent(
        new CustomEvent(SYNC_STATUS_CHANGED_EVENT, { detail: { provider: 'google' } }),
    );
});
mockIPC(async (command, args) => {
    calls.push({ command, args });
    document.body.dataset.calls = JSON.stringify(calls);
    if (command === 'sync_status') {
        return providerStatus;
    }
    if (command === 'sync_disconnect') {
        providerStatus = { provider: 'google', connected: false };
        collection = {
            ...collection,
            keyCached: false,
            verificationError: undefined,
            verificationErrorCode: undefined,
        };
        throw '[LOCAL_DISCONNECT_ONLY] Disconnected locally, but Google-side access could not be revoked automatically.';
    }
    if (command === 'sync_connect') {
        return new Promise((resolve) => {
            completeReconnect = () => {
                providerStatus = {
                    provider: 'google',
                    connected: true,
                    email: 'fixture@example.test',
                };
                collection = {
                    ...collection,
                    keyCached: true,
                    verificationError: undefined,
                    verificationErrorCode: undefined,
                };
                resolve(providerStatus);
            };
        });
    }
    if (command === 'sync_collection_status') {
        return collection;
    }
    if (command === 'sync_domain_policies') {
        return { policies: groupedPolicies };
    }
    if (command === 'sync_domain_policy_set') {
        const policy = (args as { args: SyncDomainPolicy }).args;
        groupedPolicies = [
            ...groupedPolicies.filter((previous) => previous.domain !== policy.domain),
            policy,
        ];
        return { policies: groupedPolicies };
    }
    if (command === 'sync_hosts_upload') {
        return {
            domain: 'hosts',
            hostLogicalIds: ['fixture-host'],
            uploaded: 0,
            credentialsUploaded: 1,
            skipped: groupedFailure === 'hosts-skipped' ? 1 : 0,
            syncedAt: 10,
        };
    }
    if (command === 'sync_tunnels_upload' || command === 'sync_snippets_upload') {
        const domain = command === 'sync_tunnels_upload' ? 'tunnels' : 'snippets';
        if (groupedFailure === domain) {
            throw '[provider_http_failed] fixture grouped upload failure';
        }
        const result = { domain, uploaded: 1, skipped: 0, syncedAt: 11 };
        if (holdGrouped && domain === 'tunnels') {
            return new Promise((resolve) => {
                completeGrouped = () => resolve(result);
            });
        }
        return result;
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
        if (command === 'sync_collection_unlock' && unlockFailure) {
            throw unlockFailure;
        }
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

/** Exercise the compact page with real controls, theme application and observable action routing. */
function BackupLayoutFixture() {
    const [theme, setTheme] = useState<{
        theme: string;
        accentColor?: string;
        customTheme?: unknown;
    }>({ theme: 'dark' });
    const [status, setStatus] = useState(collection);
    const [connected, setConnected] = useState(true);
    const [busy, setBusy] = useState(false);
    const [enabled, setEnabled] = useState(true);
    const [policies, setPolicies] = useState<SyncDomainPolicy[]>([]);
    useHostTheme({ ...theme, globalFontFamily: '', globalFontSize: 14 }, false, idle);
    useEffect(() => {
        const chooseTheme = (event: Event) => setTheme((event as CustomEvent<typeof theme>).detail);
        const busyChanged = (event: Event) => setBusy((event as CustomEvent<boolean>).detail);
        const warning = () =>
            setStatus((previous) => ({
                ...previous,
                verificationError: 'Fixture Drive verification unavailable.',
            }));
        window.addEventListener('fixture:theme', chooseTheme);
        window.addEventListener('fixture:busy', busyChanged);
        window.addEventListener('fixture:layout-warning', warning);
        document.body.dataset.ready = 'true';
        return () => {
            window.removeEventListener('fixture:theme', chooseTheme);
            window.removeEventListener('fixture:busy', busyChanged);
            window.removeEventListener('fixture:layout-warning', warning);
        };
    }, []);
    /** Record real callback choices without invoking a native backup operation. */
    const record = (action: string, args?: unknown) => {
        document.body.dataset.layoutAction = JSON.stringify({ action, args });
    };
    return (
        <main
            className="mx-auto max-w-6xl space-y-4 bg-app-bg p-5 text-app-text"
            data-busy={busy}
        >
            <header className="flex items-start justify-between gap-3">
                <div>
                    <h1 className="text-lg font-semibold">Sync &amp; Backup</h1>
                    <p className="mt-1 text-xs text-app-muted">
                        Manual, encrypted backups to Google Drive.
                    </p>
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                >
                    Refresh
                </Button>
            </header>
            <VaultSyncCard
                {...idleDomainProps}
                googleSync={{
                    connected,
                    email: 'fixture@example.test',
                    domainStatuses: [{ domain: 'hosts', enabled: true, lastSync: 1730000000 }],
                }}
                googleCollection={status}
                isSyncing={false}
                isCollectionSecurityBusy={busy}
                hostsSyncEnabled={enabled}
                domainPolicies={policies}
                onSetDomainPolicyEnabled={(domain, enabled) => {
                    record(`policy-${domain}-${enabled}`);
                    setPolicies((previous) => [
                        ...previous.filter((policy) => policy.domain !== domain),
                        { domain, enabled, mode: 'manual' },
                    ]);
                }}
                onSetHostsSyncEnabled={setEnabled}
                onManageCredentials={() => record('credentials')}
                onDisconnect={() => {
                    record('disconnect');
                    setConnected(false);
                }}
                onConnect={() => setConnected(true)}
                onSyncHosts={() => record('hosts-upload')}
                onRestoreConnections={(args) => record('connections-restore', args)}
                onRestoreGlobalSnippets={() => record('global-restore')}
                onSyncSettings={() => record('settings-upload')}
                onUpload={(forceFull) => record('vault-upload', forceFull)}
                securityControls={
                    <GoogleEncryptionSecurityControls
                        collection={status}
                        connected={connected}
                        disabled={busy}
                        onPendingChange={setBusy}
                        onChanged={async (next) => setStatus(next)}
                        onLock={() => {
                            record('lock');
                            setStatus((previous) => ({ ...previous, keyCached: false }));
                        }}
                        onUnlock={() => {
                            record('unlock');
                            setStatus((previous) => ({ ...previous, keyCached: true }));
                        }}
                        onRegenerateRecoveryKey={() => record('recovery')}
                    />
                }
            />
            <GlobalConfirmDialog />
        </main>
    );
}

/** Exercise grouped admission, busy lifetime, policy persistence and partial failures through the real action hook. */
function GroupedUploadFixture() {
    const [feedback, setFeedback] = useState<Array<{ type: string; message: string }>>([]);
    const panel = useVaultPanelActions({
        connections: [],
        tabs: [],
        showToast: (type, message) => setFeedback((previous) => [...previous, { type, message }]),
        showConfirmDialog: async () => true,
        onLocked: idleAsync,
        onRefresh: idleAsync,
        onRefreshItems: idleAsync,
        onLoadConnections: idleAsync,
        onDisconnectConnection: idleAsync,
    });
    const { loadGoogleSync, loadGoogleCollection, loadDomainPolicies } = panel;
    useEffect(() => {
        void loadGoogleSync();
        void loadGoogleCollection();
        void loadDomainPolicies();
    }, [loadGoogleSync, loadGoogleCollection, loadDomainPolicies]);
    useEffect(() => {
        const run = () => {
            void panel.handleUploadConnections();
        };
        window.addEventListener('fixture:run-grouped', run);
        return () => window.removeEventListener('fixture:run-grouped', run);
    }, [panel.handleUploadConnections]);
    return (
        <main className="p-5 bg-app-bg text-app-text">
            <Button
                disabled={!panel.readiness.isProviderReady || panel.isUploadingConnections}
                onClick={() => void panel.handleUploadConnections()}
            >
                Run grouped upload
            </Button>
            <Button onClick={() => void panel.handleSetDomainPolicyEnabled('tunnels', false)}>
                Disable tunnel category
            </Button>
            <Button onClick={() => void panel.handleSyncGlobalSnippets()}>
                Upload global snippets
            </Button>
            <output data-testid="grouped-busy">{String(panel.isUploadingConnections)}</output>
            <output data-testid="grouped-feedback">{JSON.stringify(feedback)}</output>
            <output data-testid="grouped-policies">{JSON.stringify(panel.domainPolicies)}</output>
        </main>
    );
}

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
            <div data-testid="reconnect-card">
                <VaultSyncCard
                    {...idleDomainProps}
                    googleSync={panel.googleSync}
                    googleCollection={panel.googleCollection}
                    isSyncing={panel.isSyncing}
                    onConnect={() => void panel.handleGoogleConnect()}
                    onDisconnect={() => void panel.handleGoogleDisconnect()}
                />
            </div>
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
const layoutOnly = new URLSearchParams(window.location.search).has('layout');
const groupedOnly = new URLSearchParams(window.location.search).has('grouped');
if (!layoutOnly) {
    document.body.dataset.overlayGalleryTheme = 'dark';
}
createRoot(document.getElementById('root')!).render(
    <TooltipProvider delayDuration={120}>
        {groupedOnly ? (
            <GroupedUploadFixture />
        ) : layoutOnly ? (
            <BackupLayoutFixture />
        ) : (
            <Fixture />
        )}
    </TooltipProvider>,
);
