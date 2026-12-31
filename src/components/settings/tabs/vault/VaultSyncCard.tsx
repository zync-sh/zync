import { LogOut, MoreHorizontal, RefreshCw, Shield } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { cn } from '../../../../lib/utils';
import type {
    SyncCollectionStatus,
    SyncConnectionsRestoreArgs,
    SyncDomainPolicy,
    SyncProviderStatus,
} from '../../../../vault/syncIpc';
import {
    getProviderGateReason,
    getProviderReadiness,
    requiresProviderReconnect,
} from '../../../../vault/syncProviderGate';
import { GoogleMarkIcon } from '../../../icons/providerIcons';
import { Button } from '../../../ui/Button';
import { ContextMenu } from '../../../ui/ContextMenu';
import { IconButton } from '../../../ui/IconButton';
import { InfoButton } from '../../../ui/InfoButton';
import { SyncDomainsGrouped } from './SyncDomainsGrouped';
import { SyncProviderSetupSteps } from './SyncProviderSetupSteps';

interface VaultSyncCardProps {
    /** Security mutations block domain actions independently of OAuth connection progress. */
    isCollectionSecurityBusy?: boolean;
    securityControls?: ReactNode;
    onManageCredentials?: () => void;
    googleSync: SyncProviderStatus | null;
    googleCollection: SyncCollectionStatus | null;
    isSyncing: boolean;
    isSyncingVault: boolean;
    isRestoringVault: boolean;
    isSyncingHosts: boolean;
    isRestoringHosts: boolean;
    isPreviewingConnections: boolean;
    isRestoringConnections: boolean;
    isSyncingTunnels: boolean;
    isRestoringTunnels: boolean;
    isSyncingSnippets: boolean;
    isRestoringSnippets: boolean;
    isSyncingSettings: boolean;
    isRestoringSettings: boolean;
    hostsSyncEnabled: boolean;
    isUpdatingDomainPolicy: boolean;
    domainPolicies: SyncDomainPolicy[];
    isSettingUpCollection: boolean;
    isUnlockingCollection: boolean;
    isLockingCollection: boolean;
    isRegeneratingCollectionRecoveryKey: boolean;
    hasVaultConfigured: boolean;
    isVaultUnlocked: boolean;
    onConnect: () => void;
    onDisconnect: () => void;
    onSetupCollection: () => void;
    onUnlockCollection: () => void;
    onLockCollection: () => void;
    onRegenerateCollectionRecoveryKey: () => void;
    onUpload: (forceFull?: boolean) => void;
    onDownload: () => void;
    onSyncHosts: () => void;
    onRestoreConnections: (args: SyncConnectionsRestoreArgs) => void;
    onRestoreGlobalSnippets: () => void;
    onSetHostsSyncEnabled: (enabled: boolean) => void;
    onSetDomainPolicyEnabled: (domain: SyncDomainPolicy['domain'], enabled: boolean) => void;
    onSyncSnippets: () => void;
    onSyncTunnels: () => void;
    onRestoreTunnels: () => void;
    onSyncHostSnippets: () => void;
    onRestoreHostSnippets: () => void;
    onSyncSettings: () => void;
    onRestoreSettings: () => void;
}

