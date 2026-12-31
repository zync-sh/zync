import { MoreHorizontal, SlidersHorizontal, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { getSyncDomainDefinition } from '../../../../vault/syncDomains';
import type {
    SyncCollectionStatus,
    SyncConnectionsRestoreArgs,
    SyncDomain,
    SyncDomainPolicy,
    SyncProviderStatus,
} from '../../../../vault/syncIpc';
import { ContextMenu } from '../../../ui/ContextMenu';
import { IconButton } from '../../../ui/IconButton';
import { Tooltip } from '../../../ui/Tooltip';
import {
    ConnectionsRestoreBundleModal,
    formatRestoreBundleSummary,
} from './ConnectionsRestoreBundleModal';
import { SyncDomainListCard } from './SyncDomainListCard';
import { SyncDomainRow } from './SyncDomainRow';

interface SyncDomainsGroupedProps {
    googleSync: SyncProviderStatus | null;
    googleCollection: SyncCollectionStatus | null;
    hostsSyncEnabled: boolean;
    domainPolicies: SyncDomainPolicy[];
    isUpdatingDomainPolicy: boolean;
    isCollectionActionBlocked: boolean;
    isProviderDomainActionDisabled: boolean;
    providerGateReason: string | null;
    hasVaultConfigured: boolean;
    isVaultUnlocked: boolean;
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
    onSetHostsSyncEnabled: (enabled: boolean) => void;
    onSetDomainPolicyEnabled: (domain: SyncDomain, enabled: boolean) => void;
    onSyncHosts: () => void;
    onRestoreConnections: (args: SyncConnectionsRestoreArgs) => void;
    onSyncSnippets: () => void;
    onSyncTunnels: () => void;
    onRestoreTunnels: () => void;
    onSyncHostSnippets: () => void;
    onRestoreHostSnippets: () => void;
    onRestoreGlobalSnippets: () => void;
    onSyncSettings: () => void;
    onRestoreSettings: () => void;
    onUpload: (forceFull?: boolean) => void;
    onDownload: () => void;
    onManageCredentials?: () => void;
}

/** Present four backup categories with scoped host choices and a credential-only full-upload menu. */
export function SyncDomainsGrouped(props: SyncDomainsGroupedProps) {
    const vaultMenuTrigger = useRef<HTMLButtonElement>(null);
    const [vaultMenu, setVaultMenu] = useState<{ x: number; y: number } | null>(null);
    const [restoreBundleOpen, setRestoreBundleOpen] = useState(false);
    const [includeTunnels, setIncludeTunnels] = useState(true);
    const [includeHostSnippets, setIncludeHostSnippets] = useState(true);
    const [includeReferencedCredentials, setIncludeReferencedCredentials] = useState(true);

    const domainStatusByKey = new Map(
        (props.googleSync?.domainStatuses ?? []).map((status) => [status.domain, status]),
    );
    /** Read a domain policy, falling back to the domain default before policies load. */
    const domainPolicyEnabled = (
        domain: SyncDomain,
        fallback = getSyncDomainDefinition(domain).defaultEnabled,
    ) => props.domainPolicies.find((policy) => policy.domain === domain)?.enabled ?? fallback;

    const tunnelsEnabled = domainPolicyEnabled('tunnels');
    const snippetsEnabled = domainPolicyEnabled('snippets');
    const settingsEnabled = domainPolicyEnabled('settings');
    const isVaultDomainEnabled = domainPolicyEnabled('vault');

    const restoreBundleArgs: SyncConnectionsRestoreArgs = {
        includeHostDefinitions: true,
        includeTunnels: tunnelsEnabled && includeTunnels,
        includeHostSnippets: snippetsEnabled && includeHostSnippets,
        includeReferencedCredentials,
    };

    /** Start the connection restore flow with the current bundle choices. */
    const restoreConnections = () => {
        props.onRestoreConnections(restoreBundleArgs);
    };

    return (
        <div className="space-y-3">
            <SyncDomainListCard>
                <SyncDomainRow
                    label="Hosts & related data"
                    description="Hosts plus the tunnels, snippets, and credentials that belong to them."
                    hint={formatRestoreBundleSummary(
                        includeTunnels,
                        includeHostSnippets,
                        includeReferencedCredentials,
                        tunnelsEnabled,
                        snippetsEnabled,
                    )}
                    enabled={props.hostsSyncEnabled}
                    status={domainStatusByKey.get('hosts')}
                    isUpdatingPolicy={props.isUpdatingDomainPolicy}
                    isActionBlocked={props.isCollectionActionBlocked}
                    syncDisabled={
                        props.isProviderDomainActionDisabled ||
                        !props.hostsSyncEnabled ||
                        props.isSyncingHosts
                    }
                    restoreDisabled={
                        props.isProviderDomainActionDisabled ||
                        !props.hostsSyncEnabled ||
                        props.isPreviewingConnections ||
                        props.isRestoringConnections
                    }
                    isSyncing={props.isSyncingHosts}
                    isRestoring={props.isPreviewingConnections || props.isRestoringConnections}
                    gateMessage={props.providerGateReason ?? undefined}
                    labelActions={
                        <Tooltip content="Host backup options">
                            <IconButton
                                label="Host backup options"
                                icon={<SlidersHorizontal size={14} />}
                                aria-haspopup="dialog"
                                onClick={() => setRestoreBundleOpen(true)}
                                disabled={
                                    props.isCollectionActionBlocked || props.isUpdatingDomainPolicy
                                }
                            />
                        </Tooltip>
                    }
                    onToggleEnabled={() => props.onSetHostsSyncEnabled(!props.hostsSyncEnabled)}
                    onSync={props.onSyncHosts}
                    onRestore={restoreConnections}
                />

                <SyncDomainRow
                    label="Global snippets"
                    description={getSyncDomainDefinition('snippets').description}
                    enabled={snippetsEnabled}
                    status={domainStatusByKey.get('snippets')}
                    isUpdatingPolicy={props.isUpdatingDomainPolicy}
                    isActionBlocked={props.isCollectionActionBlocked}
                    syncDisabled={
                        props.isProviderDomainActionDisabled ||
                        !snippetsEnabled ||
                        props.isSyncingSnippets
                    }
                    restoreDisabled={
                        props.isProviderDomainActionDisabled ||
                        !snippetsEnabled ||
                        props.isRestoringSnippets
                    }
                    isSyncing={props.isSyncingSnippets}
                    isRestoring={props.isRestoringSnippets}
                    onToggleEnabled={() =>
                        props.onSetDomainPolicyEnabled('snippets', !snippetsEnabled)
                    }
                    onSync={props.onSyncSnippets}
                    onRestore={props.onRestoreGlobalSnippets}
                />
                <SyncDomainRow
                    label="Settings"
                    description={getSyncDomainDefinition('settings').description}
                    enabled={settingsEnabled}
                    status={domainStatusByKey.get('settings')}
                    isUpdatingPolicy={props.isUpdatingDomainPolicy}
                    isActionBlocked={props.isCollectionActionBlocked}
                    syncDisabled={
                        props.isProviderDomainActionDisabled ||
                        !settingsEnabled ||
                        props.isSyncingSettings
                    }
                    restoreDisabled={
                        props.isProviderDomainActionDisabled ||
                        !settingsEnabled ||
                        props.isRestoringSettings
                    }
                    isSyncing={props.isSyncingSettings}
                    isRestoring={props.isRestoringSettings}
                    onToggleEnabled={() =>
                        props.onSetDomainPolicyEnabled('settings', !settingsEnabled)
                    }
                    onSync={props.onSyncSettings}
                    onRestore={props.onRestoreSettings}
                />

                <SyncDomainRow
                    label="Vault credentials"
                    description={getSyncDomainDefinition('vault').description}
                    hint="Restores your full encrypted credential library from Drive. Connection restore only pulls creds referenced by hosts."
                    enabled={isVaultDomainEnabled}
                    status={domainStatusByKey.get('vault')}
                    isUpdatingPolicy={props.isUpdatingDomainPolicy}
                    isActionBlocked={props.isCollectionActionBlocked}
                    syncDisabled={
                        props.isProviderDomainActionDisabled ||
                        !props.hasVaultConfigured ||
                        !isVaultDomainEnabled ||
                        props.isSyncingVault ||
                        props.isRestoringVault
                    }
                    restoreDisabled={
                        props.isProviderDomainActionDisabled ||
                        !props.isVaultUnlocked ||
                        !isVaultDomainEnabled ||
                        props.isSyncingVault ||
                        props.isRestoringVault
                    }
                    isSyncing={props.isSyncingVault}
                    isRestoring={props.isRestoringVault}
                    onToggleEnabled={() =>
                        props.onSetDomainPolicyEnabled('vault', !isVaultDomainEnabled)
                    }
                    onSync={() => props.onUpload()}
                    onOpen={props.onManageCredentials}
                    labelActions={
                        <Tooltip content="Vault backup options">
                            <IconButton
                                ref={vaultMenuTrigger}
                                label="Vault backup options"
                                icon={<MoreHorizontal size={14} />}
                                aria-haspopup="menu"
                                aria-expanded={Boolean(vaultMenu)}
                                disabled={props.isCollectionActionBlocked}
                                onClick={() => {
                                    const bounds =
                                        vaultMenuTrigger.current!.getBoundingClientRect();
                                    setVaultMenu((previous) =>
                                        previous ? null : { x: bounds.right, y: bounds.bottom },
                                    );
                                }}
                            />
                        </Tooltip>
                    }
                    onRestore={props.onDownload}
                />
            </SyncDomainListCard>

            <ConnectionsRestoreBundleModal
                isOpen={restoreBundleOpen}
                onClose={() => setRestoreBundleOpen(false)}
                includeTunnels={includeTunnels}
                includeHostSnippets={includeHostSnippets}
                includeReferencedCredentials={includeReferencedCredentials}
                tunnelsEnabled={tunnelsEnabled}
                snippetsEnabled={snippetsEnabled}
                isUpdatingPolicy={props.isUpdatingDomainPolicy}
                isActionBlocked={props.isCollectionActionBlocked}
                onSetTunnelsEnabled={(enabled) =>
                    props.onSetDomainPolicyEnabled('tunnels', enabled)
                }
                onSetSnippetsEnabled={(enabled) =>
                    props.onSetDomainPolicyEnabled('snippets', enabled)
                }
                onIncludeTunnelsChange={setIncludeTunnels}
                onIncludeHostSnippetsChange={setIncludeHostSnippets}
                onIncludeReferencedCredentialsChange={setIncludeReferencedCredentials}
                relatedActions={{
                    disabled: props.isProviderDomainActionDisabled,
                    uploadTunnels: props.onSyncTunnels,
                    restoreTunnels: props.onRestoreTunnels,
                    uploadHostSnippets: props.onSyncHostSnippets,
                    restoreHostSnippets: props.onRestoreHostSnippets,
                }}
            />
            {vaultMenu && (
                <ContextMenu
                    x={vaultMenu.x}
                    y={vaultMenu.y}
                    triggerRef={vaultMenuTrigger}
                    autoFocus
                    ariaLabel="Vault backup options"
                    items={[
                        {
                            label: 'Re-upload all credentials',
                            icon: <Upload size={14} />,
                            disabled:
                                props.isProviderDomainActionDisabled ||
                                !props.isVaultUnlocked ||
                                !isVaultDomainEnabled ||
                                props.isSyncingVault ||
                                props.isRestoringVault,
                            disabledReason: !props.isVaultUnlocked
                                ? 'Unlock Local Vault before re-uploading credentials.'
                                : 'Enable credential backup and wait for the current operation to finish.',
                            /** Force a credential-only full upload without changing the other backup categories. */
                            action: () => props.onUpload(true),
                        },
                    ]}
                    onClose={() => {
                        setVaultMenu(null);
                        vaultMenuTrigger.current?.focus({ preventScroll: true });
                    }}
                />
            )}
        </div>
    );
}
