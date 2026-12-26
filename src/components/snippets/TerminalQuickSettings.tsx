import { Minus, Plus } from 'lucide-react';

import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { TerminalMouseControls } from '../settings/common/TerminalMouseControls';
import { TerminalShortcutControl } from '../settings/common/TerminalShortcutControl';
import { Toggle } from '../settings/common/Toggle';
import {
    DEFAULT_TERMINAL_GPU_ACCELERATION,
    TERMINAL_FONT_SIZE_MAX,
    TERMINAL_FONT_SIZE_MIN,
} from '../settings/constants/defaults';
import { IconButton } from '../ui/IconButton.js';

const CURSOR_STYLES = [
    { id: 'block' as const, label: 'Block' },
    { id: 'bar' as const, label: 'Bar' },
    { id: 'underline' as const, label: 'Line' },
];

/** Sidebar shortcuts edit global terminal preferences through the ordinary settings updater. */
export function TerminalQuickSettings() {
    const settings = useAppStore((s) => s.settings);
    const updateTerminalSettings = useAppStore((s) => s.updateTerminalSettings);
    const showToast = useAppStore((s) => s.showToast);

    const fontSize = settings.terminal.fontSize;
    const gpu = settings.terminal.gpuAcceleration ?? DEFAULT_TERMINAL_GPU_ACCELERATION;

    const fail = (label: string, error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        showToast('error', `Failed to save ${label}: ${message}`);
    };

    const bumpFont = (delta: number) => {
        const next = Math.max(
            TERMINAL_FONT_SIZE_MIN,
            Math.min(TERMINAL_FONT_SIZE_MAX, fontSize + delta),
        );
        if (next === fontSize) {
            return;
        }
        void updateTerminalSettings({ fontSize: next }).catch((e) => fail('font size', e));
    };

    return (
        <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-track-transparent scrollbar-thumb-app-border/40 px-2 py-2 space-y-3">
            <p className="px-1 text-[10px] text-app-muted leading-relaxed">
                Global terminal preferences. Changes apply to all sessions. Full options stay in
                Settings.
            </p>

            <div className="rounded-lg border border-app-border/40 bg-app-surface/20 px-2 py-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-app-text">Font size</span>
                    <div className="flex items-center gap-1">
                        <IconButton
                            size="custom"
                            variant="ghost"
                            type="button"
                            className="h-6 w-6 rounded-md border border-app-border/40 text-app-muted hover:text-app-text hover:bg-app-surface flex items-center justify-center"
                            onClick={() => bumpFont(-1)}
                            label="Decrease font size"
                            icon={
                                <>
                                    <Minus size={10} />
                                </>
                            }
                        />
                        <span className="w-8 text-center text-[11px] font-mono text-app-accent">
                            {fontSize}
                        </span>
                        <IconButton
                            size="custom"
                            variant="ghost"
                            type="button"
                            className="h-6 w-6 rounded-md border border-app-border/40 text-app-muted hover:text-app-text hover:bg-app-surface flex items-center justify-center"
                            onClick={() => bumpFont(1)}
                            label="Increase font size"
                            icon={
                                <>
                                    <Plus size={10} />
                                </>
                            }
                        />
                    </div>
                </div>

                <div className="space-y-1">
                    <span className="text-[11px] font-medium text-app-text">Cursor</span>
                    <div
                        className="flex gap-1"
                        role="group"
                        aria-label="Cursor style"
                    >
                        {CURSOR_STYLES.map((style) => (
                            <button
                                key={style.id}
                                type="button"
                                onClick={() => {
                                    void updateTerminalSettings({ cursorStyle: style.id }).catch(
                                        (e) => fail('cursor', e),
                                    );
                                }}
                                className={cn(
                                    'flex-1 h-7 rounded-md text-[10px] font-medium border transition-colors',
                                    settings.terminal.cursorStyle === style.id
                                        ? 'border-app-accent/50 bg-app-accent/15 text-app-text'
                                        : 'border-app-border/40 text-app-muted hover:text-app-text hover:bg-app-surface/40',
                                )}
                            >
                                {style.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="rounded-lg border border-app-border/40 bg-app-surface/20 overflow-hidden">
                <Toggle
                    label="GPU renderer"
                    description="WebGL when available"
                    checked={gpu}
                    onChange={(v) => {
                        void updateTerminalSettings({ gpuAcceleration: v }).catch((e) =>
                            fail('GPU', e),
                        );
                    }}
                />
            </div>
            <div className="rounded-lg border border-app-border/40 bg-app-surface/20 overflow-hidden">
                <TerminalShortcutControl />
                <TerminalMouseControls
                    settings={settings.terminal}
                    onChange={updateTerminalSettings}
                />
            </div>
        </div>
    );
}
