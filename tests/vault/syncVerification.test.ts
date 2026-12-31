import assert from 'node:assert/strict';
import test from 'node:test';

import { SYNC_RECONNECT_REQUIRED_CODE } from '../../src/vault/syncError.js';
import {
    __resetSyncIpcInvokeForTests,
    __setSyncIpcInvokeForTests,
    normalizeProviderStatus,
    type SyncProvider,
    syncIpc,
} from '../../src/vault/syncIpc.js';
import {
    getProviderReadiness,
    requiresProviderReconnect,
} from '../../src/vault/syncProviderGate.js';
import {
    installSyncVerificationLifecycle,
    SYNC_VERIFICATION_INTERVAL_MS,
} from '../../src/vault/syncVerificationLifecycle.js';
import { useSyncReadinessStore } from '../../src/vault/useSyncReadinessStore.js';

const unlocked = {
    provider: 'google',
    configured: true,
    keyCached: true,
    hasRecoveryKey: true,
} as const;

/** Supply deterministic document events and timers without a real browser, Drive account or credential store. */
function lifecycleFixture(refresh: () => Promise<void>, shouldVerify = () => true) {
    const events = new EventTarget();
    const documentEvents = new EventTarget();
    let visibility: DocumentVisibilityState = 'visible';
    let nextTimer = 0;
    const timers = new Map<number, { handler: TimerHandler; delay?: number }>();
    const stop = installSyncVerificationLifecycle({
        target: {
            addEventListener: events.addEventListener.bind(events),
            removeEventListener: events.removeEventListener.bind(events),
            setTimeout: (handler: TimerHandler, delay?: number) => {
                const id = ++nextTimer;
                timers.set(id, { handler, delay });
                return id;
            },
            clearTimeout: (id?: number) => {
                if (id !== undefined) {
                    timers.delete(id);
                }
            },
        },
        document: {
            get visibilityState() {
                return visibility;
            },
            addEventListener: documentEvents.addEventListener.bind(documentEvents),
            removeEventListener: documentEvents.removeEventListener.bind(documentEvents),
        },
        refresh,
        shouldVerify,
    });
    return {
        timers,
        stop,
        focus: () => events.dispatchEvent(new Event('focus')),
        blur: () => events.dispatchEvent(new Event('blur')),
        /** Visibility transitions exercise the same resume path as native WebView activation. */
        show: (value: DocumentVisibilityState) => {
            visibility = value;
            documentEvents.dispatchEvent(new Event('visibilitychange'));
        },
        /** Fire the scheduled condition rather than waiting five real minutes in a regression test. */
        expire: () => {
            assert.equal(timers.size, 1);
            const [id, { handler, delay }] = [...timers][0];
            assert.equal(delay, SYNC_VERIFICATION_INTERVAL_MS);
            timers.delete(id);
            assert.equal(typeof handler, 'function');
            if (typeof handler === 'function') {
                handler();
            }
        },
    };
}

test('visible verification expires periodically and hidden windows stop their timers', async () => {
    let calls = 0;
    const fixture = lifecycleFixture(async () => {
        calls++;
    });
    try {
        assert.equal(calls, 0);
        fixture.expire();
        await Promise.resolve();
        await Promise.resolve();
        assert.equal(calls, 1);
        assert.equal(fixture.timers.size, 1);
        fixture.show('hidden');
        assert.equal(fixture.timers.size, 0);
        fixture.focus();
        assert.equal(calls, 1);
        fixture.show('visible');
        assert.equal(calls, 2);
        assert.equal(fixture.timers.size, 1);
    } finally {
        fixture.stop();
    }
    assert.equal(fixture.timers.size, 0);
});

test('only terminal authorization errors override connected state and require reconnect', () => {
    for (const code of [
        SYNC_RECONNECT_REQUIRED_CODE,
        'provider_http_failed',
        'oauth_token_refresh_failed',
        'sync_collection_key_wrap_parse_failed',
    ]) {
        const status = normalizeProviderStatus('google', {
            connected: true,
            email: 'fixture@example.test',
            lastSync: 123,
            lastErrorCode: code,
        });
        const terminal = code === SYNC_RECONNECT_REQUIRED_CODE;
        assert.equal(status.connected, !terminal);
        assert.equal(requiresProviderReconnect(status), terminal);
        assert.equal(getProviderReadiness(status, unlocked).isProviderReady, !terminal);
        assert.equal(status.lastSync, 123);
        assert.equal(status.email, 'fixture@example.test');
    }
});

test('a terminal grant found by collection verification wins over an earlier connected OAuth read', async (context) => {
    useSyncReadinessStore.setState(useSyncReadinessStore.getInitialState(), true);
    context.mock.method(syncIpc, 'status', async () => ({
        connected: true,
        email: 'fixture@example.test',
        lastSync: 123,
    }));
    context.mock.method(syncIpc, 'collectionStatus', async () => ({
        ...unlocked,
        keyCached: false,
        verificationError: 'Google sign-in expired. Reconnect Google Drive.',
        verificationErrorCode: SYNC_RECONNECT_REQUIRED_CODE,
    }));
    try {
        await useSyncReadinessStore.getState().refresh('google', true);
        const state = useSyncReadinessStore.getState();
        assert.equal(state.oauth?.connected, false);
        assert.equal(requiresProviderReconnect(state.oauth), true);
        assert.equal(state.readiness.isProviderReady, false);
        assert.equal(state.oauth?.lastSync, 123);
        assert.equal(state.oauth?.email, 'fixture@example.test');
    } finally {
        useSyncReadinessStore.setState(useSyncReadinessStore.getInitialState(), true);
    }
});

