import { LEGACY_SSH_ALGORITHMS, type LegacyAlgorithm } from '../domain/types.js';

export type { LegacyAlgorithm } from '../domain/types.js';

export interface SshEndpoint {
    id: string;
    host: string;
    port: number;
}

interface LegacyAlgorithmChallenge extends SshEndpoint {
    algorithm: LegacyAlgorithm;
}

/** Dismissing the compatibility prompt cancels the whole connection attempt. */
export class LegacySshApprovalDeclinedError extends Error {
    constructor() {
        super('Legacy SSH compatibility was declined.');
    }
}

function isLegacyAlgorithm(value: unknown): value is LegacyAlgorithm {
    return (
        typeof value === 'string' &&
        Object.prototype.hasOwnProperty.call(LEGACY_SSH_ALGORITHMS, value)
    );
}

/** Decode the native negotiation error, including its optional jump-hop context. */
export function parseLegacyAlgorithmChallenge(
    error: unknown,
): LegacyAlgorithmChallenge | undefined {
    const raw = error instanceof Error ? error.message : String(error);
    const match =
        /^(?:Error: )?(?:(?:Failed to connect(?: to jump host)?|Connection Failed): )*ZYNC_LEGACY_SSH:(.+)$/.exec(
            raw,
        );
    if (!match) {
        return;
    }
    try {
        const value = JSON.parse(match[1]);
        if (
            typeof value?.connectionId === 'string' &&
            typeof value.host === 'string' &&
            Number.isInteger(value.port) &&
            isLegacyAlgorithm(value.algorithm)
        ) {
            return {
                id: value.connectionId,
                host: value.host,
                port: value.port,
                algorithm: value.algorithm,
            };
        }
    } catch {
        // Unrecognized errors continue through the normal connection flow.
    }
}

export function sameSshEndpoint(a: SshEndpoint, b: SshEndpoint): boolean {
    return (
        a.id === b.id &&
        a.host.trim().toLowerCase() === b.host.trim().toLowerCase() &&
        a.port === b.port
    );
}

/** Device-only exception keyed by profile and endpoint, so retargeted profiles start fresh. */
function storageKey({ id, host, port }: SshEndpoint): string {
    return `zync:legacy-kex:${JSON.stringify([id, host.trim().toLowerCase(), port])}`;
}

export function legacyAlgorithmCategory(algorithm: LegacyAlgorithm): string {
    return LEGACY_SSH_ALGORITHMS[algorithm];
}

/** Load device-only approvals, including the single KEX value saved by older versions. */
export function readLegacyAlgorithms(endpoint: SshEndpoint): LegacyAlgorithm[] | undefined {
    try {
        const value = localStorage.getItem(storageKey(endpoint));
        if (isLegacyAlgorithm(value)) {
            return [value];
        }
        const parsed: unknown = JSON.parse(value ?? 'null');
        return Array.isArray(parsed) && parsed.length > 0 && parsed.every(isLegacyAlgorithm)
            ? parsed
            : undefined;
    } catch {
        return undefined;
    }
}

/** Persist or clear the approved algorithms for this exact saved endpoint. */
export function writeLegacyAlgorithms(endpoint: SshEndpoint, algorithms?: LegacyAlgorithm[]): void {
    const key = storageKey(endpoint);
    if (algorithms?.length) {
        localStorage.setItem(key, JSON.stringify(algorithms));
    } else {
        localStorage.removeItem(key);
    }
}
