import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createStore } from 'zustand/vanilla';

import type { NativeFileTransferReceipt } from '../../src/features/files/application/nativeFileTransfer';
import { restoreTransferHistory } from '../../src/features/files/application/restoreTransferHistory';
import { createTransferSlice, type TransferSlice } from '../../src/store/transferSlice';

const locked = 'Transfer recovery history unavailable: Database already open. Cannot acquire lock.';
const receipt: NativeFileTransferReceipt = {
    version: 1,
    id: 'interrupted',
    sourceConnectionId: 'source',
    destinationConnectionId: 'destination',
    sourcePath: '/from',
    destinationPath: '/to',
    stagePath: '/stage',
    backupPath: '/backup',
    backupExpected: false,
    phase: 'needsReview',
    createdAt: 1,
    transferred: 1,
    total: 10,
    destinationUnchanged: true,
    warning: null,
    error: null,
};

test('a lock retry restores interrupted work without rewinding live transfers', async (context) => {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const store = createStore<TransferSlice>()(createTransferSlice);
    const { receiveNativeTransfer } = store.getState();
    const active = { ...receipt, id: 'live', phase: 'writing' as const };
    let reads = 0;
    const done = restoreTransferHistory(
        async () => {
            if (++reads === 1) {
                throw locked;
            }
            return [receipt, active];
        },
        receiveNativeTransfer,
        new AbortController().signal,
    );
    await Promise.resolve();
    receiveNativeTransfer({ ...active, transferred: 9 });
    context.mock.timers.tick(249);
    assert.equal(reads, 1);
    context.mock.timers.tick(1);
    await done;
    assert.equal(reads, 2);
    const { transfers } = store.getState();
    assert.equal(transfers.length, 2);
    assert.equal(transfers.find((row) => row.id === active.id)?.progress.transferred, 9);
    assert.equal(transfers.find((row) => row.id === receipt.id)?.status, 'failed');
});

test('a persistent journal lock stops after three retries', async (context) => {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    let reads = 0;
    const done = restoreTransferHistory(
        async () => {
            reads++;
            throw new Error(locked);
        },
        () => assert.fail('No history should be applied'),
        new AbortController().signal,
    );
    for (const delay of [250, 750, 2000]) {
        await Promise.resolve();
        context.mock.timers.tick(delay);
        await Promise.resolve();
    }
    await assert.rejects(done, { message: locked });
    assert.equal(reads, 4);
});

test('unmount cancels backoff and ignores late or not-yet-started reads', async (context) => {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const controller = new AbortController();
    let reads = 0;
    const receive = () => assert.fail('Disposed subscriber received a receipt');
    const done = restoreTransferHistory(
        async () => {
            reads++;
            throw locked;
        },
        receive,
        controller.signal,
    );
    await Promise.resolve();
    const late = restoreTransferHistory(async () => [receipt], receive, controller.signal);
    controller.abort();
    await Promise.all([done, late]);
    await restoreTransferHistory(
        () => assert.fail('Read after disposal'),
        receive,
        controller.signal,
    );
    context.mock.timers.runAll();
    assert.equal(reads, 1);
});

test('invalid snapshots and unrelated failures never retry or partially restore', async () => {
    for (const value of [
        null,
        [receipt, null],
        Array(257).fill(receipt),
        new Error('Invalid transfer recovery record'),
    ]) {
        let reads = 0;
        const restored: NativeFileTransferReceipt[] = [];
        await assert.rejects(
            restoreTransferHistory(
                async () => {
                    reads++;
                    if (value instanceof Error) {
                        throw value;
                    }
                    return value;
                },
                (row) => restored.push(row),
                new AbortController().signal,
            ),
            /Invalid/,
        );
        assert.equal(reads, 1);
        assert.deepEqual(restored, []);
    }
});
