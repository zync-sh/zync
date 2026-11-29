import {
    isSshAlgorithmSelection,
    type SshAlgorithmCategory,
    type SshAlgorithmSelection,
} from '../domain/sshAlgorithmSelection.js';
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

/** Capture an opaque per-endpoint comparison token; unavailable storage cannot authorize a later write. */
export function readSshAlgorithmSettingsSnapshot(endpoint: SshEndpoint): string | null | undefined {
    try {
        return localStorage.getItem(storageKey(endpoint));
    } catch {
        return undefined;
    }
}

/** Load manual categories from the same record as legacy approvals for atomic saves. */
export function readSshAlgorithmSelection(
    endpoint: SshEndpoint,
): SshAlgorithmSelection | undefined {
    try {
        const value = JSON.parse(localStorage.getItem(storageKey(endpoint)) ?? 'null');
        return isSshAlgorithmSelection(value?.selection) ? value.selection : undefined;
    } catch {
        return undefined;
    }
}

/** Save all device-local settings as one record, including explicit category resets. */
export function writeSshAlgorithmSelection(
    endpoint: SshEndpoint,
    selection: SshAlgorithmSelection,
    algorithms: LegacyAlgorithm[],
): void {
    localStorage.setItem(storageKey(endpoint), JSON.stringify({ selection, algorithms }));
}

export function legacySelectionCategory(algorithm: LegacyAlgorithm): SshAlgorithmCategory {
    const category = LEGACY_SSH_ALGORITHMS[algorithm];
    return category === 'key exchange'
        ? 'kex'
        : category === 'server host key'
          ? 'key'
          : category === 'MAC'
            ? 'mac'
            : 'cipher';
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
        if (parsed && typeof parsed === 'object' && 'algorithms' in parsed) {
            const algorithms = parsed.algorithms;
            return Array.isArray(algorithms) && algorithms.every(isLegacyAlgorithm)
                ? algorithms
                : undefined;
        }
        return Array.isArray(parsed) && parsed.length > 0 && parsed.every(isLegacyAlgorithm)
            ? parsed
            : undefined;
    } catch {
        return undefined;
    }
}

/** Replace approvals, preserving newer saved settings when an attempt supplies its initial snapshot. */
export function writeLegacyAlgorithms(
    endpoint: SshEndpoint,
    algorithms?: LegacyAlgorithm[],
    expectedSettings?: string | null,
): void {
    const key = storageKey(endpoint);
    if (expectedSettings !== undefined && localStorage.getItem(key) !== expectedSettings) {
        return;
    }
    const selection = readSshAlgorithmSelection(endpoint);
    if (selection) {
        for (const category of Object.keys(selection) as SshAlgorithmCategory[]) {
            const names = (selection[category] ?? []).filter(
                (name) => !isLegacyAlgorithm(name) || algorithms?.includes(name),
            );
            for (const algorithm of algorithms ?? []) {
                if (legacySelectionCategory(algorithm) === category && !names.includes(algorithm)) {
                    names.push(algorithm);
                }
            }
            if (names.length) {
                selection[category] = names;
            } else {
                // Native custom lists must be nonempty; revoking their last name restores defaults.
                delete selection[category];
            }
        }
        writeSshAlgorithmSelection(endpoint, selection, algorithms ?? []);
        return;
    }
    if (algorithms?.length) {
        localStorage.setItem(key, JSON.stringify(algorithms));
    } else {
        localStorage.removeItem(key);
    }
}
