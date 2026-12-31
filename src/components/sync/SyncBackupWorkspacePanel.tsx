import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppStore } from '../../store/useAppStore';
import { useVaultStore } from '../../vault/useVaultStore';
import { GoogleEncryptionSecurityControls } from '../settings/tabs/vault/googleEncryption/GoogleEncryptionSecurityControls';
import { useVaultPanelActions } from '../settings/tabs/vault/hooks/useVaultPanelActions';
import { RestoreConflictModal } from '../settings/tabs/vault/RestoreConflictModal';
import { SyncCollectionSetupModal } from '../settings/tabs/vault/SyncCollectionSetupModal';
import { SyncCollectionUnlockModal } from '../settings/tabs/vault/SyncCollectionUnlockModal';
import { VaultSyncCard } from '../settings/tabs/vault/VaultSyncCard';
import { Button } from '../ui/Button';
import { RecoveryKeyModal } from '../vault/RecoveryKeyModal';

/** Coordinate vault access and sync controls in the backup workspace. */
export default function SyncBackupWorkspacePanel() {
    const { status, refresh, lock, refreshItems } = useVaultStore();
    const showToast = useAppStore((state) => state.showToast);
    const showConfirmDialog = useAppStore((state) => state.showConfirmDialog);
    const connections = useAppStore((state) => state.connections);
    const tabs = useAppStore((state) => state.tabs);
    const disconnectConnection = useAppStore((state) => state.disconnect);
    const loadConnections = useAppStore((state) => state.loadConnections);
    const openVaultTab = useAppStore((state) => state.openVaultTab);

    const [isSyncCollectionSetupOpen, setIsSyncCollectionSetupOpen] = useState(false);
    const [isSyncCollectionUnlockOpen, setIsSyncCollectionUnlockOpen] = useState(false);
    const [isCollectionSecurityBusy, setIsCollectionSecurityBusy] = useState(false);
    const isVaultUnlocked = status?.status === 'unlocked';
    const hasVaultConfigured = status?.status === 'locked' || status?.status === 'unlocked';

    const loadAllTunnels = useAppStore((state) => state.loadAllTunnels);
    const loadSnippets = useAppStore((state) => state.loadSnippets);
    const loadSettings = useAppStore((state) => state.loadSettings);

    const panel = useVaultPanelActions({
        connections,
        tabs,
        showToast,
        showConfirmDialog,
        onLocked: lock,
        onRefresh: refresh,
        onRefreshItems: refreshItems,
        onLoadConnections: loadConnections,
        onDisconnectConnection: disconnectConnection,
        onReloadTunnels: loadAllTunnels,
        onReloadSnippets: loadSnippets,
        onReloadSettings: loadSettings,
    });

    const { loadGoogleSync, loadGoogleCollection, loadDomainPolicies } = panel;

    useEffect(() => {
        void refresh().catch((error) => {
            console.warn('[Sync & Backup] Failed to refresh vault status:', error);
        });
        void loadGoogleSync();
        void loadGoogleCollection();
        void loadDomainPolicies();
    }, [refresh, loadGoogleSync, loadGoogleCollection, loadDomainPolicies]);

    return (
        <div className="h-full overflow-auto">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-5">
                <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <h1 className="text-lg font-semibold tracking-tight text-[var(--color-app-text)]">
                            Sync & Backup
                        </h1>
                        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--color-app-muted)]">
                            Manual, encrypted backups to Google Drive.
                        </p>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            void Promise.all([
                                refresh(),
                                loadGoogleSync(),
                                loadGoogleCollection(),
                                loadDomainPolicies(),
                            ]).catch((error) => {
                                console.warn('[Sync & Backup] Refresh failed:', error);
                            });
                        }}
                        className="gap-1.5 shrink-0"
                    >
                        <RefreshCw size={13} />
                        Refresh
                    </Button>
                </header>

                <VaultSyncCard
                    onManageCredentials={() => openVaultTab('local')}
                    securityControls={
                        <GoogleEncryptionSecurityControls
                            collection={panel.googleCollection}
                            connected={panel.readiness.isConnected}
                            disabled={
                                panel.isSyncing ||
                                panel.isSettingUpCollection ||
                                panel.isUnlockingCollection ||
                                panel.isLockingCollection ||
                                panel.isRegeneratingCollectionRecoveryKey ||
                                panel.isSyncingVault ||
                                panel.isRestoringVault ||
                                panel.isSyncingHosts ||
                                panel.isUploadingConnections ||
                                panel.isRestoringHosts ||
                                panel.isConnectionsRestoreBusy ||
                                panel.isPreviewingConnections ||
                                panel.isSyncingTunnels ||
                                panel.isRestoringTunnels ||
                                panel.isSyncingSnippets ||
                                panel.isRestoringSnippets ||
                                panel.isSyncingSettings ||
                                panel.isRestoringSettings ||
                                panel.isUpdatingDomainPolicy
                            }
                            onLock={panel.handleLockGoogleCollection}
                            onUnlock={() => setIsSyncCollectionUnlockOpen(true)}
                            onRegenerateRecoveryKey={
                                panel.handleRegenerateGoogleCollectionRecoveryKey
                            }
                            isLocking={panel.isLockingCollection}
                            isUnlocking={panel.isUnlockingCollection}
                            isRegeneratingRecoveryKey={panel.isRegeneratingCollectionRecoveryKey}
                            onChanged={panel.handleCollectionSecurityChanged}
                            onPendingChange={setIsCollectionSecurityBusy}
                        />
                    }
                    googleSync={panel.googleSync}
                    googleCollection={panel.googleCollection}
                    isSyncing={panel.isSyncing}
                    isSyncingVault={panel.isSyncingVault}
                    isRestoringVault={panel.isRestoringVault}
                    isSyncingHosts={panel.isSyncingHosts || panel.isUploadingConnections}
                    isRestoringHosts={panel.isRestoringHosts}
                    isPreviewingConnections={panel.isPreviewingConnections}
                    isRestoringConnections={panel.isConnectionsRestoreBusy}
                    isSyncingTunnels={panel.isSyncingTunnels}
                    isRestoringTunnels={panel.isRestoringTunnels}
                    isSyncingSnippets={panel.isSyncingSnippets}
                    isRestoringSnippets={panel.isRestoringSnippets}
                    isSyncingSettings={panel.isSyncingSettings}
                    isRestoringSettings={panel.isRestoringSettings}
                    hostsSyncEnabled={panel.hostsSyncEnabled}
                    isUpdatingDomainPolicy={panel.isUpdatingDomainPolicy}
                    domainPolicies={panel.domainPolicies}
                    isSettingUpCollection={panel.isSettingUpCollection}
                    isCollectionSecurityBusy={isCollectionSecurityBusy}
                    isUnlockingCollection={panel.isUnlockingCollection}
                    isLockingCollection={panel.isLockingCollection}
                    isRegeneratingCollectionRecoveryKey={panel.isRegeneratingCollectionRecoveryKey}
                    hasVaultConfigured={hasVaultConfigured}
                    isVaultUnlocked={isVaultUnlocked}
                    onConnect={panel.handleGoogleConnect}
                    onDisconnect={panel.handleGoogleDisconnect}
                    onSetupCollection={() => setIsSyncCollectionSetupOpen(true)}
                    onUnlockCollection={() => setIsSyncCollectionUnlockOpen(true)}
                    onLockCollection={panel.handleLockGoogleCollection}
                    onRegenerateCollectionRecoveryKey={
                        panel.handleRegenerateGoogleCollectionRecoveryKey
                    }
                    onUpload={panel.handleSyncUpload}
                    onDownload={panel.handleSyncDownload}
                    onSyncHosts={() => void panel.handleUploadConnections()}
                    onRestoreConnections={(args) => void panel.handleRestoreConnections(args)}
                    onRestoreGlobalSnippets={() => void panel.handleRestoreGlobalSnippets()}
                    onSetHostsSyncEnabled={(enabled) =>
                        void panel.handleSetHostsSyncEnabled(enabled)
                    }
                    onSetDomainPolicyEnabled={(domain, enabled) =>
                        void panel.handleSetDomainPolicyEnabled(domain, enabled)
                    }
                    onSyncSnippets={() => void panel.handleSyncGlobalSnippets()}
                    onSyncTunnels={() => void panel.handleSyncTunnels()}
                    onRestoreTunnels={() => void panel.handleRestoreTunnels()}
                    onSyncHostSnippets={() => void panel.handleSyncHostSnippets()}
                    onRestoreHostSnippets={() => void panel.handleRestoreHostSnippets()}
                    onSyncSettings={() => void panel.handleSyncSettings()}
                    onRestoreSettings={() => void panel.handleRestoreSettings()}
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

            <SyncCollectionSetupModal
                isOpen={isSyncCollectionSetupOpen}
                isSubmitting={panel.isSettingUpCollection}
                hasLocalVaultConfigured={hasVaultConfigured}
                onClose={() => setIsSyncCollectionSetupOpen(false)}
                onSubmit={panel.handleSetupGoogleCollection}
            />

            <SyncCollectionUnlockModal
                isOpen={isSyncCollectionUnlockOpen}
                isSubmitting={panel.isUnlockingCollection}
                hasRecoveryKey={Boolean(panel.googleCollection?.hasRecoveryKey)}
                rememberOnDevice={panel.googleCollection?.rememberOnDevice ?? false}
                keyCacheTtlSecs={panel.googleCollection?.keyCacheTtlSecs}
                onClose={() => setIsSyncCollectionUnlockOpen(false)}
                onSubmit={panel.handleUnlockGoogleCollection}
            />

            <RestoreConflictModal
                isOpen={panel.isRestoreConflictModalOpen}
                isSubmitting={panel.isRestoringVault}
                preview={panel.restorePreview}
                conflicts={panel.restoreConflictItems}
                selectedLogicalIds={panel.selectedConflictLogicalIds}
                onClose={panel.closeRestoreConflictModal}
                onToggleLogicalId={panel.toggleConflictLogicalId}
                onSelectAll={panel.selectAllConflictLogicalIds}
                onClearAll={panel.clearConflictLogicalIds}
                onConfirmRestore={panel.confirmRestoreWithConflictSelection}
            />
        </div>
    );
}
