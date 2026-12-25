import { Provider as TooltipProvider } from '@radix-ui/react-tooltip';
import { useState } from 'react';

import { AddConnectionModal } from '../../src/components/modals/AddConnectionModal';
import { useAssignCredentialModal } from '../../src/components/settings/tabs/vault/hooks/useAssignCredentialModal';
import { ManageAssignmentsModal } from '../../src/components/settings/tabs/vault/ManageAssignmentsModal';
import { Select } from '../../src/components/ui/Select';
import type { Connection } from '../../src/features/connections/domain/types';
import { useAppStore } from '../../src/store/useAppStore';
import type { VaultItem } from '../../src/vault/ipc';
import { useVaultStore } from '../../src/vault/useVaultStore';

const reads = { hosts: 0, credentials: 0, options: 0 };
declare global {
    interface Window {
        takeModalReads: () => typeof reads;
    }
}

/** Track inventory access independently of machine speed and animation scheduling. */
export function prepareModalWork() {
    const connections = Array.from(
        { length: 500 },
        (_, i): Connection => ({
            get id() {
                reads.hosts++;
                return `host-${i}`;
            },
            get host() {
                reads.hosts++;
                return `lab-${i}.invalid`;
            },
            name: `Lab ${i}`,
            username: 'demo',
            privateKeyPath: i === 498 ? '/fixture/key' : undefined,
            jumpServerId: i === 499 ? 'host-497' : undefined,
            agentForwardingKeyConnectionId: i === 499 ? 'host-498' : undefined,
            port: 22,
            status: 'disconnected',
        }),
    );
    const items = Array.from(
        { length: 100 },
        (_, i): VaultItem => ({
            id: `item-${i}`,
            logicalId: `credential-${i}`,
            get kind() {
                reads.credentials++;
                return 'ssh-password';
            },
            label: `Credential ${i}`,
            secretFingerprint: 'fixture',
            schemaVersion: 2,
            secretFieldCount: 1,
            hasPassphraseField: false,
            revision: 1,
            createdAt: 0,
            updatedAt: 0,
        }),
    );
    useAppStore.setState({ connections });
    useVaultStore.setState({
        items,
        status: { status: 'unlocked', vaultId: 'fixture', itemCount: items.length },
    });
    window.takeModalReads = () => {
        const snapshot = { ...reads };
        reads.hosts = reads.credentials = reads.options = 0;
        return snapshot;
    };
}

const options = Array.from({ length: 20 }, (_, i) => ({
    value: String(i),
    label: `Choice ${i}`,
    get description() {
        reads.options++;
        return `Description ${i}`;
    },
}));

/** Mount the real dialogs and assignment hook without native storage or network access. */
export function ModalWorkFixture() {
    const [mode, setMode] = useState<'new' | 'edit' | null>(null);
    const [choice, setChoice] = useState('0');
    const connections = useAppStore((state) => state.connections);
    const items = useVaultStore((state) => state.items);
    const assignment = useAssignCredentialModal({
        items,
        connections,
        folders: [],
        vaultId: 'fixture',
        showToast: () => {},
        onAssigned: async () => {},
        onPromptDisconnect: async () => {},
    });
    return (
        <TooltipProvider>
            <button onClick={() => setMode('new')}>Create host</button>
            <button onClick={() => setMode('edit')}>Edit routed host</button>
            <button onClick={() => assignment.open('item-0')}>Assignments</button>
            <Select
                label="Choices"
                options={options}
                value={choice}
                onChange={setChoice}
            />
            {mode && (
                <AddConnectionModal
                    isOpen
                    editingConnectionId={mode === 'edit' ? 'host-499' : null}
                    onClose={() => setMode(null)}
                />
            )}
            <ManageAssignmentsModal
                isOpen={assignment.isOpen}
                itemLabel={assignment.item?.label ?? null}
                assignSearch={assignment.search}
                selectedAssignConnectionIds={assignment.selectedConnectionIds}
                filteredConnections={assignment.filteredConnections}
                isAssigning={assignment.isAssigning}
                onClose={assignment.close}
                onSearchChange={assignment.setSearch}
                onToggleConnection={assignment.toggleConnection}
                onSelectAll={assignment.selectAll}
                onClear={assignment.clearAll}
                onSubmit={assignment.submit}
            />
        </TooltipProvider>
    );
}
