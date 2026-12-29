import { useId } from 'react';

import { cn } from '../../../../lib/utils';
import { Button } from '../../../ui/Button';
import { Modal } from '../../../ui/Modal';
import { Switch } from '../../../ui/Switch';

const CHECKBOX_CLASS =
    'mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--color-app-border)] bg-[var(--color-app-surface)] text-app-accent focus:ring-control-focus';

interface ConnectionsRestoreBundleModalProps {
    isOpen: boolean;
    onClose: () => void;
    includeTunnels: boolean;
    includeHostSnippets: boolean;
    includeReferencedCredentials: boolean;
    tunnelsEnabled: boolean;
    snippetsEnabled: boolean;
    isUpdatingPolicy: boolean;
    isActionBlocked: boolean;
    onSetTunnelsEnabled: (enabled: boolean) => void;
    onSetSnippetsEnabled: (enabled: boolean) => void;
    onIncludeTunnelsChange: (value: boolean) => void;
    onIncludeHostSnippetsChange: (value: boolean) => void;
    onIncludeReferencedCredentialsChange: (value: boolean) => void;
    relatedActions: {
        disabled: boolean;
        uploadTunnels: () => void;
        restoreTunnels: () => void;
        uploadHostSnippets: () => void;
        restoreHostSnippets: () => void;
    };
}

/** Explain a category always included in the restore. */
function BundleIncludedRow({ label, hint }: { label: string; hint?: string }) {
    return (
        <div className="flex items-start gap-3 px-1 py-2 opacity-90">
            <input
                type="checkbox"
                checked
                disabled
                aria-label={`${label} (always included)`}
                className={CHECKBOX_CLASS}
            />
            <span className="min-w-0">
                <span className="block text-sm text-[var(--color-app-text)]">{label}</span>
                {hint && (
                    <span className="mt-0.5 block text-xs text-[var(--color-app-muted)]">
                        {hint}
                    </span>
                )}
            </span>
        </div>
    );
}

/** Allow selection of an optional restore category. */
function BundleCheckboxRow({
    checked,
    onChange,
    label,
    hint,
    disabled,
}: {
    checked: boolean;
    onChange?: (checked: boolean) => void;
    label: string;
    hint?: string;
    disabled?: boolean;
}) {
    const descriptionId = useId();
    return (
        <label
            className={cn(
                'flex items-start gap-3 rounded-lg px-1 py-2',
                disabled
                    ? 'cursor-not-allowed opacity-50'
                    : 'cursor-pointer hover:bg-[var(--color-app-surface)]/35',
            )}
        >
            <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                aria-label={label}
                aria-describedby={hint ? descriptionId : undefined}
                onChange={(event) => onChange?.(event.target.checked)}
                className={CHECKBOX_CLASS}
            />
            <span className="min-w-0">
                <span className="block text-sm text-[var(--color-app-text)]">{label}</span>
                {hint && (
                    <span
                        id={descriptionId}
                        className="mt-0.5 block text-xs text-[var(--color-app-muted)]"
                    >
                        {hint}
                    </span>
                )}
            </span>
        </label>
    );
}

/** Summarize the contents of a connections restore bundle. */
export function formatRestoreBundleSummary(
    includeTunnels: boolean,
    includeHostSnippets: boolean,
    includeReferencedCredentials: boolean,
    tunnelsEnabled: boolean,
    snippetsEnabled: boolean,
): string {
    const parts = ['host definitions'];
    if (tunnelsEnabled && includeTunnels) {
        parts.push('tunnels');
    }
    if (snippetsEnabled && includeHostSnippets) {
        parts.push('host snippets');
    }
    if (includeReferencedCredentials) {
        parts.push('referenced creds');
    }
    return `Restore includes ${parts.join(', ')}`;
}

