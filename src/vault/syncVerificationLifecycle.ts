/** Match the native five-minute lease; native commands enforce freshness independently of this timer. */
export const SYNC_VERIFICATION_INTERVAL_MS = 5 * 60 * 1000;

interface VerificationLifecycleOptions {
    target: Pick<
        Window,
        'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'
    >;
    document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
    shouldVerify: () => boolean;
    refresh: () => Promise<void>;
}

/** Recheck remembered unlock on resume and while visible, coalescing duplicate focus/visibility events. */
export function installSyncVerificationLifecycle({
    target,
    document,
    shouldVerify,
    refresh,
}: VerificationLifecycleOptions): () => void {
    let timer: number | undefined;
    let pending = false;
    let disposed = false;
    let active = false;
    let resumePending = false;

    /** Finish an old read before checking an activation that occurred while that read was pending. */
    const verify = async (): Promise<void> => {
        if (disposed || pending || document.visibilityState !== 'visible' || !shouldVerify()) {
            return;
        }
        pending = true;
        try {
            await refresh();
        } catch {
            // The readiness store owns the user-facing error; never leave an unhandled background rejection.
        } finally {
            pending = false;
            if (resumePending) {
                resumePending = false;
                void verify();
            }
        }
    };

    /** Hidden windows consume no verification timers; elapsed leases are checked on the next visible activation. */
    const schedule = () => {
        if (timer !== undefined) {
            target.clearTimeout(timer);
            timer = undefined;
        }
        if (!disposed && document.visibilityState === 'visible') {
            timer = target.setTimeout(() => {
                timer = undefined;
                void verify().finally(schedule);
            }, SYNC_VERIFICATION_INTERVAL_MS);
        }
    };

    /** Coalesce focus and visibility notifications from one activation, retaining a fresh follow-up if needed. */
    const resume = () => {
        if (document.visibilityState !== 'visible') {
            active = false;
        } else if (!active) {
            active = true;
            if (pending) {
                resumePending = true;
            } else {
                void verify();
            }
        }
        schedule();
    };
    /** A later focus is a new activation even when the window remained visible during blur. */
    const suspend = () => {
        active = false;
    };
    target.addEventListener('focus', resume);
    target.addEventListener('blur', suspend);
    document.addEventListener('visibilitychange', resume);
    schedule();

    return () => {
        disposed = true;
        if (timer !== undefined) {
            target.clearTimeout(timer);
        }
        target.removeEventListener('focus', resume);
        target.removeEventListener('blur', suspend);
        document.removeEventListener('visibilitychange', resume);
    };
}
