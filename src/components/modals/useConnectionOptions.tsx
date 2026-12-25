import { Forward, KeyRound, Laptop, Shield } from 'lucide-react';
import { useMemo } from 'react';

import {
    connectionHasForwardableKey,
    SELF_AGENT_FORWARDING_KEY,
} from '../../features/connections/domain';
import { resolveHostIcon } from '../../features/connections/domain/hostAppearance';
import type { Connection } from '../../features/connections/domain/types';
import { getSshVaultItemKind, PASSWORD_CREDENTIAL_KIND } from '../../vault/credentialTypes';
import type { VaultItem } from '../../vault/ipc';
import { OSIcon } from '../icons/OSIcon';
import type { SelectOption } from '../ui/Select';

const iconClass =
    'flex h-6 w-6 items-center justify-center rounded-md bg-app-surface border border-app-border';

/** Keep only the metadata needed to display and link supported SSH credentials. */
export function useCredentialOptions(items: VaultItem[] | undefined, selectedId?: string) {
    const options = useMemo(() => {
        const icon = (
            <div className={`${iconClass} text-app-muted`}>
                <Shield className="w-3 h-3" />
            </div>
        );
        return (
            items?.flatMap((item) => {
                const kind = getSshVaultItemKind(item.kind);
                return kind
                    ? [
                          {
                              value: item.id,
                              label: item.label,
                              logicalId: item.logicalId,
                              kind,
                              hasSshCertificateField: item.hasSshCertificateField,
                              description:
                                  kind === PASSWORD_CREDENTIAL_KIND ? 'Password' : 'SSH key',
                              icon,
                          },
                      ]
                    : [];
            }) ?? []
        );
    }, [items]);
    const selected = useMemo(
        () => (selectedId ? options.find((option) => option.value === selectedId) : undefined),
        [options, selectedId],
    );
    return { options, selected };
}

interface RoutingOptions {
    connections: Connection[];
    editingId: string | null;
    expanded: boolean;
    jumpId?: string;
    forwardingId?: string;
    selfCanForwardKey: boolean;
}

/** Build menus on expansion, while still validating a saved forwarding key when collapsed. */
export function useRoutingOptions({
    connections,
    editingId,
    expanded,
    jumpId,
    forwardingId,
    selfCanForwardKey,
}: RoutingOptions) {
    const jumpName = useMemo(
        () => (jumpId ? connections.find((host) => host.id === jumpId)?.name : undefined),
        [connections, jumpId],
    );
    const jumpOptions = useMemo<SelectOption[]>(() => {
        if (!expanded) {
            return [];
        }
        const options: SelectOption[] = [
            {
                value: '',
                label: 'None (Direct Connection)',
                icon: (
                    <div className={`${iconClass} opacity-60`}>
                        <Laptop className="w-3.5 h-3.5" />
                    </div>
                ),
            },
        ];
        for (const host of connections) {
            if (host.id !== editingId) {
                options.push({
                    value: host.id,
                    label: host.name || host.host,
                    description: `${host.username}@${host.host}`,
                    icon: (
                        <div className={iconClass}>
                            <OSIcon
                                icon={resolveHostIcon(host)}
                                className="w-3.5 h-3.5"
                            />
                        </div>
                    ),
                });
            }
        }
        return options;
    }, [connections, editingId, expanded]);

    const needsKeys =
        expanded || Boolean(forwardingId && forwardingId !== SELF_AGENT_FORWARDING_KEY);
    const keys = useMemo(
        () =>
            needsKeys
                ? connections.filter(
                      (host) => host.id !== editingId && connectionHasForwardableKey(host),
                  )
                : [],
        [connections, editingId, needsKeys],
    );
    const selectedKeyAvailable = useMemo(
        () =>
            !forwardingId ||
            (forwardingId === SELF_AGENT_FORWARDING_KEY
                ? selfCanForwardKey
                : keys.some((host) => host.id === forwardingId)),
        [forwardingId, keys, selfCanForwardKey],
    );

    const showKeys = expanded && Boolean(forwardingId);
    const forwardingOptions = useMemo<SelectOption[]>(() => {
        if (!showKeys) {
            return [];
        }
        const icon = (
            <div className={iconClass}>
                <Forward className="h-3.5 w-3.5" />
            </div>
        );
        const options = keys.map((host) => ({
            value: host.id,
            label: host.name || host.host,
            description: `${host.username}@${host.host}`,
            icon,
        }));
        if (selfCanForwardKey) {
            options.unshift({
                value: SELF_AGENT_FORWARDING_KEY,
                label: "This connection's authentication key",
                description: 'Use the private key selected above.',
                icon: (
                    <div className={iconClass}>
                        <KeyRound className="h-3.5 w-3.5" />
                    </div>
                ),
            });
        }
        return options;
    }, [keys, selfCanForwardKey, showKeys]);

    return {
        jumpName,
        jumpOptions,
        forwardingOptions,
        selectedKeyAvailable,
        hasForwardableKeys: keys.length > 0,
    };
}
