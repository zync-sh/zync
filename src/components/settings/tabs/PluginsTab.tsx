import { clsx } from 'clsx';
import { Play, RefreshCw } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';

import { Button } from '../../ui/Button.js';

export type PluginTab = 'installed' | 'marketplace' | 'developer';

interface PluginsTabProps {
    pluginTab: PluginTab;
    setPluginTab: (tab: PluginTab) => void;
    needsRestart: boolean;
    onRestartNow: () => void;
    content: ReactNode;
}

const PLUGIN_TABS: Array<{ key: PluginTab; label: string }> = [
    { key: 'installed', label: 'Installed' },
    { key: 'marketplace', label: 'Marketplace' },
    { key: 'developer', label: 'Developer' },
];

/** Navigate between plugin management views. */
export function PluginsTab({
    pluginTab,
    setPluginTab,
    needsRestart,
    onRestartNow,
    content,
}: PluginsTabProps) {
    /** Move focus and selection to a valid plugin tab. */
    const moveTab = (nextIndex: number) => {
        const nextTab = PLUGIN_TABS[nextIndex];
        if (!nextTab) {
            return;
        }
        setPluginTab(nextTab.key);
        requestAnimationFrame(() => {
            document.getElementById(`plugins-tab-${nextTab.key}`)?.focus();
        });
    };

    const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
        if (event.key === 'ArrowRight') {
            event.preventDefault();
            moveTab((currentIndex + 1) % PLUGIN_TABS.length);
            return;
        }
        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            moveTab((currentIndex - 1 + PLUGIN_TABS.length) % PLUGIN_TABS.length);
            return;
        }
        if (event.key === 'Home') {
            event.preventDefault();
            moveTab(0);
            return;
        }
        if (event.key === 'End') {
            event.preventDefault();
            moveTab(PLUGIN_TABS.length - 1);
        }
    };

    return (
        <div className="h-full flex flex-col space-y-4 animate-in fade-in duration-300 overflow-hidden">
            <div className="mx-0 shrink-0">
                <div
                    className="flex bg-[var(--color-app-surface)]/50 p-1 rounded-lg border border-[var(--color-app-border)]/50"
                    role="tablist"
                    aria-label="Plugin sections"
                >
                    {PLUGIN_TABS.map((tab, index) => (
                        <button
                            key={tab.key}
                            id={`plugins-tab-${tab.key}`}
                            role="tab"
                            aria-selected={pluginTab === tab.key}
                            aria-controls={`plugins-panel-${tab.key}`}
                            tabIndex={pluginTab === tab.key ? 0 : -1}
                            onClick={() => setPluginTab(tab.key)}
                            onKeyDown={(event) => handleTabKeyDown(event, index)}
                            className={clsx(
                                'flex-1 py-1.5 text-xs font-medium rounded-md transition-all',
                                pluginTab === tab.key
                                    ? 'bg-[var(--color-app-accent)] text-control-on-primary shadow-sm'
                                    : 'text-[var(--color-app-muted)] hover:text-[var(--color-app-text)] hover:bg-[var(--color-app-surface)]',
                            )}
                            type="button"
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {needsRestart && (
                <div className="mx-0 p-2.5 rounded-lg bg-[var(--color-app-accent)]/10 border border-[var(--color-app-accent)]/20 flex items-center justify-between animate-in slide-in-from-top-2">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-[var(--color-app-accent)]/20 flex items-center justify-center text-app-accent">
                            <RefreshCw
                                size={14}
                                className="animate-spin-slow"
                            />
                        </div>
                        <div>
                            <p className="text-[11px] font-semibold text-[var(--color-app-text)]">
                                Restart Required
                            </p>
                            <p className="text-[10px] text-[var(--color-app-muted)]">
                                Changes will take effect after a restart.
                            </p>
                        </div>
                    </div>
                    <Button
                        size="custom"
                        variant="primary"
                        type="button"
                        onClick={onRestartNow}
                        className="px-3 py-1.5 rounded-md bg-[var(--color-app-accent)] text-control-on-primary text-[10px] font-medium enabled:hover:bg-control-primary-hover transition-all flex items-center gap-1.5 shadow-sm"
                    >
                        <Play size={10} />
                        Restart Now
                    </Button>
                </div>
            )}

            <div
                className="flex-1 overflow-y-auto px-0 pb-1 scrollbar-hide"
                role="tabpanel"
                id={`plugins-panel-${pluginTab}`}
                aria-labelledby={`plugins-tab-${pluginTab}`}
            >
                {content}
            </div>
        </div>
    );
}