/** Render provider connection, collection setup and domain backup controls. */
export function VaultSyncCard({
    securityControls,
    onManageCredentials,
    isCollectionSecurityBusy = false,
    googleSync,
    googleCollection,
    isSyncing,
    isSyncingVault,
    isRestoringVault,
    isSyncingHosts,
    isRestoringHosts,
    isPreviewingConnections,
    isRestoringConnections,
    isSyncingTunnels,
    isRestoringTunnels,
    isSyncingSnippets,
    isRestoringSnippets,
    isSyncingSettings,
    isRestoringSettings,
    hostsSyncEnabled,
    isUpdatingDomainPolicy,
    domainPolicies,
    isSettingUpCollection,
    isUnlockingCollection,
    isLockingCollection,
    isRegeneratingCollectionRecoveryKey,
    hasVaultConfigured,
    isVaultUnlocked,
    onConnect,
    onDisconnect,
    onSetupCollection,
    onUnlockCollection,
    onLockCollection,
    onRegenerateCollectionRecoveryKey,
    onUpload,
    onDownload,
    onSyncHosts,
    onRestoreConnections,
    onRestoreGlobalSnippets,
    onSetHostsSyncEnabled,
    onSetDomainPolicyEnabled,
    onSyncSnippets,
    onSyncTunnels,
    onRestoreTunnels,
    onSyncHostSnippets,
    onRestoreHostSnippets,
    onSyncSettings,
    onRestoreSettings,
}: VaultSyncCardProps) {
    const needsReconnect = requiresProviderReconnect(googleSync);
    const isGoogleConnected = Boolean(googleSync?.connected && !needsReconnect);
    const hasGoogleAccount = isGoogleConnected || needsReconnect;
    const googleStatusLabel = needsReconnect
        ? 'Reconnect required'
        : isGoogleConnected
          ? 'Connected'
          : 'Not connected';
    const googleStatusTone = needsReconnect
        ? 'bg-app-warning/15 text-app-warning border-app-warning/30'
        : isGoogleConnected
          ? 'bg-app-success/15 text-app-success border-app-success/30'
          : 'bg-[var(--color-app-surface)] text-[var(--color-app-muted)] border-[var(--color-app-border)]/60';
    // Domain Upload/Restore must not wait on Google OAuth connect (isSyncing).
    const isDomainActionInFlight =
        isSyncingVault ||
        isRestoringVault ||
        isSyncingHosts ||
        isRestoringHosts ||
        isPreviewingConnections ||
        isRestoringConnections ||
        isSyncingTunnels ||
        isRestoringTunnels ||
        isSyncingSnippets ||
        isRestoringSnippets ||
        isSyncingSettings ||
        isRestoringSettings;
    // Collection setup / unlock / lock / recovery include OAuth connect in-flight.
    const isCollectionLifecycleBlocked =
        isSettingUpCollection ||
        isUnlockingCollection ||
        isLockingCollection ||
        isRegeneratingCollectionRecoveryKey ||
        isSyncing;
    const isCollectionActionBlocked =
        isCollectionSecurityBusy ||
        isDomainActionInFlight ||
        isCollectionLifecycleBlocked ||
        isUpdatingDomainPolicy;
    const isProviderDomainActionDisabled =
        needsReconnect ||
        isUpdatingDomainPolicy ||
        isCollectionSecurityBusy ||
        isDomainActionInFlight ||
        !googleCollection?.configured ||
        !googleCollection?.keyCached;
    const providerReadiness = getProviderReadiness(googleSync, googleCollection);
    // Only show setup/unlock guidance here, excluding "finish current action" (that was blocking
    // restore when encryption was already ready and confused users).
    const providerGateReason = getProviderGateReason(providerReadiness);
    const isProviderReady = providerReadiness.isProviderReady;
    const menuTrigger = useRef<HTMLButtonElement>(null);
    const [accountMenu, setAccountMenu] = useState<{ x: number; y: number } | null>(null);
    useEffect(() => {
        if (!hasGoogleAccount) {
            setAccountMenu(null);
        }
    }, [hasGoogleAccount]);
    return (
        <div className="space-y-2">
            <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-app-border bg-app-surface/25 p-4">
                    <div className="flex min-w-0 items-start gap-3">
                        <div
                            className={cn(
                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                                'border-[var(--color-app-border)]/50 bg-[var(--color-app-surface)]',
                                !isGoogleConnected && 'text-[var(--color-app-muted)]',
                            )}
                        >
                            <GoogleMarkIcon
                                size={18}
                                variant={isGoogleConnected ? 'color' : 'mono'}
                            />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <p className="text-sm font-medium text-app-text">Google Drive</p>
                                <InfoButton
                                    label="About Google Drive backups"
                                    content="Backups are manual. Zync encrypts records before uploading them to your private Drive appdata folder. Backup passphrases, recovery keys and plaintext credentials are never uploaded. Local Vault security is separate. Google sign-in requires explicit consent for Drive storage access."
                                />
                            </div>
                            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                                        googleStatusTone,
                                    )}
                                >
                                    {googleStatusLabel}
                                </span>
                                {googleSync?.email && (
                                    <span className="truncate text-xs text-[var(--color-app-muted)]">
                                        {googleSync.email}
                                    </span>
                                )}
                            </div>
                            {needsReconnect && (
                                <p
                                    role="status"
                                    className="mt-1 text-xs text-app-warning"
                                >
                                    Google sign-in expired or was revoked. Reconnect to continue;
                                    your encryption settings stay intact.
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        {hasGoogleAccount && (
                            <IconButton
                                ref={menuTrigger}
                                label="Google Drive account options"
                                icon={<MoreHorizontal size={16} />}
                                disabled={isCollectionActionBlocked}
                                aria-haspopup="menu"
                                aria-expanded={Boolean(accountMenu)}
                                onClick={() => {
                                    const bounds = menuTrigger.current!.getBoundingClientRect();
                                    setAccountMenu((previous) =>
                                        previous ? null : { x: bounds.right, y: bounds.bottom },
                                    );
                                }}
                            />
                        )}
                        {!isGoogleConnected && (
                            <Button
                                size="sm"
                                onClick={onConnect}
                                disabled={isCollectionActionBlocked}
                                className="gap-1.5 shrink-0"
                            >
                                {isSyncing ? (
                                    <RefreshCw
                                        size={13}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <GoogleMarkIcon
                                        size={14}
                                        variant="mono"
                                        className="opacity-90"
                                    />
                                )}
                                {needsReconnect ? 'Reconnect Google Drive' : 'Connect'}
                            </Button>
                        )}
                    </div>
                </div>

                {!isProviderReady &&
                    !(
                        securityControls &&
                        providerReadiness.isConnected &&
                        providerReadiness.isEncryptionConfigured
                    ) && (
                        <SyncProviderSetupSteps
                            isConnected={providerReadiness.isConnected}
                            requiresReconnect={needsReconnect}
                            isEncryptionConfigured={providerReadiness.isEncryptionConfigured}
                            isEncryptionUnlocked={providerReadiness.isEncryptionUnlocked}
                            isConnectLoading={isSyncing}
                            isSettingUpCollection={isSettingUpCollection}
                            isUnlockingCollection={isUnlockingCollection}
                            isActionBlocked={isCollectionActionBlocked}
                            onConnect={onConnect}
                            onSetupCollection={onSetupCollection}
                            onUnlockCollection={onUnlockCollection}
                        />
                    )}

                {isProviderReady && (
                    <div className="space-y-3">
                        <SyncDomainsGrouped
                            onManageCredentials={onManageCredentials}
                            googleSync={googleSync}
                            googleCollection={googleCollection}
                            hostsSyncEnabled={hostsSyncEnabled}
                            domainPolicies={domainPolicies}
                            isUpdatingDomainPolicy={isUpdatingDomainPolicy}
                            isCollectionActionBlocked={isCollectionActionBlocked}
                            isProviderDomainActionDisabled={isProviderDomainActionDisabled}
                            providerGateReason={providerGateReason}
                            hasVaultConfigured={hasVaultConfigured}
                            isVaultUnlocked={isVaultUnlocked}
                            isSyncingVault={isSyncingVault}
                            isRestoringVault={isRestoringVault}
                            isSyncingHosts={isSyncingHosts}
                            isRestoringHosts={isRestoringHosts}
                            isPreviewingConnections={isPreviewingConnections}
                            isRestoringConnections={isRestoringConnections}
                            isSyncingTunnels={isSyncingTunnels}
                            isRestoringTunnels={isRestoringTunnels}
                            isSyncingSnippets={isSyncingSnippets}
                            isRestoringSnippets={isRestoringSnippets}
                            isSyncingSettings={isSyncingSettings}
                            isRestoringSettings={isRestoringSettings}
                            onSetHostsSyncEnabled={onSetHostsSyncEnabled}
                            onSetDomainPolicyEnabled={onSetDomainPolicyEnabled}
                            onSyncHosts={onSyncHosts}
                            onRestoreConnections={onRestoreConnections}
                            onSyncSnippets={onSyncSnippets}
                            onSyncTunnels={onSyncTunnels}
                            onRestoreTunnels={onRestoreTunnels}
                            onSyncHostSnippets={onSyncHostSnippets}
                            onRestoreHostSnippets={onRestoreHostSnippets}
                            onRestoreGlobalSnippets={onRestoreGlobalSnippets}
                            onSyncSettings={onSyncSettings}
                            onRestoreSettings={onRestoreSettings}
                            onUpload={onUpload}
                            onDownload={onDownload}
                        />

                        {!hasVaultConfigured && (
                            <p className="text-[11px] leading-relaxed text-[var(--color-app-muted)]">
                                Local vault is not set up. App-data domains can sync with a custom
                                Google sync passphrase; vault credential sync/restore stays disabled
                                until you create the local vault.
                            </p>
                        )}
                    </div>
                )}

                {googleSync?.lastError && (
                    <p
                        role="status"
                        className="break-words text-xs leading-relaxed text-app-danger"
                    >
                        Sync status warning
                        {googleSync?.lastErrorCode ? ` (${googleSync?.lastErrorCode})` : ''}:{' '}
                        {googleSync.lastError}
                    </p>
                )}

                {securityControls ??
                    (isProviderReady && (
                        <div className="flex flex-wrap gap-2">
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={onLockCollection}
                                disabled={isCollectionActionBlocked}
                                className="gap-1.5"
                            >
                                <Shield size={14} /> Lock Encryption
                            </Button>
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => onRegenerateCollectionRecoveryKey()}
                                disabled={isCollectionActionBlocked}
                            >
                                Regenerate Recovery Key
                            </Button>
                        </div>
                    ))}
                {accountMenu && (
                    <ContextMenu
                        x={accountMenu.x}
                        y={accountMenu.y}
                        autoFocus
                        triggerRef={menuTrigger}
                        ariaLabel="Google Drive account options"
                        items={[
                            {
                                label: 'Disconnect',
                                icon: <LogOut size={14} />,
                                action: onDisconnect,
                                disabled: isCollectionActionBlocked,
                                variant: 'danger',
                            },
                        ]}
                        onClose={() => {
                            setAccountMenu(null);
                            menuTrigger.current?.focus({ preventScroll: true });
                        }}
                    />
                )}
            </div>
        </div>
    );
}
