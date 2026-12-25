import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import { VaultItemsPanel } from '../../src/components/settings/tabs/vault/VaultItemsPanel';
import { Select } from '../../src/components/ui/Select';
import { useAppStore } from '../../src/store/useAppStore';
import type { VaultItem } from '../../src/vault/ipc';
import '../../src/index.css';

const options = Array.from({ length: 1000 }, (_, i) => ({
    value: String(i),
    label: 'Option ' + i,
    disabled: i === 0 || i === 997 || i === 999,
    description: i % 3 ? undefined : 'Detail ' + i,
}));
const items: VaultItem[] = options.map(({ value }, i) => ({
    id: value,
    logicalId: i === 0 ? 'zync.ai.api-key.fixture' : value,
    label: `Credential ${value} (test@192.0.2.1)`,
    kind: 'ssh-password',
    revision: 1,
    schemaVersion: 2,
    secretFingerprint: '',
    secretFieldCount: (i % 2) + 1,
    hasPassphraseField: i % 2 === 1,
    createdAt: 0,
    updatedAt: 0,
}));
const { settings } = useAppStore.getState();
useAppStore.setState({
    settings: { ...settings, privacy: { ...settings.privacy, showHostAddressesInLists: false } },
});

/** Exercise the production components without dispatching any credential operations. */
function Lists() {
    const [query, setQuery] = useState('');
    const [value, setValue] = useState('998');
    const [action, setAction] = useState('');
    const [syncingItemId, setSyncingItemId] = useState<string | null>(null);
    const filtered = items.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()));
    return (
        <main className="p-4">
            <Select
                ariaLabel="Test option"
                value={value}
                options={options}
                onChange={setValue}
                portal
            />
            <Select
                ariaLabel="No search"
                value={value}
                options={options}
                onChange={setValue}
                showSearch={false}
            />
            <output>{action}</output>
            <div
                className="h-[440px] overflow-auto"
                data-vault-scroll
            >
                <VaultItemsPanel
                    items={items}
                    filteredItems={filtered}
                    itemSearch={query}
                    onItemSearchChange={setQuery}
                    duplicateCount={0}
                    isDeduplicating={false}
                    onDeduplicate={() => {}}
                    onAddCredential={() => {}}
                    onInspect={(id) => setAction('inspect ' + id)}
                    onAssign={(id) => setAction('assign ' + id)}
                    onRotate={(id) => setAction('rotate ' + id)}
                    onHistory={(id) => setAction('history ' + id)}
                    onDelete={(id) => setAction('delete ' + id)}
                    onSyncItem={setSyncingItemId}
                    syncingItemId={syncingItemId}
                    canSyncItems
                    assignedHostCounts={{ '999': 3 }}
                />
            </div>
        </main>
    );
}

createRoot(document.getElementById('root')!).render(<Lists />);
