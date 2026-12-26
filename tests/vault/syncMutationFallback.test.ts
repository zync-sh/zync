import assert from 'node:assert/strict';
import test from 'node:test';

import {
    __resetSyncIpcInvokeForTests,
    __setSyncIpcInvokeForTests,
    notifySyncStatusChanged,
    SYNC_STATUS_CHANGED_EVENT,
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
