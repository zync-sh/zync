import assert from 'node:assert/strict';
import test from 'node:test';

import type { InvokeArgs } from '@tauri-apps/api/core';

import {
    __resetSyncIpcInvokeForTests,
    __setSyncIpcInvokeForTests,
    notifySyncStatusChanged,
    SYNC_STATUS_CHANGED_EVENT,
    type SyncCollectionStatus,
    type SyncProviderStatus,
    syncIpc,
} from '../../src/vault/syncIpc.js';

test('failed status refresh preserves cached timestamps for passphrase changes and adopts upload timestamps including zero', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const target = new EventTarget();
    Object.defineProperty(globalThis, 'window', { value: target, configurable: true });
    const statuses: SyncProviderStatus[] = [];
    const listener = (event: Event) => {
        const status = (event as CustomEvent<{ status?: SyncProviderStatus }>).detail.status;
        if (status) {
            statuses.push(status);
        }
    };
    target.addEventListener(SYNC_STATUS_CHANGED_EVENT, listener);
    try {
        for (const [cached, timestamp] of [
            [123, undefined],
            [123, 0],
            [123, 456],
            [undefined, undefined],
        ] as const) {
            notifySyncStatusChanged('google', {
                connected: true,
                ...(cached === undefined ? {} : { lastSync: cached }),
            });
            statuses.length = 0;
            const result =
                timestamp === undefined
                    ? {
                          provider: 'google',
                          configured: true,
                          keyCached: true,
                          hasRecoveryKey: true,
                      }
                    : { syncedAt: timestamp };
            __setSyncIpcInvokeForTests(async <T>(command: string): Promise<T> => {
                if (command === 'sync_status') {
                    throw new Error('status refresh unavailable');
                }
                if (
                    command === 'sync_collection_change_passphrase' ||
                    command === 'sync_settings_upload'
                ) {
                    return result as T;
                }
                throw new Error(`Unexpected command ${command}`);
            });
            const returned =
                timestamp === undefined
                    ? await syncIpc.collectionChangePassphrase('google', {
                          currentPassphrase: 'fixture-old',
                          newPassphrase: 'fixture-new',
                      })
                    : await syncIpc.settingsUpload('google');
            assert.equal(returned, result);
            assert.equal(statuses.length, 1);
            const expected = timestamp ?? cached;
            assert.equal(statuses[0].lastSync, expected);
            if (expected === undefined) {
                assert.equal(Object.hasOwn(statuses[0], 'lastSync'), false);
            }
        }
    } finally {
        __resetSyncIpcInvokeForTests();
        target.removeEventListener(SYNC_STATUS_CHANGED_EVENT, listener);
        if (descriptor) {
            Object.defineProperty(globalThis, 'window', descriptor);
        } else {
            Reflect.deleteProperty(globalThis, 'window');
        }
    }
});

test('setup, unlock and recovery changes notify consumers after native errors without replacing the original failure', async (context) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const target = new EventTarget();
    Object.defineProperty(globalThis, 'window', { value: target, configurable: true });
    const events: Array<{ provider: string; status?: SyncProviderStatus }> = [];
    const listener = (event: Event) => {
        events.push((event as CustomEvent<(typeof events)[number]>).detail);
    };
    target.addEventListener(SYNC_STATUS_CHANGED_EVENT, listener);
    try {
        for (const operation of ['setup', 'unlock', 'regenerate_recovery_key'] as const) {
            const command = `sync_collection_${operation}`;
            const setupArgs = {
                keyPolicyMode: 'custom-passphrase' as const,
                passphrase: 'fixture-passphrase',
                hasRecoveryKey: true,
                rememberOnDevice: false,
            };
            const unlockArgs = { recoveryKey: 'fixture-recovery-key', rememberOnDevice: false };
            const args = operation === 'setup' ? setupArgs : unlockArgs;
            const payload =
                operation === 'regenerate_recovery_key'
                    ? { provider: 'google', acceptRemoteChanges: true }
                    : { provider: 'google', args };
            const status: SyncCollectionStatus = {
                provider: 'google',
                configured: true,
                keyCached: true,
                hasRecoveryKey: true,
                rememberOnDevice: false,
            };
            const result = operation === 'unlock' ? status : { status };
            /** Exercise the public IPC path with each operation's native argument shape. */
            const run = () =>
                operation === 'setup'
                    ? syncIpc.collectionSetup('google', setupArgs)
                    : operation === 'unlock'
                      ? syncIpc.collectionUnlock('google', unlockArgs)
                      : syncIpc.collectionRegenerateRecoveryKey('google', true);

            for (const code of [
                'sync_collection_write_not_durable',
                'sync_collection_manifest_state_unknown',
            ]) {
                for (const refreshFails of [false, true]) {
                    await context.test(
                        `${operation}: ${code}, refresh failure ${refreshFails}`,
                        async () => {
                            notifySyncStatusChanged('google', { connected: true, lastSync: 123 });
                            events.length = 0;
                            const calls: string[] = [];
                            const originalError = `[${code}] Native unlock storage changed before persistence failed.`;
                            __setSyncIpcInvokeForTests(
                                async <T>(name: string, actualPayload?: InvokeArgs): Promise<T> => {
                                    calls.push(name);
                                    if (name === command) {
                                        assert.deepEqual(actualPayload, payload);
                                        throw originalError;
                                    }
                                    assert.equal(name, 'sync_status');
                                    assert.deepEqual(actualPayload, { provider: 'google' });
                                    if (refreshFails) {
                                        throw new Error('status refresh unavailable');
                                    }
                                    return { connected: true, lastSync: 456 } as T;
                                },
                            );
                            await assert.rejects(run, (error) => error === originalError);
                            assert.deepEqual(calls, [command, 'sync_status']);
                            assert.equal(events.length, 1);
                            assert.equal(events[0].provider, 'google');
                            assert.equal(events[0].status?.lastSync, refreshFails ? 123 : 456);
                            assert.equal(
                                events[0].status?.errorCode,
                                refreshFails ? code : undefined,
                            );
                        },
                    );
                }
            }

            await context.test(
                `${operation}: success preserves the result and refresh signal`,
                async () => {
                    events.length = 0;
                    const calls: string[] = [];
                    __setSyncIpcInvokeForTests(
                        async <T>(name: string, actualPayload?: InvokeArgs): Promise<T> => {
                            calls.push(name);
                            assert.equal(name, command);
                            assert.deepEqual(actualPayload, payload);
                            return result as T;
                        },
                    );
                    assert.equal(await run(), result);
                    assert.deepEqual(calls, [command]);
                    assert.deepEqual(events, [{ provider: 'google', status: undefined }]);
                },
            );
        }
    } finally {
        __resetSyncIpcInvokeForTests();
        target.removeEventListener(SYNC_STATUS_CHANGED_EVENT, listener);
        if (descriptor) {
            Object.defineProperty(globalThis, 'window', descriptor);
        } else {
            Reflect.deleteProperty(globalThis, 'window');
        }
    }
});
