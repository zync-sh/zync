import { useEffect, useRef, useState } from 'react';

import { parseSyncInvokeError } from '../../../../../vault/syncError';
import type { SyncCollectionChangePassphraseArgs } from '../../../../../vault/syncIpc';
import { SYNC_PASSPHRASE_MIN_LENGTH } from '../../../../../vault/syncPassphrase';
import { Button } from '../../../../ui/Button';
import { Input } from '../../../../ui/Input';
import { Modal } from '../../../../ui/Modal';

interface GooglePassphraseModalProps {
    isOpen: boolean;
    isSubmitting: boolean;
    onClose: () => void;
    onSubmit: (args: SyncCollectionChangePassphraseArgs) => Promise<boolean>;
}

/** Collect and clear replacement secrets while preserving the dialog after failed changes. */
export function GooglePassphraseModal({
    isOpen,
    isSubmitting,
    onClose,
    onSubmit,
}: GooglePassphraseModalProps) {
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [error, setError] = useState('');
    const inFlight = useRef(false);
    useEffect(() => {
        if (!isOpen) {
            setCurrent('');
            setNext('');
            setConfirmation('');
            setError('');
        }
    }, [isOpen]);
    const valid =
        current.trim().length >= SYNC_PASSPHRASE_MIN_LENGTH &&
        next.trim().length >= SYNC_PASSPHRASE_MIN_LENGTH &&
        next.trim() === confirmation.trim() &&
        next.trim() !== current.trim();

    /** Submit once, retaining actionable errors and clearing secrets only after confirmed success. */
    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!valid || isSubmitting || inFlight.current) {
            return;
        }
        inFlight.current = true;
        setError('');
        try {
            if (await onSubmit({ currentPassphrase: current.trim(), newPassphrase: next.trim() })) {
                onClose();
            }
        } catch (failure) {
            setError(parseSyncInvokeError(failure).message);
        } finally {
            inFlight.current = false;
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={() => {
                if (!isSubmitting && !inFlight.current) {
                    onClose();
                }
            }}
            title="Change Google Backup Passphrase"
            width="max-w-md"
        >
            <form
                onSubmit={submit}
                className="space-y-4"
            >
                <p className="text-xs text-app-muted">
                    Your backed-up records and recovery key stay unchanged. Other devices may need
                    the new passphrase when they next unlock. This does not revoke access from other
                    devices or older backup copies.
                </p>
                <Input
                    label="Current backup passphrase"
                    type="password"
                    autoComplete="current-password"
                    autoFocus
                    value={current}
                    onChange={(event) => {
                        setCurrent(event.target.value);
                        setError('');
                    }}
                    disabled={isSubmitting}
                />
                <Input
                    label="New backup passphrase"
                    type="password"
                    autoComplete="new-password"
                    value={next}
                    onChange={(event) => {
                        setNext(event.target.value);
                        setError('');
                    }}
                    disabled={isSubmitting}
                />
                <Input
                    label="Confirm new backup passphrase"
                    type="password"
                    autoComplete="new-password"
                    value={confirmation}
                    onChange={(event) => {
                        setConfirmation(event.target.value);
                        setError('');
                    }}
                    disabled={isSubmitting}
                />
                <p className="text-xs text-app-muted">
                    Use at least {SYNC_PASSPHRASE_MIN_LENGTH} characters. This does not change your
                    local Vault or Google account password.
                </p>
                {error && (
                    <p
                        role="alert"
                        className="text-xs text-control-danger"
                    >
                        {error}
                    </p>
                )}
                <div className="flex justify-end gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={onClose}
                        disabled={isSubmitting}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        isLoading={isSubmitting}
                        disabled={!valid}
                    >
                        Change passphrase
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
