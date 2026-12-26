import { type NativeFileTransferReceipt, nativeFileTransferReceipt } from './nativeFileTransfer';

// Only the native journal's open-lock failure is transient. Never retry a
// malformed receipt, an unreadable journal, or a transfer operation itself.
const JOURNAL_LOCKED =
    'Transfer recovery history unavailable: Database already open. Cannot acquire lock.';
const RETRY_DELAYS_MS = [250, 750, 2000];

/** End the backoff immediately when the subscribing view goes away. */
function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        const timer = setTimeout(finish, delay);
        /** Release both timer and abort listener regardless of which fires first. */
        function finish() {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
        }
        signal.addEventListener('abort', finish, { once: true });
    });
}

/** Restore a validated snapshot through the store's existing live-event safeguards. */
export async function restoreTransferHistory(
    read: () => Promise<unknown>,
    receive: (receipt: NativeFileTransferReceipt) => void,
    signal: AbortSignal,
): Promise<void> {
    for (let attempt = 0; !signal.aborted; attempt++) {
        let history: unknown;
        try {
            history = await read();
        } catch (error) {
            if (signal.aborted) {
                return;
            }
            const delay = RETRY_DELAYS_MS[attempt];
            const message = error instanceof Error ? error.message : error;
            if (message !== JOURNAL_LOCKED || delay === undefined) {
                throw error;
            }
            await waitForRetry(delay, signal);
            continue;
        }
        if (signal.aborted) {
            return;
        }
        if (!Array.isArray(history) || history.length > 256) {
            throw new Error('Invalid transfer recovery history');
        }
        for (const receipt of history.map(nativeFileTransferReceipt)) {
            receive(receipt);
        }
        return;
    }
}
