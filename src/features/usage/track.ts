import { isUsageFeatureId, type UsageFeatureId } from './catalog.js';
import { isUsageEnabled } from './enabled.js';
import { bumpFeature, loadQueue, saveQueue } from './queue.js';

/** Queue one accepted action as a daily counter when usage sharing is enabled. */
export function track(feature: UsageFeatureId): void {
    if (!isUsageEnabled()) {
        return;
    }
    if (!isUsageFeatureId(feature)) {
        return;
    }
    saveQueue(bumpFeature(loadQueue(), feature));
}

/** Record a successful SSH connection and its available credential category. */
export function trackConnectSuccess(
    host:
        | {
              privateKeyPath?: string;
              password?: string;
              authRef?: { itemKind?: string };
          }
        | undefined,
): void {
    track('connect_ok');
    const kind = host?.authRef?.itemKind;
    if (kind === 'ssh-private-key' || kind === 'ssh-agent-key' || host?.privateKeyPath) {
        track('auth_key');
        return;
    }
    if (kind === 'ssh-password' || host?.password) {
        track('auth_password');
    }
}

/** Record a failed SSH connection without retaining host or error details. */
export function trackConnectFailure(): void {
    track('connect_fail');
}

/** Map explicit host-view navigation to counters; standalone transports own their open actions. */
export function usageFeatureForTabView(view: string | undefined): UsageFeatureId | null {
    if (!view) {
        return null;
    }
    if (view === 'files') {
        return 'files';
    }
    if (view === 'port-forwarding') {
        return 'tunnels';
    }
    if (view === 'dashboard') {
        return 'dashboard';
    }
    if (view === 'security') {
        return 'security_audit';
    }
    if (view === 'snippets') {
        return 'snippets';
    }
    if (view === 'terminal') {
        return 'terminal';
    }
    if (view.startsWith('plugin:')) {
        return 'plugins';
    }
    return null;
}
