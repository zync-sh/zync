import { KeyRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { SyncCollectionUnlockArgs } from '../../../../vault/syncIpc';
import { SYNC_PASSPHRASE_MIN_LENGTH } from '../../../../vault/syncPassphrase';
import { SecretField } from '../../../vault/SecretField';
import { UnlockModalShell } from '../../../vault/UnlockModalShell';
import { RememberGoogleUnlock } from './googleEncryption/RememberGoogleUnlock';

type UnlockMode = 'passphrase' | 'recovery-key';

interface SyncCollectionUnlockModalProps {
    isOpen: boolean;
    isSubmitting: boolean;
    hasRecoveryKey: boolean;
    rememberOnDevice?: boolean;
    keyCacheTtlSecs?: number;
    onClose: () => void;
    onSubmit: (args: SyncCollectionUnlockArgs) => Promise<void>;
}

/** Unlock Google encryption using a native secret and an explicit device retention choice. */
export function SyncCollectionUnlockModal({
    isOpen,
    isSubmitting,
    hasRecoveryKey,
    rememberOnDevice = false,
    keyCacheTtlSecs,
    onClose,
    onSubmit,
}: SyncCollectionUnlockModalProps) {
    const [mode, setMode] = useState<UnlockMode>('passphrase');
    const [secret, setSecret] = useState('');
    const [showSecret, setShowSecret] = useState(false);
    const [error, setError] = useState('');
    const [remember, setRemember] = useState(rememberOnDevice);

    useEffect(() => {
        if (isOpen) {
            setRemember(rememberOnDevice);
        }
    }, [isOpen, rememberOnDevice]);

    /** Remove entered secrets and errors when this prompt is dismissed. */
    const resetModalState = () => {
        setMode('passphrase');
        setSecret('');
        setShowSecret(false);
        setError('');
    };

    useEffect(() => {
        if (!isOpen) {
            resetModalState();
        }
    }, [isOpen]);

    const canSubmit = useMemo(() => {
        if (isSubmitting) {
            return false;
        }
        const trimmed = secret.trim();
        return mode === 'passphrase'
            ? trimmed.length >= SYNC_PASSPHRASE_MIN_LENGTH
            : trimmed.length > 0;
    }, [isSubmitting, mode, secret]);

    /** Clear the prompt before handing dismissal back to its owner. */
    const handleClose = () => {
        resetModalState();
        onClose();
    };

    /** Validate and submit the chosen secret together with the device unlock preference. */
    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');

        const trimmed = secret.trim();
        if (mode === 'passphrase' && trimmed.length < SYNC_PASSPHRASE_MIN_LENGTH) {
            setError(
                `Google encryption passphrase must be at least ${SYNC_PASSPHRASE_MIN_LENGTH} characters.`,
            );
            return;
        }
        if (mode === 'recovery-key' && !trimmed) {
            setError('Enter the Google encryption recovery key.');
            return;
        }

        try {
            await onSubmit(
                mode === 'recovery-key'
                    ? { recoveryKey: trimmed, rememberOnDevice: remember }
                    : { passphrase: trimmed, rememberOnDevice: remember },
            );
            handleClose();
        } catch (submissionError) {
            const message =
                submissionError instanceof Error
                    ? submissionError.message
                    : String(submissionError);
            setError(message);
        }
    };

    return (
        <UnlockModalShell
            isOpen={isOpen}
            onClose={handleClose}
            title="Unlock Google Encryption"
            subtitle="Unlock this device's Google encryption key for sync and restore."
            mode={mode}
            modeOptions={[
                { value: 'passphrase', label: 'Passphrase' },
                { value: 'recovery-key', label: 'Recovery Key', disabled: !hasRecoveryKey },
            ]}
            onModeChange={setMode}
            hintText={
                mode === 'passphrase' && hasRecoveryKey ? (
                    <>
                        Forgot passphrase? Switch to{' '}
                        <span className="text-[var(--color-app-text)] font-medium">
                            Recovery Key
                        </span>
                        .
                    </>
                ) : !hasRecoveryKey && mode === 'passphrase' ? (
                    'Recovery key is not configured for Google encryption.'
                ) : undefined
            }
            details={
                <div className="rounded-lg border border-[var(--color-app-border)]/50 bg-[var(--color-app-surface)]/20 p-3 text-[11px] text-[var(--color-app-muted)] leading-relaxed">
                    <div className="flex items-center gap-2 text-[var(--color-app-text)] mb-1">
                        <KeyRound size={12} />
                        Security note
                    </div>
                    This unlocks only Google encryption on this device. It does not upload your
                    passphrase or recovery key.
                </div>
            }
            error={error}
            isSubmitting={isSubmitting}
            submitDisabled={!canSubmit}
            submitLabel={isSubmitting ? 'Unlocking…' : 'Unlock'}
            onSubmit={handleSubmit}
        >
            <SecretField
                label={mode === 'recovery-key' ? 'Recovery Key' : 'Passphrase'}
                value={secret}
                onChange={setSecret}
                showSecret={showSecret}
                onToggleShow={() => setShowSecret((value) => !value)}
                autoFocus
                autoComplete={mode === 'recovery-key' ? 'off' : 'current-password'}
                placeholder={mode === 'recovery-key' ? 'Enter recovery key' : 'Enter passphrase'}
            />
            <RememberGoogleUnlock
                checked={remember}
                onChange={setRemember}
                disabled={isSubmitting}
                ttlSecs={keyCacheTtlSecs}
            />
        </UnlockModalShell>
    );
}
