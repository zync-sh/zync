/** Keep in sync with zync-analytics/internal/usage/catalog.go */
export const USAGE_FEATURES = [
    'files',
    'terminal',
    'split',
    'tunnels',
    'vault',
    'public_urls',
    'snippets',
    'dashboard',
    'plugins',
    'serial',
    'vnc',
    'security_audit',
    'connect_ok',
    'connect_fail',
    'auth_key',
    'auth_password',
    'tunnel_start',
    'file_transfer',
    'snippet_insert',
    'split_files',
] as const;

export type UsageFeatureId = (typeof USAGE_FEATURES)[number];

const known = new Set<string>(USAGE_FEATURES);

/** Accept only fixed product counters shared with the analytics server. */
export function isUsageFeatureId(id: string): id is UsageFeatureId {
    return known.has(id);
}