test('focus and visibility events coalesce while a forced verification is pending', async () => {
    let finish!: () => void;
    let calls = 0;
    const fixture = lifecycleFixture(() => {
        calls++;
        return new Promise<void>((resolve) => {
            finish = resolve;
        });
    });
    try {
        fixture.focus();
        fixture.focus();
        fixture.show('visible');
        assert.equal(calls, 1);
        finish();
        await Promise.resolve();
        fixture.blur();
        fixture.focus();
        assert.equal(calls, 2);
        fixture.stop();
        finish();
        await Promise.resolve();
        fixture.focus();
        assert.equal(calls, 2);
        assert.equal(fixture.timers.size, 0);
    } finally {
        fixture.stop();
    }
});

test('an activation during an old check queues one fresh check after it settles', async () => {
    const completions: Array<() => void> = [];
    let calls = 0;
    const fixture = lifecycleFixture(() => {
        calls++;
        return new Promise<void>((resolve) => completions.push(resolve));
    });
    try {
        fixture.expire();
        assert.equal(calls, 1);
        fixture.show('hidden');
        fixture.show('visible');
        fixture.focus();
        fixture.focus();
        assert.equal(calls, 1);
        completions.shift()?.();
        await Promise.resolve();
        assert.equal(calls, 2);
        fixture.show('visible');
        fixture.focus();
        completions.shift()?.();
        await Promise.resolve();
        assert.equal(calls, 2);
        fixture.blur();
        fixture.focus();
        assert.equal(calls, 3);
        fixture.blur();
        fixture.focus();
        fixture.stop();
        completions.shift()?.();
        await Promise.resolve();
        assert.equal(calls, 3);
    } finally {
        fixture.stop();
    }
});

test('queued resume verification waits until a hidden window is activated again', async () => {
    let finish!: () => void;
    let calls = 0;
    const fixture = lifecycleFixture(() => {
        calls++;
        return new Promise<void>((resolve) => {
            finish = resolve;
        });
    });
    try {
        fixture.focus();
        fixture.blur();
        fixture.focus();
        fixture.show('hidden');
        finish();
        await Promise.resolve();
        assert.equal(calls, 1);
        fixture.show('visible');
        assert.equal(calls, 2);
        fixture.stop();
        finish();
        await Promise.resolve();
    } finally {
        fixture.stop();
    }
});

test('unconfigured providers skip verification and rejected checks leave a retry scheduled', async () => {
    let enabled = false;
    let calls = 0;
    const fixture = lifecycleFixture(
        async () => {
            calls++;
            throw new Error('fixture verification failure');
        },
        () => enabled,
    );
    try {
        fixture.focus();
        assert.equal(calls, 0);
        enabled = true;
        fixture.expire();
        await Promise.resolve();
        await Promise.resolve();
        assert.equal(calls, 1);
        assert.equal(fixture.timers.size, 1);
    } finally {
        fixture.stop();
    }
});

test('collection-status IPC preserves its existing payload and can explicitly bypass the lease', async () => {
    const payloads: unknown[] = [];
    __setSyncIpcInvokeForTests(async <T>(command: string, payload?: unknown): Promise<T> => {
        assert.equal(command, 'sync_collection_status');
        payloads.push(payload);
        return unlocked as T;
    });
    try {
        assert.equal(await syncIpc.collectionStatus('google'), unlocked);
        assert.equal(await syncIpc.collectionStatus('google', true), unlocked);
        assert.deepEqual(payloads, [
            { provider: 'google' },
            { provider: 'google', forceRefresh: true },
        ]);
    } finally {
        __resetSyncIpcInvokeForTests();
    }
});

test('readiness passes forced verification to native status and blocks stale remembered readiness after failure', async (context) => {
    useSyncReadinessStore.setState(useSyncReadinessStore.getInitialState(), true);
    const refreshes: boolean[] = [];
    context.mock.method(syncIpc, 'status', async () => ({ connected: true }));
    const collectionMock = context.mock.method(
        syncIpc,
        'collectionStatus',
        async (_provider: SyncProvider, force = false) => {
            refreshes.push(force);
            return unlocked;
        },
    );
    try {
        await useSyncReadinessStore.getState().refresh('google', true);
        assert.deepEqual(refreshes, [true]);
        assert.equal(useSyncReadinessStore.getState().readiness.isProviderReady, true);
        collectionMock.mock.mockImplementation(async () => {
            throw new Error('Cannot verify current encryption settings');
        });
        await useSyncReadinessStore.getState().refresh('google', true);
        assert.equal(useSyncReadinessStore.getState().readiness.isProviderReady, false);
        assert.equal(useSyncReadinessStore.getState().collection?.keyCached, false);
        assert.equal(
            useSyncReadinessStore.getState().collection?.verificationError,
            'Cannot verify current encryption settings',
        );
        collectionMock.mock.mockImplementation(async () => unlocked);
        await useSyncReadinessStore.getState().refresh('google', true);
        assert.equal(useSyncReadinessStore.getState().readiness.isProviderReady, true);
        assert.equal(useSyncReadinessStore.getState().collection?.verificationError, undefined);
    } finally {
        useSyncReadinessStore.setState(useSyncReadinessStore.getInitialState(), true);
    }
});
