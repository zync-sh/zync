import { mockIPC } from '@tauri-apps/api/mocks';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import { GoogleEncryptionSecurityControls } from '../../src/components/settings/tabs/vault/googleEncryption/GoogleEncryptionSecurityControls';
import { SyncCollectionSetupModal } from '../../src/components/settings/tabs/vault/SyncCollectionSetupModal';
import { SyncCollectionUnlockModal } from '../../src/components/settings/tabs/vault/SyncCollectionUnlockModal';
import { Button } from '../../src/components/ui/Button';
import { GlobalConfirmDialog } from '../../src/components/ui/GlobalConfirmDialog';
import {
    type SyncCollectionSetupArgs,
    type SyncCollectionStatus,
    type SyncCollectionUnlockArgs,
    syncIpc,
} from '../../src/vault/syncIpc';
import '../../src/index.css';
import '../uiOverlays.browser.css';

let collection: SyncCollectionStatus = {
    provider: 'google',
    configured: true,
    keyCached: true,
    hasRecoveryKey: true,
    rememberOnDevice: true,
    keyCacheTtlSecs: 43200,
};
const calls: Array<{ command: string; args: unknown }> = [];
let attempts = 0;
let completeChange: (() => void) | undefined;
window.addEventListener('fixture:complete-change', () => completeChange?.());
mockIPC(async (command, args) => {
    calls.push({ command, args });
    document.body.dataset.calls = JSON.stringify(calls);
    if (command === 'sync_collection_status') {
        return collection;
    }
    if (command === 'sync_collection_discover_remote') {
        return { collections: [] };
    }
    if (command === 'sync_collection_change_passphrase') {
        attempts++;
        if (attempts === 1) {
            throw '[sync_collection_passphrase_mismatch] Current backup passphrase did not unlock the backup.';
        }
        return new Promise((resolve) => {
            completeChange = () => resolve(collection);
        });
    }
    if (command === 'sync_collection_forget_key') {
        collection = { ...collection, keyCached: false, rememberOnDevice: false };
        return collection;
    }
    if (command === 'sync_collection_unlock' || command === 'sync_collection_setup') {
        const input = (args as { args: SyncCollectionUnlockArgs }).args;
        collection = { ...collection, keyCached: true, rememberOnDevice: input.rememberOnDevice };
        return command === 'sync_collection_setup' ? { status: collection } : collection;
    }
    throw new Error(`Unexpected native command ${command}`);
});

/** Mount real security controls against isolated native command responses, including a delayed mutation. */
function Fixture() {
    const [status, setStatus] = useState(collection);
    const [pending, setPending] = useState(false);
    const [unlock, setUnlock] = useState(false);
    const [setup, setSetup] = useState(false);
    /** Refresh through the production IPC boundary after each successful security mutation. */
    const refresh = async () => setStatus(await syncIpc.collectionStatus('google'));
    /** Exercise the production unlock command with the form's exact native payload. */
    const submitUnlock = async (args: SyncCollectionUnlockArgs) => {
        setStatus(await syncIpc.collectionUnlock('google', args));
    };
    /** Exercise setup without creating a real backup or touching the OS keyring. */
    const submitSetup = async (args: SyncCollectionSetupArgs) => {
        setStatus((await syncIpc.collectionSetup('google', args)).status);
    };
    return (
        <main className="p-6 bg-app-panel text-app-text min-h-screen">
            <GoogleEncryptionSecurityControls
                collection={status}
                connected
                disabled={false}
                onChanged={refresh}
                onPendingChange={setPending}
            />
            <Button onClick={() => setUnlock(true)}>Open unlock prompt</Button>
            <Button onClick={() => setSetup(true)}>Open setup prompt</Button>
            <output data-testid="pending">{String(pending)}</output>
            <output data-testid="status">{JSON.stringify(status)}</output>
            <SyncCollectionUnlockModal
                isOpen={unlock}
                isSubmitting={false}
                hasRecoveryKey
                rememberOnDevice={status.rememberOnDevice}
                keyCacheTtlSecs={status.keyCacheTtlSecs}
                onClose={() => setUnlock(false)}
                onSubmit={submitUnlock}
            />
            <SyncCollectionSetupModal
                isOpen={setup}
                isSubmitting={false}
                hasLocalVaultConfigured={false}
                onClose={() => setSetup(false)}
                onSubmit={submitSetup}
            />
            <GlobalConfirmDialog />
        </main>
    );
}
document.body.dataset.overlayGalleryTheme = 'dark';
createRoot(document.getElementById('root')!).render(<Fixture />);
