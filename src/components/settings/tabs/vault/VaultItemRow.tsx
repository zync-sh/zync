import { History, Trash2, Upload } from 'lucide-react';
import { memo, type RefObject } from 'react';

import { formatPrivacyAwareLabel } from '../../../../features/connections/domain/connectionDisplay';
import {
    getCredentialKindLabel,
    isHostAssignableCredentialKind,
    isLocalOnlyCredential,
} from '../../../../vault/credentialTypes';
import type { VaultItem } from '../../../../vault/ipc';
import { Button } from '../../../ui/Button';
import { IconButton } from '../../../ui/IconButton.js';

export interface VaultItemActions {
    onInspect: (itemId: string) => void;
    onAssign: (itemId: string) => void;
    onRotate: (itemId: string) => void;
    onHistory: (itemId: string) => void;
    onDelete: (itemId: string, label: string) => void;
    onSyncItem: (itemId: string, label: string) => void;
}

interface VaultItemRowProps {
    item: VaultItem;
    actions: RefObject<VaultItemActions>;
    showHostAddressesInLists: boolean;
    assignedCount: number;
    canSyncItems: boolean;
    syncBusy: boolean;
    syncing: boolean;
}

/** Render only privacy-filtered credential metadata and dispatch actions by the original item ID. */
export const VaultItemRow = memo(function VaultItemRow({
    item,
    actions,
    showHostAddressesInLists,
    assignedCount,
    canSyncItems,
    syncBusy,
    syncing,
}: VaultItemRowProps) {
    const displayLabel = formatPrivacyAwareLabel(item.label, showHostAddressesInLists);
    const syncTitle = syncBusy
        ? syncing
            ? 'Syncing to cloud provider'
            : 'Another credential is syncing'
        : canSyncItems
          ? 'Sync credential to cloud provider'
          : 'Connect provider + set up Google encryption first';
    return (
        <div className="flex items-center justify-between px-4 py-3 group [contain:layout_paint] transition-colors hover:bg-app-surface/20">
            <div className="min-w-0">
                <button
                    type="button"
                    onClick={() => actions.current.onInspect(item.id)}
                    aria-label={`Inspect ${displayLabel}`}
                    title={`Inspect ${displayLabel}`}
                    className="block min-w-0 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-app-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-app-panel"
                >
                    <p className="text-sm text-app-text font-medium truncate hover:text-app-accent transition-colors">
                        {displayLabel}
                    </p>
                </button>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-app-muted">
                        {getCredentialKindLabel(item.kind)}
                    </span>
                    {item.hasPassphraseField && (
                        <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-app-warning">
                            Passphrase attached
                        </span>
                    )}
                    {item.secretFieldCount > 1 && (
                        <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-300">
                            {item.secretFieldCount} secret fields
                        </span>
                    )}
                    {isLocalOnlyCredential(item) && (
                        <span className="rounded-full border border-violet-500/25 bg-violet-500/10 px-1.5 py-0.5 text-[10px] text-violet-300">
                            Local only
                        </span>
                    )}
                    <span className="rounded-full border border-app-border/50 bg-app-surface/20 px-1.5 py-0.5 text-[10px] text-app-muted">
                        {assignedCount} host
                        {assignedCount === 1 ? '' : 's'}
                    </span>
                    <span className="rounded-full border border-app-border/50 bg-app-surface/20 px-1.5 py-0.5 text-[10px] text-app-muted">
                        rev {item.revision}
                    </span>
                </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1">
                {isHostAssignableCredentialKind(item.kind) && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => actions.current.onAssign(item.id)}
                        className="h-7 gap-1 px-2 text-[11px]"
                    >
                        Assign
                    </Button>
                )}
                {!isLocalOnlyCredential(item) && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => actions.current.onSyncItem(item.id, item.label)}
                        disabled={!canSyncItems || syncBusy}
                        className="h-7 gap-1 px-2 text-[11px]"
                        title={syncTitle}
                        aria-label={syncing ? `Syncing ${displayLabel}` : `Sync ${displayLabel}`}
                    >
                        <Upload size={12} />
                        {syncing ? 'Syncing…' : 'Sync'}
                    </Button>
                )}
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => actions.current.onRotate(item.id)}
                    className="h-7 gap-1 px-2 text-[11px]"
                >
                    Rotate
                </Button>
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => actions.current.onHistory(item.id)}
                    className="h-7 gap-1 px-2 text-[11px]"
                    title="View revision history"
                    aria-label={`View history for ${displayLabel}`}
                >
                    <History size={12} />
                    History
                </Button>
                <IconButton
                    size="custom"
                    variant="ghost"
                    type="button"
                    onClick={() => actions.current.onDelete(item.id, item.label)}
                    className="focus:opacity-100 focus-visible:opacity-100 focus:outline-none focus:ring-2 focus:ring-red-400/40 p-1.5 rounded-md text-[var(--color-app-muted)] hover:text-app-danger hover:bg-red-400/10 transition-all"
                    title="Delete item"
                    label={`Delete ${displayLabel}`}
                    icon={
                        <>
                            <Trash2 size={14} />
                        </>
                    }
                />
            </div>
        </div>
    );
});
