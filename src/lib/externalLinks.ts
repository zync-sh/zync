import type { ILinkHandler } from '@xterm/xterm';

const ALLOWED_EXTERNAL_LINK_PROTOCOLS = new Set(['http:', 'https:']);
const ASCII_CONTROL_PATTERN = /[\u0000-\u001f\u007f]/;

/** Parse and validate an external HTTP(S) URL suitable for opening in the system browser. */
export function parseExternalHttpUrl(rawUrl: string | null | undefined): string | null {
    if (typeof rawUrl !== 'string') {
        return null;
    }

    const trimmed = rawUrl.trim();
    if (!trimmed || ASCII_CONTROL_PATTERN.test(trimmed)) {
        return null;
    }

    try {
        const parsed = new URL(trimmed);
        if (!ALLOWED_EXTERNAL_LINK_PROTOCOLS.has(parsed.protocol)) {
            return null;
        }
        return parsed.href;
    } catch {
        return null;
    }
}

/** Open a validated external HTTP(S) URL in the user's system browser via Tauri shell:open IPC. */
export async function openExternalHttpUrl(rawUrl: string | null | undefined): Promise<boolean> {
    const safeUrl = parseExternalHttpUrl(rawUrl);
    if (!safeUrl) {
        return false;
    }

    if (typeof window === 'undefined' || typeof window.ipcRenderer?.invoke !== 'function') {
        return false;
    }

    try {
        await window.ipcRenderer.invoke('shell:open', safeUrl);
        return true;
    } catch (error) {
        console.error('[ExternalLinks] Failed to open external URL:', safeUrl, error);
        return false;
    }
}

/** Activate a terminal hyperlink in the system browser instead of calling WebView window.open. */
export function handleTerminalLinkActivation(_event: MouseEvent, uri: string): void {
    void openExternalHttpUrl(uri);
}

/** Build an xterm OSC 8 link handler that opens validated HTTP(S) links in the system browser. */
export function createTerminalLinkHandler(): ILinkHandler {
    return {
        activate: handleTerminalLinkActivation,
        allowNonHttpProtocols: false,
    };
}
