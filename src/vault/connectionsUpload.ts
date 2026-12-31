import { parseSyncInvokeError } from './syncError';
import {
    type SyncDomainUploadResult,
    type SyncHostsUploadResult,
    type SyncProvider,
    syncIpc,
} from './syncIpc';

type UploadApi = Pick<typeof syncIpc, 'hostsUpload' | 'tunnelsUpload' | 'snippetsUpload'>;

/** Require a scoped acknowledgement and report partial work if an already-backed-up host disappeared. */
function ensureCompleteScope(result: SyncDomainUploadResult): void {
    if (!Array.isArray(result.missingHostLogicalIds)) {
        throw new Error(
            'The dependency upload acknowledgement is incomplete. Restart the updated app before retrying.',
        );
    }
    if (result.missingHostLogicalIds.length) {
        throw new Error(
            `${result.missingHostLogicalIds.length} backed-up host(s) were removed locally before their related data could be uploaded. Some related records may already be uploaded. Refresh the host list and retry.`,
        );
    }
}

export interface ConnectionsUploadResult {
    hosts: SyncHostsUploadResult;
    tunnels?: SyncDomainUploadResult;
    hostSnippets?: SyncDomainUploadResult;
}

/** Retain completed categories when later work fails; remote uploads are never described as rolled back. */
export class ConnectionsUploadError extends Error {
    /** Keep the failing category, original reason and successful categories in separate fields. */
    constructor(
        public readonly category: string,
        public readonly completed: readonly string[],
        public readonly cause: unknown,
    ) {
        super(`${category}: ${parseSyncInvokeError(cause).message}`);
        this.name = 'ConnectionsUploadError';
    }
}

/** Upload a complete host snapshot before its enabled dependencies, excluding global snippets and unrelated records. */
export async function uploadConnections(
    provider: SyncProvider,
    categories: { tunnels: boolean; hostSnippets: boolean },
    api: UploadApi = syncIpc,
): Promise<ConnectionsUploadResult> {
    const completed: string[] = [];
    let category = 'Hosts and referenced credentials';
    try {
        // Referenced credentials can change without a host metadata edit, so a host-only delta is insufficient.
        const hosts = await api.hostsUpload(provider, { includeAll: true });
        if (
            !Array.isArray(hosts.hostLogicalIds) ||
            !hosts.hostLogicalIds.every((id) => typeof id === 'string' && id.trim().length > 0)
        ) {
            throw new Error(
                'The host upload acknowledgment is incomplete. Restart the updated app before retrying grouped backup. Related data was not uploaded.',
            );
        }
        if (hosts.skipped > 0) {
            throw new Error(
                `${hosts.skipped} host record(s) were skipped. Some hosts may already be uploaded. Resolve missing credentials before retrying related data.`,
            );
        }
        completed.push(category);
        const result: ConnectionsUploadResult = { hosts };
        if (categories.tunnels) {
            category = 'Tunnels';
            result.tunnels = await api.tunnelsUpload(provider, {
                scope: 'hosts',
                hostLogicalIds: hosts.hostLogicalIds,
            });
            ensureCompleteScope(result.tunnels);
            completed.push(category);
        }
        if (categories.hostSnippets) {
            category = 'Host snippets';
            result.hostSnippets = await api.snippetsUpload(provider, {
                scope: 'hosts',
                hostLogicalIds: hosts.hostLogicalIds,
            });
            ensureCompleteScope(result.hostSnippets);
        }
        return result;
    } catch (error) {
        throw new ConnectionsUploadError(category, completed, error);
    }
}
