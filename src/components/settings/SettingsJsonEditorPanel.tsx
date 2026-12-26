import { invoke } from '@tauri-apps/api/core';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { useAppStore } from '../../store/useAppStore';
import { CODEMIRROR_EDITOR_ID } from '../editor/providers';
import { FileEditorHost } from '../FileEditorHost';
import { Button } from '../ui/Button';
import { PanelHeader } from '../ui/PanelHeader';
import { Toolbar } from '../ui/Toolbar';

interface SettingsFilePayload {
    path: string;
    content: string;
    modifiedMs?: number;
}

interface SettingsJsonEditorPanelProps {
    active?: boolean;
    onClose?: () => void;
}

/** The retained workspace tab owns its close action. */
const NOOP_CLOSE = () => {};
const SETTINGS_CHANGED_ON_DISK_ERROR_CODE = 'SETTINGS_CHANGED_ON_DISK';

interface NormalizedSettingsError {
    code?: string;
    message: string;
}

/**
 * Normalize backend invoke errors into a stable { code, message } shape.
 * Supports:
 * - structured JSON error strings
 * - Error objects with code/message fields
 * - legacy plain string messages
 */
function normalizeSettingsError(error: unknown): NormalizedSettingsError {
    if (error && typeof error === 'object') {
        const maybeCode = (error as { code?: unknown }).code;
        const maybeMessage = (error as { message?: unknown }).message;
        if (typeof maybeCode === 'string' || typeof maybeMessage === 'string') {
            return {
                code: typeof maybeCode === 'string' ? maybeCode : undefined,
                message:
                    typeof maybeMessage === 'string'
                        ? maybeMessage
                        : 'Failed to save settings.json',
            };
        }
    }

    const rawMessage =
        typeof error === 'string'
            ? error
            : ((error as { message?: string; toString?: () => string } | undefined)?.message ??
              (error as { toString?: () => string } | undefined)?.toString?.() ??
              'Failed to save settings.json');

    const normalizedRaw = rawMessage.startsWith('Error: ')
        ? rawMessage.slice('Error: '.length)
        : rawMessage;

    try {
        const parsed = JSON.parse(normalizedRaw) as { code?: unknown; message?: unknown };
        if (typeof parsed?.message === 'string' || typeof parsed?.code === 'string') {
            return {
                code: typeof parsed.code === 'string' ? parsed.code : undefined,
                message:
                    typeof parsed.message === 'string'
                        ? parsed.message
                        : 'Failed to save settings.json',
            };
        }
    } catch {
        // Non-JSON errors fall back to plain text handling.
    }

    return { message: rawMessage };
}

/**
 * Full-screen, in-app editor for native `settings.json`.
 *
 * Design goals:
 * - Keep users inside Zync (no external editor dependency).
 * - Provide safe write flow with conflict detection + recovery.
 * - Surface external-file changes while editing.
 */
