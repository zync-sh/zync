import { Download, RefreshCw, Upload } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '../../../../lib/utils';
import type { SyncDomainStatusLike } from '../../../../vault/syncDomainUi';
import { domainStatusCopy } from '../../../../vault/syncDomainUi';
import { Button } from '../../../ui/Button';
import { InfoButton } from '../../../ui/InfoButton';

export interface SyncDomainRowProps {
    label: string;
    description: string;
    hint?: string;
    enabled: boolean;
    status?: SyncDomainStatusLike;
    isUpdatingPolicy: boolean;
    isActionBlocked: boolean;
    syncDisabled: boolean;
    restoreDisabled: boolean;
    isSyncing: boolean;
    isRestoring: boolean;
    syncLabel?: string;
    restoreLabel?: string;
    restoreVariant?: 'primary' | 'secondary' | 'ghost';
    extraActions?: ReactNode;
    labelActions?: ReactNode;
    gateMessage?: string;
    onToggleEnabled: () => void;
    onSync: () => void;
    onRestore: () => void;
    onOpen?: () => void;
    footer?: ReactNode;
}

/** Present the availability, progress and actions of one sync domain. */
export function SyncDomainRow({
    label,
    description,
    hint,
    enabled,
    status,
    isUpdatingPolicy,
    isActionBlocked,
    syncDisabled,
    restoreDisabled,
    isSyncing,
    isRestoring,
    syncLabel = 'Upload',
    restoreLabel = 'Restore',
    restoreVariant = 'secondary',
    extraActions,
    labelActions,
    gateMessage,
    onToggleEnabled,
    onSync,
    onRestore,
    onOpen,
    footer,
}: SyncDomainRowProps) {
    const hasError = Boolean(status?.lastError);

    const syncToggleButton = (
        <Button
            variant={enabled ? 'secondary' : 'ghost'}
            size="sm"
            onClick={onToggleEnabled}
            disabled={isUpdatingPolicy || isActionBlocked}
            className="shrink-0 gap-1.5"
            aria-label={`${label}: backup ${enabled ? 'enabled' : 'disabled'}`}
            aria-pressed={enabled}
        >
            {isUpdatingPolicy ? (
                <RefreshCw
                    size={14}
                    className="animate-spin"
                />
            ) : null}
            {enabled ? 'Backup enabled' : 'Backup disabled'}
        </Button>
    );

    return (
        <div
            className="px-4 py-3"
            role="group"
            aria-label={label}
            data-sync-domain-row=""
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        {onOpen ? (
                            <Button
                                variant="ghost"
                                size="custom"
                                onClick={onOpen}
                                aria-label={`Manage ${label.toLowerCase()}`}
                                className="p-0 text-sm font-medium text-app-text hover:bg-transparent hover:underline"
                            >
                                {label}
                            </Button>
                        ) : (
                            <p className="text-sm font-medium text-app-text">{label}</p>
                        )}
                        <InfoButton
                            label={`About ${label.toLowerCase()}`}
                            content={[description, hint].filter(Boolean).join(' ')}
                        />
                        {labelActions}
                    </div>
                    <p
                        className={cn(
                            'mt-1 text-xs break-words',
                            hasError ? 'text-app-danger' : 'text-app-muted',
                        )}
                        role={hasError ? 'status' : undefined}
                    >
                        {domainStatusCopy(status)}
                    </p>
                    {gateMessage && (
                        <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--color-app-muted)]">
                            {gateMessage}
                        </p>
                    )}
                </div>

                <div className="flex w-full shrink-0 flex-wrap items-center justify-start gap-1.5 sm:w-auto sm:justify-end">
                    {syncToggleButton}
                    {extraActions}
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onSync}
                        disabled={syncDisabled}
                        className="gap-1.5"
                    >
                        {isSyncing ? (
                            <RefreshCw
                                size={14}
                                className="animate-spin"
                            />
                        ) : (
                            <Upload size={14} />
                        )}
                        {syncLabel}
                    </Button>
                    <Button
                        variant={restoreVariant}
                        size="sm"
                        onClick={onRestore}
                        disabled={restoreDisabled}
                        className="gap-1.5"
                    >
                        {isRestoring ? (
                            <RefreshCw
                                size={14}
                                className="animate-spin"
                            />
                        ) : (
                            <Download size={14} />
                        )}
                        {restoreLabel}
                    </Button>
                </div>
            </div>
            {footer}
        </div>
    );
}
