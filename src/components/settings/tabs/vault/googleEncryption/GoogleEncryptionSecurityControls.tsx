import { ChevronDown, KeyRound, LockKeyhole, Shield, UnlockKeyhole } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { useAppStore } from '../../../../../store/useAppStore';
import { parseSyncInvokeError } from '../../../../../vault/syncError';
import {
    type SyncCollectionChangePassphraseArgs,
    type SyncCollectionStatus,
    syncIpc,
} from '../../../../../vault/syncIpc';
import { Button } from '../../../../ui/Button';
import { InfoButton } from '../../../../ui/InfoButton';
import { GooglePassphraseModal } from './GooglePassphraseModal';
import { useGoogleSecurityConflict } from './useGoogleSecurityConflict';

interface GoogleEncryptionSecurityControlsProps {
    collection: SyncCollectionStatus | null;
    connected: boolean;
    disabled: boolean;
    onChanged: (status: SyncCollectionStatus) => Promise<void>;
    onPendingChange: (pending: boolean) => void;
    onLock?: () => void;
    onUnlock?: () => void;
    onRegenerateRecoveryKey?: (acceptRemoteChanges?: boolean) => void | Promise<void>;
    isLocking?: boolean;
    isUnlocking?: boolean;
    isRegeneratingRecoveryKey?: boolean;
}

/** Manage Google encryption secrets without coupling them to local Vault security actions. */
export function GoogleEncryptionSecurityControls({
    collection,
    connected,
    disabled,
    onChanged,
    onPendingChange,
    onLock,
    onUnlock,
    onRegenerateRecoveryKey,
    isLocking = false,
    isUnlocking = false,
    isRegeneratingRecoveryKey = false,
}: GoogleEncryptionSecurityControlsProps) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const managementId = useId();
    const inFlight = useRef(false);
    const showConfirmDialog = useAppStore((state) => state.showConfirmDialog);
    const showToast = useAppStore((state) => state.showToast);
    const conflict = useGoogleSecurityConflict(onChanged);

    /** Change the authenticated backup passphrase and refresh provider readiness on success. */
    const change = async (args: SyncCollectionChangePassphraseArgs) => {
        if (disabled || inFlight.current) {
            throw new Error('Another backup operation is running. Try again when it finishes.');
        }
        inFlight.current = true;
        setPending(true);
        onPendingChange(true);
        try {
            return await conflict.run(async (acceptRemoteChanges) => {
                const status = await syncIpc.collectionChangePassphrase('google', {
                    ...args,
                    acceptRemoteChanges,
                });
                showToast('success', 'Google backup passphrase changed.');
                await onChanged(status);
            });
        } finally {
            inFlight.current = false;
            setPending(false);
            onPendingChange(false);
        }
    };

    /** Keep recovery conflicts in the same explicit-choice flow as passphrase changes. */
    const regenerate = async () => {
        if (disabled || inFlight.current || !onRegenerateRecoveryKey) {
            return;
        }
        inFlight.current = true;
        setPending(true);
        onPendingChange(true);
        try {
            await conflict.run(async (acceptRemoteChanges) =>
                onRegenerateRecoveryKey(acceptRemoteChanges),
            );
        } catch (error) {
            showToast('error', parseSyncInvokeError(error).message);
        } finally {
            inFlight.current = false;
            setPending(false);
            onPendingChange(false);
        }
    };

    /** Confirm before removing both remembered and current-session unlock material. */
    const forget = async () => {
        if (disabled || inFlight.current) {
            return;
        }
        inFlight.current = true;
        setPending(true);
        onPendingChange(true);
        try {
            const confirmed = await showConfirmDialog({
                title: 'Forget Google encryption on this device?',
                message:
                    'Remove this device’s unlock key and lock Google encryption. Your Drive backup and local Vault stay intact. You will need the backup passphrase or recovery key to unlock again.',
                confirmText: 'Forget this device',
                variant: 'danger',
            });
            if (!confirmed) {
                return;
            }
            const status = await syncIpc.collectionForgetKey('google');
            showToast('success', 'Google encryption unlock forgotten on this device.');
            await onChanged(status);
        } catch (error) {
            showToast('error', parseSyncInvokeError(error).message);
        } finally {
            inFlight.current = false;
            setPending(false);
            onPendingChange(false);
        }
    };

    if (!collection?.configured) {
        return null;
    }
    return (
        <section
            className="rounded-xl border border-app-border bg-app-surface/25 p-4 space-y-3"
            aria-label="Google backup encryption security"
        >
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                        <Shield
                            size={14}
                            className="shrink-0 text-app-muted"
                            aria-hidden="true"
                        />
                        <p className="text-sm font-medium text-app-text">
                            Encryption {collection.keyCached ? 'unlocked' : 'locked'}
                        </p>
                        <InfoButton
                            label="About Google backup encryption"
                            content="Your Google backup passphrase is separate from Local Vault. Unlock is verified against the current settings on Drive and expires after the configured unlock period. Remembered unlock is rechecked while the app is open and when you return. A fresh check requires an internet connection. Forget this device removes only this device’s unlock key; your encrypted backups remain on Drive."
                        />
                    </div>
                    <p className="mt-1 text-xs text-app-muted">
                        {!collection.keyCached
                            ? 'Unlock to upload or restore backups.'
                            : collection.rememberOnDevice === false
                              ? 'Unlocked for this app session.'
                              : 'Unlock remembered on this device.'}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {collection.keyCached && onLock && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onLock}
                            disabled={disabled || pending}
                            isLoading={isLocking}
                            className="gap-1.5"
                        >
                            {!isLocking && <LockKeyhole size={14} />} Lock Encryption
                        </Button>
                    )}
                    {!collection.keyCached && onUnlock && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onUnlock}
                            disabled={disabled || pending || !connected}
                            isLoading={isUnlocking}
                            className="gap-1.5"
                        >
                            {!isUnlocking && <UnlockKeyhole size={14} />} Unlock Google Encryption
                        </Button>
                    )}
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpanded((value) => !value)}
                        aria-expanded={expanded}
                        aria-controls={managementId}
                        className="gap-1.5"
                    >
                        Manage encryption
                        <ChevronDown
                            size={14}
                            className={expanded ? 'rotate-180' : undefined}
                        />
                    </Button>
                </div>
            </div>
            {collection.verificationError && (
                <p
                    role="status"
                    className="break-words text-xs text-app-warning"
                >
                    {collection.verificationError}
                </p>
            )}
            <div
                id={managementId}
                hidden={!expanded}
                className={`${expanded ? 'flex' : 'hidden'} flex-wrap gap-2 border-t border-app-border/50 pt-3`}
            >
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={disabled || pending || !connected || !collection.keyCached}
                    onClick={() => setOpen(true)}
                >
                    Change backup passphrase
                </Button>
                {onRegenerateRecoveryKey && (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void regenerate()}
                        disabled={disabled || pending || !connected || !collection.keyCached}
                        isLoading={isRegeneratingRecoveryKey}
                        className="gap-1.5"
                    >
                        {!isRegeneratingRecoveryKey && <KeyRound size={14} />} Regenerate Recovery
                        Key
                    </Button>
                )}
                <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={disabled || pending}
                    onClick={() => void forget()}
                >
                    Forget this device
                </Button>
            </div>
            {conflict.dialog}
            <GooglePassphraseModal
                isOpen={open}
                isSubmitting={pending}
                onClose={() => setOpen(false)}
                onSubmit={change}
            />
        </section>
    );
}
