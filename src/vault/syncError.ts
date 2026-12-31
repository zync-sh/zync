export interface ParsedSyncError {
    code?: string;
    message: string;
    raw: string;
}

export const SYNC_RECONNECT_REQUIRED_CODE = 'oauth_reconnect_required';

const SYNC_ERROR_PATTERN = /^\[(?<code>[^\]]+)\]\s*(?<body>[\s\S]*)$/;

/** Separate native diagnostic codes from their user-facing reason without discarding the original text. */
export function parseSyncErrorString(raw: string): ParsedSyncError {
    const trimmed = raw.trim();
    const parsed = trimmed.match(SYNC_ERROR_PATTERN);
    const code = parsed?.groups?.code;
    const message = parsed?.groups?.body ?? trimmed;
    return { code, message, raw: trimmed };
}

/** Normalize both rejected native strings and JavaScript exceptions through the same error parser. */
export function parseSyncInvokeError(error: unknown): ParsedSyncError {
    if (error == null) {
        return { code: undefined, message: '', raw: '' };
    }
    if (typeof error === 'string') {
        return parseSyncErrorString(error);
    }
    if (typeof error === 'object' && 'message' in error) {
        return parseSyncErrorString(String((error as { message: unknown }).message));
    }
    const raw = String(error);
    return { code: undefined, message: raw, raw };
}
