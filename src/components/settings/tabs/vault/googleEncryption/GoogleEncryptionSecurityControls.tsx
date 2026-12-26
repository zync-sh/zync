import { useRef, useState } from 'react';

import { useAppStore } from '../../../../../store/useAppStore';
import { parseSyncInvokeError } from '../../../../../vault/syncError';
import {
    type SyncCollectionChangePassphraseArgs,
    type SyncCollectionStatus,
    syncIpc,
} from '../../../../../vault/syncIpc';
import { Button } from '../../../../ui/Button';
import { GooglePassphraseModal } from './GooglePassphraseModal';

interface GoogleEncryptionSecurityControlsProps {
    collection: SyncCollectionStatus | null;
    connected: boolean;
    disabled: boolean;
    onChanged: (status: SyncCollectionStatus) => Promise<void>;
    onPendingChange: (pending: boolean) => void;
}

/** Manage Google encryption secrets without coupling them to local Vault security actions. */
export function GoogleEncryptionSecurityControls({
    collection,
    connected,
    disabled,
    onChanged,
    onPendingChange,
}: GoogleEncryptionSecurityControlsProps) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const inFlight = useRef(false);
    const showConfirmDialog = useAppStore((state) => state.showConfirmDialog);
    const showToast = useAppStore((state) => state.showToast);

    /** Change the authenticated backup passphrase and refresh provider readiness on success. */
    const change = async (args: SyncCollectionChangePassphraseArgs) => {
        if (disabled || inFlight.current) {
            throw new Error('Another backup operation is running. Try again when it finishes.');
        }
        inFlight.current = true;
        setPending(true);
        onPendingChange(true);
        try {
            const status = await syncIpc.collectionChangePassphrase('google', args);
            showToast('success', 'Google backup passphrase changed.');
            await onChanged(status);
        } catch (error) {
            throw new Error(parseSyncInvokeError(error).message);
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
            className="rounded-xl border border-app-border bg-app-surface/30 p-3 space-y-2"
            aria-label="Google backup encryption security"
        >
            <p className="text-xs font-medium text-app-text">Google backup encryption</p>
            <p className="text-xs text-app-muted">
                {!collection.keyCached
                    ? 'Google encryption is locked on this device.'
                    : collection.rememberOnDevice === false
                      ? 'Unlock is kept only for this app session.'
                      : 'Unlock is remembered on this device until its unlock period expires.'}
            </p>
            <div className="flex flex-wrap gap-2">
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={disabled || pending || !connected || !collection.keyCached}
                    onClick={() => setOpen(true)}
                >
                    Change backup passphrase
                </Button>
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
            <GooglePassphraseModal
                isOpen={open}
                isSubmitting={pending}
                onClose={() => setOpen(false)}
                onSubmit={change}
            />
        </section>
    );
}
