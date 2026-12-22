import type { CredentialItemKind } from './types.js';
import type { AuthMode } from './validation.js';

const AUTHENTICATION_GUIDANCE = {
    password:
        'Authentication failed. Check the remote username and password. Confirm that the server allows password authentication.',
    key: 'Authentication failed. Check the remote username, public key authorization, and whether the server supports the key algorithm.',
    agent: 'Authentication failed. Check the remote username and confirm that your SSH agent has an authorized key that the server supports.',
};

const VAULT_AUTH_METHOD = {
    'ssh-password': 'password',
    'ssh-private-key': 'key',
    'ssh-agent-key': 'agent',
} as const satisfies Record<CredentialItemKind, Exclude<AuthMode, 'vault'>>;

const FAILURE_COPY = {
    certificateExpired: {
        reason: 'SSH certificate has expired.',
        summary: 'Certificate expired. Renew it and select the updated certificate.',
    },
    certificateMismatch: {
        reason: 'Certificate and private key do not match.',
        summary: 'Certificate and private key do not match. Select a matching pair.',
    },
    refused: {
        reason: 'Connection refused.',
        summary: 'Connection refused. Check the host, port and whether the SSH server is running.',
    },
    timeout: {
        reason: 'Connection timed out.',
        summary: 'Connection timed out. Check the network, firewall and selected adapter.',
    },
    authentication: {
        reason: 'Authentication failed.',
        summary: 'Authentication failed. Check the remote username and selected credential.',
    },
    verificationRequired: {
        reason: 'SSH verification required.',
        summary: 'Connect again to answer the server’s SSH verification prompt.',
    },
    verificationRejected: {
        reason: 'SSH verification was rejected.',
        summary:
            'The server rejected the verification response. Try again with a fresh code if one is required.',
    },
    verificationTimedOut: {
        reason: 'SSH verification timed out.',
        summary: 'Connect again and respond to the SSH verification prompt before it expires.',
    },
};

/** Recognize existing connection diagnostics once; raw server messages never become authored UI copy. */
function recognizedConnectionFailure(message: string): keyof typeof FAILURE_COPY | undefined {
    if (message.includes('SSH verification required')) {
        return 'verificationRequired';
    }
    if (message.includes('SSH verification was rejected')) {
        return 'verificationRejected';
    }
    if (message.includes('SSH verification timed out')) {
        return 'verificationTimedOut';
    }
    if (/SSH user certificate has expired/i.test(message)) {
        return 'certificateExpired';
    }
    if (/SSH user certificate does not match/i.test(message)) {
        return 'certificateMismatch';
    }
    if (/connection refused|actively refused|os error (?:10061|111|61)\b/i.test(message)) {
        return 'refused';
    }
    if (/timed out|timeout|os error 10060\b/i.test(message)) {
        return 'timeout';
    }
    if (/authentication failed|authentication rejected/i.test(message)) {
        return 'authentication';
    }
    return undefined;
}

/** Explain only recognizable failures; preserve the original message separately for diagnostics. */
export function connectionFailureSummary(
    message: string,
    authMethod?: AuthMode,
    vaultKind?: CredentialItemKind,
): string {
    const kind = recognizedConnectionFailure(message);
    if (kind === 'authentication') {
        // The form's selected credential belongs to the destination, even on a multi-hop route.
        if (/^(?:Connection Failed:\s*)?Failed to connect to jump host:/i.test(message)) {
            return 'Authentication failed on a jump host. Check the username and credential for that host.';
        }
        const method =
            authMethod === 'vault' ? vaultKind && VAULT_AUTH_METHOD[vaultKind] : authMethod;
        if (method) {
            return AUTHENTICATION_GUIDANCE[method];
        }
    }
    return kind
        ? FAILURE_COPY[kind].summary
        : 'Could not verify this connection. Review the details below.';
}

/** Keep recovery cards concise without echoing an unknown failure or guessing its cause. */
export function connectionFailureReason(message = ''): string {
    const kind = recognizedConnectionFailure(message);
    return kind ? FAILURE_COPY[kind].reason : 'Could not connect to this host.';
}

/** Prefer a readable IPv4 address without hiding or changing the adapter's other addresses. */
export function orderedInterfaceAddresses(addresses: readonly string[]): string[] {
    return [...new Set(addresses)].sort(
        (left, right) => Number(left.includes(':')) - Number(right.includes(':')),
    );
}
