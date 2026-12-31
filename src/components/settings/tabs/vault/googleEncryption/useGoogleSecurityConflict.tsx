import { useEffect, useRef, useState } from 'react';

import { useAppStore } from '../../../../../store/useAppStore';
import { parseSyncInvokeError } from '../../../../../vault/syncError';
import { type SyncCollectionStatus, syncIpc } from '../../../../../vault/syncIpc';
import { Button } from '../../../../ui/Button';
import { Modal } from '../../../../ui/Modal';

type ConflictChoice = 'cancel' | 'refresh' | 'override';

/** Pause observed conflicts for an explicit choice; only a confirmed retry may rebase on Drive. */
export function useGoogleSecurityConflict(
    onChanged: (status: SyncCollectionStatus) => Promise<void>,
) {
    const [open, setOpen] = useState(false);
    const showToast = useAppStore((state) => state.showToast);
    const resolveChoice = useRef<((choice: ConflictChoice) => void) | null>(null);
    const disposed = useRef(false);
    useEffect(() => {
        disposed.current = false;
        return () => {
            disposed.current = true;
            const resolve = resolveChoice.current;
            resolveChoice.current = null;
            resolve?.('cancel');
        };
    }, []);

    /** Settle one waiting operation before dismissing its conflict prompt. */
    const choose = (choice: ConflictChoice) => {
        const resolve = resolveChoice.current;
        resolveChoice.current = null;
        setOpen(false);
        resolve?.(choice);
    };

    /** Keep authentication in the native action and never turn a failed write into an automatic override. */
    const run = async (action: (acceptRemoteChanges: boolean) => Promise<void>) => {
        let acceptRemoteChanges = false;
        for (;;) {
            if (disposed.current) {
                return false;
            }
            try {
                await action(acceptRemoteChanges);
                return true;
            } catch (error) {
                if (parseSyncInvokeError(error).code !== 'sync_collection_wrap_conflict') {
                    throw error;
                }
                if (disposed.current) {
                    return false;
                }
                const choice = await new Promise<ConflictChoice>((resolve) => {
                    resolveChoice.current = resolve;
                    setOpen(true);
                });
                if (choice === 'cancel') {
                    return false;
                }
                if (choice === 'refresh') {
                    const status = await syncIpc.collectionStatus('google', true);
                    await onChanged(status);
                    showToast(
                        status.verificationError ? 'error' : 'info',
                        status.verificationError ??
                            (status.keyCached
                                ? 'Drive encryption settings refreshed. Review your change and try again.'
                                : 'Drive encryption settings refreshed. Unlock Google encryption to continue.'),
                    );
                    return false;
                }
                acceptRemoteChanges = true;
            }
        }
    };

    const dialog = (
        <Modal
            isOpen={open}
            onClose={() => choose('cancel')}
            title="Google encryption settings changed"
            width="max-w-md"
        >
            <div className="space-y-4">
                <p className="text-sm text-app-text">
                    Another device changed the encryption settings on Drive. Refresh from Drive to
                    review the latest settings before trying again.
                </p>
                <p className="text-xs text-app-muted">
                    Override retries your change using the latest Drive settings and preserves the
                    other key. Avoid changing encryption settings on two devices at once. A change
                    made during the final save can still be overwritten.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                    <Button
                        variant="secondary"
                        onClick={() => choose('cancel')}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="danger"
                        onClick={() => choose('override')}
                    >
                        Override and continue
                    </Button>
                    <Button onClick={() => choose('refresh')}>Refresh from Drive</Button>
                </div>
            </div>
        </Modal>
    );
    return { run, dialog };
}
