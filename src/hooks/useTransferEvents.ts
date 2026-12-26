import { listen } from '@tauri-apps/api/event';
import { useEffect } from 'react';

import { nativeFileTransferReceipt } from '../features/files/application/nativeFileTransfer';
import { restoreTransferHistory } from '../features/files/application/restoreTransferHistory';
import {
    getTransferEventProjection,
    type TransferErrorEvent,
    type TransferProgressEvent,
    type TransferSuccessEvent,
} from '../features/files/application/transferEventProjection';
import { useAppStore } from '../store/useAppStore';

/** Subscribe before reading recovery history so live transfers stay authoritative. */
export function useTransferEvents() {
    useEffect(() => {
        const projection = getTransferEventProjection(useAppStore.getState, () => {
            useAppStore
                .getState()
                .setLastAction('Could not refresh the transfer destination', 'error');
        });
        const controller = new AbortController();
        const { signal } = controller;
        const unlisteners: Array<() => void> = [];
        /** Unsubscribe even when native registration completes after unmount. */
        const register = async <T>(name: string, handler: (payload: T) => void) => {
            try {
                const unlisten = await listen<T>(name, (event) => {
                    if (!signal.aborted) {
                        handler(event.payload);
                    }
                });
                if (signal.aborted) {
                    unlisten();
                } else {
                    unlisteners.push(unlisten);
                }
            } catch {
                if (!signal.aborted) {
                    useAppStore
                        .getState()
                        .setLastAction('Transfer status updates are unavailable', 'error');
                }
            }
        };
        /** Validate started and terminal events before updating live transfers. */
        const receiveNative = (value: unknown) => {
            try {
                projection.native(nativeFileTransferReceipt(value));
            } catch {
                useAppStore.getState().setLastAction('Invalid native transfer status', 'error');
            }
        };
        void Promise.all([
            register<TransferProgressEvent>('transfer-progress', projection.progress),
            register<TransferSuccessEvent>('transfer-success', projection.success),
            register<TransferErrorEvent>('transfer-error', projection.error),
            register<unknown>('file-transfer-started', receiveNative),
            register<unknown>('file-transfer-outcome', receiveNative),
        ])
            .then(() =>
                restoreTransferHistory(
                    () => window.ipcRenderer.invoke('fs_transfer_history'),
                    (receipt) => useAppStore.getState().receiveNativeTransfer(receipt),
                    signal,
                ),
            )
            .catch(() => {
                if (!signal.aborted) {
                    useAppStore
                        .getState()
                        .setLastAction(
                            'Transfer recovery history is unavailable; existing files were not modified',
                            'error',
                        );
                }
            });

        return () => {
            controller.abort();
            unlisteners.forEach((unlisten) => unlisten());
        };
    }, []);
}
