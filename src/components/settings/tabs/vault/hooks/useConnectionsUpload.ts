import { useRef, useState } from 'react';

import type { ToastType } from '../../../../../store/toastSlice';
import { ConnectionsUploadError, uploadConnections } from '../../../../../vault/connectionsUpload';
import type { SyncDomainPolicy } from '../../../../../vault/syncIpc';

interface ConnectionsUploadOptions {
    hostsEnabled: boolean;
    policies: SyncDomainPolicy[];
    ensureAllowed: () => boolean;
    showToast: (type: ToastType, message: string) => void;
    refresh: () => Promise<void>;
    reloadHosts: () => Promise<void>;
}

/** Own one grouped upload from admission through the final dependency and readiness refresh. */
export function useConnectionsUpload({
    hostsEnabled,
    policies,
    ensureAllowed,
    showToast,
    refresh,
    reloadHosts,
}: ConnectionsUploadOptions) {
    const [isUploadingConnections, setUploading] = useState(false);
    const inFlight = useRef(false);

    /** Snapshot category choices once and report a single truthful completion or partial-failure message. */
    const handleUploadConnections = async () => {
        if (inFlight.current) {
            return;
        }
        if (!hostsEnabled) {
            showToast('error', 'Host backup is disabled. Enable it before uploading.');
            return;
        }
        if (!ensureAllowed()) {
            return;
        }
        inFlight.current = true;
        setUploading(true);
        try {
            /** Missing policies retain the provider's established enabled-by-default behavior. */
            const enabled = (domain: SyncDomainPolicy['domain']) =>
                policies.find((policy) => policy.domain === domain)?.enabled ?? true;
            const result = await uploadConnections('google', {
                tunnels: enabled('tunnels'),
                hostSnippets: enabled('snippets'),
            });
            const counts = [
                `${result.hosts.uploaded} hosts`,
                `${result.hosts.credentialsUploaded} referenced credentials`,
            ];
            if (result.tunnels) {
                counts.push(`${result.tunnels.uploaded} tunnels`);
            }
            if (result.hostSnippets) {
                counts.push(`${result.hostSnippets.uploaded} host snippets`);
            }
            showToast('success', `Backed up ${counts.join(', ')} to Google Drive.`);
        } catch (error) {
            const completed =
                error instanceof ConnectionsUploadError && error.completed.length
                    ? ` Already uploaded: ${error.completed.join(', ')}.`
                    : '';
            showToast(
                'error',
                `Backup incomplete. ${error instanceof Error ? error.message : String(error)}${completed}`,
            );
        } finally {
            try {
                await Promise.all([refresh(), reloadHosts()]);
            } catch {
                showToast(
                    'warning',
                    'Backup status could not be refreshed. Refresh Sync & Backup to check the current state.',
                );
            }
            inFlight.current = false;
            setUploading(false);
        }
    };

    return { isUploadingConnections, handleUploadConnections };
}