export function SettingsJsonEditorPanel({ onClose, active = true }: SettingsJsonEditorPanelProps) {
    const showToast = useAppStore((state) => state.showToast);
    const loadSettings = useAppStore((state) => state.loadSettings);
    const [settingsJsonContent, setSettingsJsonContent] = useState('{}\n');
    const [settingsJsonModifiedMs, setSettingsJsonModifiedMs] = useState<number | undefined>(
        undefined,
    );
    const [isLoadingSettingsJson, setIsLoadingSettingsJson] = useState(true);
    const [settingsJsonError, setSettingsJsonError] = useState<string | null>(null);
    const [hasExternalChange, setHasExternalChange] = useState(false);
    const pendingRead = useRef<{
        revision: number;
        promise: Promise<SettingsFilePayload>;
    } | null>(null);
    const revision = useRef(0);
    const resume = useRef(false);
    const platform =
        typeof navigator !== 'undefined'
            ? ((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
                  ?.platform ?? navigator.userAgent)
            : '';
    const isMac = /mac/i.test(platform);
    const modKey = isMac ? 'Cmd' : 'Ctrl';

    /** Serialize native reads and ignore replies from before a reload, write or suspension. */
    const readSettings = useCallback(async (cancelled: () => boolean) => {
        while (!cancelled()) {
            const read = (pendingRead.current ??= {
                revision: revision.current,
                promise: invoke<SettingsFilePayload>('settings_read_raw').finally(() => {
                    pendingRead.current = null;
                }),
            });
            try {
                const payload = await read.promise;
                if (read.revision === revision.current) {
                    return payload;
                }
            } catch (error) {
                if (read.revision === revision.current) {
                    throw error;
                }
            }
        }
    }, []);

    /** Mark the load pending so only the visible panel can start or resume it. */
    const requestReload = () => {
        revision.current++;
        setIsLoadingSettingsJson(true);
        setSettingsJsonError(null);
    };

    /** Replace editor content only for initial load or an explicit reload. */
    const loadSettingsJson = useCallback(
        async (cancelled: () => boolean) => {
            try {
                const payload = await readSettings(cancelled);
                if (cancelled() || !payload) {
                    return;
                }
                setSettingsJsonContent(payload.content);
                setSettingsJsonModifiedMs(payload.modifiedMs);
                setHasExternalChange(false);
            } catch (error: unknown) {
                if (cancelled()) {
                    return;
                }
                const normalized = normalizeSettingsError(error);
                setSettingsJsonError(normalized.message);
                if (normalized.code === SETTINGS_CHANGED_ON_DISK_ERROR_CODE) {
                    setHasExternalChange(true);
                }
                showToast('error', normalized.message);
            } finally {
                if (!cancelled()) {
                    setIsLoadingSettingsJson(false);
                }
            }
        },
        [showToast, readSettings],
    );

    /** Preserve optimistic conflict detection and invalidate checks from before the write. */
    const saveSettingsJson = useCallback(
        async (content: string) => {
            setSettingsJsonError(null);
            try {
                const payload = await invoke<SettingsFilePayload>('settings_write_raw', {
                    content,
                    expectedModifiedMs: settingsJsonModifiedMs,
                });
                revision.current++;
                setSettingsJsonModifiedMs(payload.modifiedMs);
                setHasExternalChange(false);
                await loadSettings();
                showToast('success', 'settings.json saved');
            } catch (error: unknown) {
                const normalized = normalizeSettingsError(error);
                setSettingsJsonError(normalized.message);
                if (normalized.code === SETTINGS_CHANGED_ON_DISK_ERROR_CODE) {
                    setHasExternalChange(true);
                }
                showToast('error', normalized.message);
                throw error;
            }
        },
        [loadSettings, settingsJsonModifiedMs, showToast],
    );

    /** Publish restored contents and restart change detection at the restored timestamp. */
    const restoreLastKnownGoodSettings = useCallback(async () => {
        setSettingsJsonError(null);
        try {
            const payload = await invoke<SettingsFilePayload>('settings_restore_last_known_good');
            revision.current++;
            setSettingsJsonContent(payload.content);
            setSettingsJsonModifiedMs(payload.modifiedMs);
            setHasExternalChange(false);
            await loadSettings();
            showToast('success', 'Restored last-known-good settings');
        } catch (error: unknown) {
            const normalized = normalizeSettingsError(error);
            setSettingsJsonError(normalized.message);
            if (normalized.code === SETTINGS_CHANGED_ON_DISK_ERROR_CODE) {
                setHasExternalChange(true);
            }
            showToast('error', normalized.message);
        }
    }, [loadSettings, showToast]);

    // Keep the editor mounted for dirty buffers, but suspend native work while hidden.
    useLayoutEffect(() => {
        let timer: number | undefined;
        let generation = 0;

        /** Cancel the previous schedule and compare timestamps immediately on return. */
        const syncVisibility = () => {
            window.clearTimeout(timer);
            const id = ++generation;
            /** A tab switch, visibility event or cleanup retires this schedule. */
            const cancelled = () => id !== generation || !active || document.hidden;
            if (cancelled()) {
                // Let an in-flight read settle, but never reuse its snapshot on return.
                revision.current++;
                resume.current = true;
                return;
            }
            if (isLoadingSettingsJson) {
                resume.current = false;
                void loadSettingsJson(cancelled);
                return;
            }
            if (hasExternalChange || settingsJsonModifiedMs === undefined) {
                return;
            }

            /** Schedule from completion so slow reads never accumulate. */
            const check = async () => {
                const version = revision.current;
                try {
                    const payload = await readSettings(
                        () => cancelled() || version !== revision.current,
                    );
                    if (cancelled()) {
                        return;
                    }
                    const modifiedMs = payload?.modifiedMs;
                    if (
                        version === revision.current &&
                        modifiedMs !== undefined &&
                        modifiedMs !== settingsJsonModifiedMs
                    ) {
                        setHasExternalChange(true);
                        return;
                    }
                } catch {
                    // Retry transient read errors at the normal interval.
                }
                if (!cancelled()) {
                    timer = window.setTimeout(check, 3000);
                }
            };
            if (resume.current) {
                resume.current = false;
                void check();
            } else {
                timer = window.setTimeout(check, 3000);
            }
        };
        syncVisibility();
        if (!active) {
            return;
        }
        document.addEventListener('visibilitychange', syncVisibility);
        return () => {
            generation++;
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', syncVisibility);
        };
    }, [
        active,
        hasExternalChange,
        isLoadingSettingsJson,
        loadSettingsJson,
        readSettings,
        settingsJsonModifiedMs,
    ]);

    return (
        <div className="h-full flex flex-col animate-in fade-in duration-300 bg-app-bg">
            <PanelHeader
                title="settings.json"
                titleClassName="font-semibold"
                className="min-h-9 px-3 py-1"
                actions={
                    <Toolbar label="Settings JSON actions">
                        <span className="rounded border border-app-border bg-app-surface/40 px-2 py-0.5 text-[10px] font-medium text-app-muted">
                            {modKey}+S
                        </span>
                        <span className="rounded border border-app-border bg-app-surface/40 px-2 py-0.5 text-[10px] font-medium text-app-muted">
                            {modKey}+F
                        </span>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={requestReload}
                        >
                            Reload
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={restoreLastKnownGoodSettings}
                        >
                            Restore
                        </Button>
                    </Toolbar>
                }
            />
            {(hasExternalChange || settingsJsonError) && (
                <div className="border-b border-app-border px-3 py-1.5 text-[11px] text-app-muted space-y-1">
                    {hasExternalChange && (
                        <div className="text-app-warning">
                            settings.json changed externally. Reload before saving.
                        </div>
                    )}
                    {settingsJsonError && (
                        <div className="text-app-danger">{settingsJsonError}</div>
                    )}
                </div>
            )}
            <div className="relative flex-1 min-h-0 overflow-hidden">
                {isLoadingSettingsJson ? (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-[var(--color-app-muted)]">
                        Loading settings.json...
                    </div>
                ) : (
                    <FileEditorHost
                        filename="settings.json"
                        initialContent={settingsJsonContent}
                        onSave={saveSettingsJson}
                        onClose={onClose || NOOP_CLOSE}
                        hideToolbar
                        preferredProviderId={CODEMIRROR_EDITOR_ID}
                    />
                )}
            </div>
        </div>
    );
}
