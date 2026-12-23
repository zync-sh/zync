import { useCallback, useMemo, useState } from 'react';

import { syncCredentialAssignments } from '../../../../../features/connections/domain';
import type { Connection, Folder } from '../../../../../features/connections/domain/types';
import { saveConnectionsIpc } from '../../../../../features/connections/infrastructure/connectionPersistence';
import type { ToastType } from '../../../../../store/toastSlice';
import { getSshVaultItemKind } from '../../../../../vault/credentialTypes';
import type { VaultItem } from '../../../../../vault/ipc';
import { privacyLabel } from '../privacyLabel';

interface UseAssignCredentialModalOptions {
    items: VaultItem[];
    connections: Connection[];
    folders: Folder[];
    vaultId: string | null;
    showToast: (type: ToastType, message: string) => void;
    onAssigned: () => Promise<void>;
    onPromptDisconnect: (affectedIds: string[], actionLabel: string) => Promise<void>;
}

/** Resolve the active credential and filter assignable hosts only while the dialog is open. */
export function useAssignCredentialModal({
    items,
    connections,
    folders,
    vaultId,
    showToast,
    onAssigned,
    onPromptDisconnect,
}: UseAssignCredentialModalOptions) {
    const [itemId, setItemId] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [selectedConnectionIds, setSelectedConnectionIds] = useState<string[]>([]);
    const [isAssigning, setIsAssigning] = useState(false);

    const item = useMemo(
        () => (itemId ? (items.find((i) => i.id === itemId) ?? null) : null),
        [items, itemId],
    );
    const isOpen = Boolean(itemId);

    const filteredConnections = useMemo(() => {
        if (!isOpen) {
            return [];
        }
        const q = search.trim().toLowerCase();
        return connections.filter(
            (c) =>
                c.id !== 'local' &&
                (!q ||
                    c.name.toLowerCase().includes(q) ||
                    c.host.toLowerCase().includes(q) ||
                    c.username.toLowerCase().includes(q)),
        );
    }, [connections, isOpen, search]);

    const getConnectionIdsForCredential = (target: { id: string; logicalId: string }) =>
        connections
            .filter(
                (c) =>
                    c.id !== 'local' &&
                    (c.authRef?.credentialId === target.logicalId ||
                        c.authRef?.itemId === target.id),
            )
            .map((c) => c.id);

    const open = (id: string) => {
        const found = items.find((i) => i.id === id);
        if (!found) {
            return;
        }
        setItemId(found.id);
        setSearch('');
        setSelectedConnectionIds(getConnectionIdsForCredential(found));
    };

    const close = () => {
        if (isAssigning) {
            return;
        }
        setItemId(null);
        setSearch('');
        setSelectedConnectionIds([]);
    };

    /** Keep the toggle handler stable so changing one assignment leaves other rows alone. */
    const toggleConnection = useCallback((connectionId: string) => {
        setSelectedConnectionIds((current) =>
            current.includes(connectionId)
                ? current.filter((id) => id !== connectionId)
                : [...current, connectionId],
        );
    }, []);

    const selectAll = () => setSelectedConnectionIds(filteredConnections.map((c) => c.id));

    const clearAll = () => setSelectedConnectionIds([]);

    const submit = async () => {
        if (!item || !vaultId) {
            showToast('error', 'Unlock the vault before assigning credentials.');
            return;
        }

        setIsAssigning(true);
        try {
            const itemKind = getSshVaultItemKind(item.kind);
            if (!itemKind) {
                showToast('error', `Unsupported credential kind: ${String(item.kind)}`);
                return;
            }

            const previouslyAssignedIds = getConnectionIdsForCredential(item);

            const affectedConnectionIds = [
                ...new Set([...previouslyAssignedIds, ...selectedConnectionIds]),
            ];

            const nextConnections = syncCredentialAssignments(connections, selectedConnectionIds, {
                vaultId,
                credentialId: item.logicalId,
                itemId: item.id,
                itemKind,
                purpose: 'ssh-auth',
            });

            try {
                await saveConnectionsIpc(nextConnections, folders);
            } catch (e: unknown) {
                const msg = String((e as { message?: unknown } | null | undefined)?.message ?? e);
                showToast('error', `Failed to save credential assignments: ${msg}`);
                setIsAssigning(false);
                return;
            }

            try {
                await onAssigned();
                setIsAssigning(false);
                close();
                const displayLabel = privacyLabel(item.label);
                showToast(
                    'success',
                    `Updated assignments for "${displayLabel}" across ${affectedConnectionIds.length} host${affectedConnectionIds.length === 1 ? '' : 's'}.`,
                );
                await onPromptDisconnect(
                    affectedConnectionIds,
                    `Updating assignments for "${displayLabel}"`,
                );
            } catch (e: unknown) {
                const msg = String((e as { message?: unknown } | null | undefined)?.message ?? e);
                showToast('error', `Assignments saved, but follow-up actions failed: ${msg}`);
            }
        } catch (e: unknown) {
            const msg = String((e as { message?: unknown } | null | undefined)?.message ?? e);
            showToast('error', `Failed to assign credential: ${msg}`);
        } finally {
            setIsAssigning(false);
        }
    };

    return {
        isOpen,
        item,
        search,
        selectedConnectionIds,
        filteredConnections,
        isAssigning,
        open,
        close,
        setSearch,
        toggleConnection,
        selectAll,
        clearAll,
        submit,
    };
}
