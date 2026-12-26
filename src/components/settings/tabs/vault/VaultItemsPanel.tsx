import { Plus, Search } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef } from 'react';

import { useShowHostAddressesInLists } from '../../../../features/connections/presentation/useConnectionDisplayLabels';
import type { VaultItem } from '../../../../vault/ipc';
import { Button } from '../../../ui/Button';
import { InputControl } from '../../../ui/FieldControl.js';
import { WINDOW_ROWS_ABOVE, WindowedRows } from '../../../ui/WindowedRows';
import { type VaultItemActions, VaultItemRow } from './VaultItemRow';

interface VaultItemsPanelProps extends VaultItemActions {
    items: VaultItem[];
    filteredItems: VaultItem[];
    itemSearch: string;
    duplicateCount: number;
    isDeduplicating: boolean;
    onItemSearchChange: (value: string) => void;
    onDeduplicate: () => void;
    onAddCredential: () => void;
    canSyncItems: boolean;
    syncingItemId?: string | null;
    assignedHostCounts: Record<string, number>;
}

/** Render searchable credential metadata and actions with naturally sized, paint-isolated rows. */
export function VaultItemsPanel({
    items,
    filteredItems,
    itemSearch,
    duplicateCount,
    isDeduplicating,
    onItemSearchChange,
    onDeduplicate,
    onAddCredential,
    onInspect,
    onAssign,
    onRotate,
    onHistory,
    onDelete,
    onSyncItem,
    canSyncItems,
    syncingItemId,
    assignedHostCounts,
}: VaultItemsPanelProps) {
    const showHostAddressesInLists = useShowHostAddressesInLists();
    const actions = useRef({ onInspect, onAssign, onRotate, onHistory, onDelete, onSyncItem });
    // Keep the latest handlers without invalidating every memoized row on a search edit.
    useLayoutEffect(() => {
        actions.current = { onInspect, onAssign, onRotate, onHistory, onDelete, onSyncItem };
    });
    const keys = useMemo(() => filteredItems.map((item) => item.id), [filteredItems]);

    /** Pass only the count and sync state relevant to this credential. */
    const renderRow = (index: number) => {
        const item = filteredItems[index];
        return (
            <VaultItemRow
                key={item.id}
                item={item}
                actions={actions}
                showHostAddressesInLists={showHostAddressesInLists}
                assignedCount={assignedHostCounts[item.logicalId] ?? 0}
                canSyncItems={canSyncItems}
                syncBusy={syncingItemId != null}
                syncing={syncingItemId === item.id}
            />
        );
    };

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-app-muted">
                    Stored Items
                    <span className="ml-2 normal-case font-normal text-app-muted/60">
                        {itemSearch ? `${filteredItems.length} of ${items.length}` : items.length}
                    </span>
                </h4>
                <div className="flex items-center gap-2">
                    {duplicateCount > 0 && (
                        <button
                            type="button"
                            onClick={onDeduplicate}
                            disabled={isDeduplicating}
                            className="flex items-center gap-1 text-[11px] text-app-warning transition-colors disabled:opacity-50"
                        >
                            {duplicateCount} duplicate{duplicateCount > 1 ? 's' : ''} — clean up
                        </button>
                    )}
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={onAddCredential}
                        className="h-7 gap-1.5 text-[11px]"
                    >
                        <Plus size={12} />
                        Add Credential
                    </Button>
                </div>
            </div>
            {canSyncItems && (
                <p className="px-1 text-[10px] leading-relaxed text-app-muted/85">
                    Use the upload action on each item to back up individual credentials to provider
                    sync.
                </p>
            )}
            {items.length === 0 ? (
                <div className="rounded-xl border border-[var(--color-app-border)]/40 bg-[var(--color-app-surface)]/15 py-8 text-center">
                    <p className="text-sm text-[var(--color-app-muted)]">No items in vault</p>
                    <p className="text-xs text-[var(--color-app-muted)]/60 mt-1">
                        Add a credential here first, or secure existing connection credentials to
                        vault.
                    </p>
                </div>
            ) : (
                <>
                    <div className="relative">
                        <Search
                            size={13}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-app-muted/50 pointer-events-none"
                        />
                        <InputControl
                            aria-label="Search vault items"
                            type="text"
                            placeholder="Search items…"
                            value={itemSearch}
                            onChange={(event) => onItemSearchChange(event.target.value)}
                            className="w-full rounded-lg border border-app-border/60 bg-app-surface/25 pl-8 pr-3 py-2 text-xs text-app-text placeholder:text-app-muted/50 focus:outline-none focus:ring-1 focus:ring-app-accent/50"
                        />
                    </div>
                    <div className="rounded-xl border border-app-border/60 bg-app-surface/25 divide-y divide-app-border/30 [&_[data-row-index]:not(:first-child)]:border-t [&_[data-row-index]]:border-app-border/30">
                        {filteredItems.length === 0 ? (
                            <div className="py-6 text-center">
                                <p className="text-xs text-app-muted">
                                    No items match &quot;{itemSearch}&quot;
                                </p>
                            </div>
                        ) : filteredItems.length > WINDOW_ROWS_ABOVE ? (
                            <WindowedRows
                                keys={keys}
                                estimate={78}
                                tabbable
                                renderRow={renderRow}
                            />
                        ) : (
                            filteredItems.map((_, index) => renderRow(index))
                        )}
                    </div>
                </>
            )}
        </div>
    );
}