/** Choose the data to include in a connections restore. */
export function ConnectionsRestoreBundleModal({
    isOpen,
    onClose,
    includeTunnels,
    includeHostSnippets,
    includeReferencedCredentials,
    tunnelsEnabled,
    snippetsEnabled,
    isUpdatingPolicy,
    isActionBlocked,
    onSetTunnelsEnabled,
    onSetSnippetsEnabled,
    onIncludeTunnelsChange,
    onIncludeHostSnippetsChange,
    onIncludeReferencedCredentialsChange,
    relatedActions,
}: ConnectionsRestoreBundleModalProps) {
    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Host backup options"
            subtitle="Backup categories are saved immediately. Restore choices apply to the next host restore."
            width="max-w-md"
        >
            <div className="mb-4 space-y-2 border-b border-app-border pb-4">
                <h3 className="text-xs font-medium text-app-muted">Backup categories</h3>
                <Switch
                    label="Back up tunnels"
                    checked={tunnelsEnabled}
                    onCheckedChange={onSetTunnelsEnabled}
                    disabled={isUpdatingPolicy || isActionBlocked}
                    showLabel
                />
                <Switch
                    label="Back up snippets"
                    checked={snippetsEnabled}
                    onCheckedChange={onSetSnippetsEnabled}
                    disabled={isUpdatingPolicy || isActionBlocked}
                    showLabel
                    description="Shared by host snippets and the Global snippets row."
                />
            </div>
            <div className="space-y-0.5">
                <h3 className="mb-2 text-xs font-medium text-app-muted">Restore contents</h3>
                <BundleIncludedRow
                    label="Host definitions"
                    hint="Always restored. Tunnels and snippets need host records on this device."
                />
                <BundleCheckboxRow
                    checked={includeTunnels}
                    onChange={onIncludeTunnelsChange}
                    label="Tunnels for restored hosts"
                    hint={tunnelsEnabled ? undefined : 'Tunnels domain is disabled'}
                    disabled={!tunnelsEnabled}
                />
                <BundleCheckboxRow
                    checked={includeHostSnippets}
                    onChange={onIncludeHostSnippetsChange}
                    label="Host-scoped snippets"
                    hint={snippetsEnabled ? undefined : 'Snippets domain is disabled'}
                    disabled={!snippetsEnabled}
                />
                <BundleCheckboxRow
                    checked={includeReferencedCredentials}
                    onChange={onIncludeReferencedCredentialsChange}
                    label="Referenced vault credentials"
                    hint="Only credentials referenced by your hosts, rather than your full vault library."
                />
            </div>
            <div className="mt-4 space-y-3 border-t border-app-border pt-4">
                <h3 className="text-xs font-medium text-app-muted">
                    Independent related-data backups
                </h3>
                <p className="text-xs text-app-muted">
                    Use these with hosts already on this device, including when host backup is
                    disabled.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-app-text">Tunnels</span>
                    <div className="flex gap-2">
                        <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Upload tunnels"
                            onClick={relatedActions.uploadTunnels}
                            disabled={relatedActions.disabled || !tunnelsEnabled}
                        >
                            Upload
                        </Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            aria-label="Restore tunnels"
                            onClick={relatedActions.restoreTunnels}
                            disabled={relatedActions.disabled || !tunnelsEnabled}
                        >
                            Restore
                        </Button>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-app-text">Host snippets</span>
                    <div className="flex gap-2">
                        <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Upload host snippets"
                            onClick={relatedActions.uploadHostSnippets}
                            disabled={relatedActions.disabled || !snippetsEnabled}
                        >
                            Upload
                        </Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            aria-label="Restore host snippets"
                            onClick={relatedActions.restoreHostSnippets}
                            disabled={relatedActions.disabled || !snippetsEnabled}
                        >
                            Restore
                        </Button>
                    </div>
                </div>
            </div>
            <div className="mt-5 flex justify-end">
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={onClose}
                >
                    Done
                </Button>
            </div>
        </Modal>
    );
}
