import { clsx } from 'clsx';
import { Download, Loader2, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { usePlugins } from '../../context/PluginContext';
import { compareVersion } from '../../features/plugins/marketplace/releases';
import type { InstalledPlugin, RegistryPlugin } from '../../features/plugins/types';
import {
    formatEditorCapabilities,
    getPluginCategory,
    getPluginCategoryLabel,
    type PluginCategory,
} from '../editor/providers';
import { Button } from '../ui/Button.js';
import { Select } from '../ui/Select';
import { IconResolver } from './common/IconResolver';

interface MarketplaceProps {
    registry: RegistryPlugin[];
    selectedRegistry: RegistryPlugin[];
    betaPluginIds: ReadonlySet<string>;
    onSetPluginBeta: (pluginId: string, enabled: boolean) => Promise<void>;
    onInspectPlugin: (plugin: RegistryPlugin) => Promise<void>;
    onUninstallPlugin: (plugin: InstalledPlugin) => Promise<void>;
}

// Robust Image component with fallback to IconResolver
/** Render the available plugin artwork or its fallback icon. */
const PluginImage = ({
    url,
    icon,
    localIcon,
    path,
    name,
    size = 20,
}: {
    url?: string;
    icon?: string;
    localIcon?: string;
    path?: string;
    name: string;
    size?: number;
}) => {
    const [error, setError] = useState(false);
    let safeUrl: string | undefined;
    try {
        const parsed = new URL(url ?? '');
        if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
            safeUrl = parsed.href;
        }
    } catch {
        /* Missing or invalid thumbnails use the package icon. */
    }

    const fallback =
        safeUrl && !error ? (
            <img
                src={safeUrl}
                alt={name}
                className="w-full h-full object-contain p-1"
                referrerPolicy="no-referrer"
                onError={() => setError(true)}
            />
        ) : (
            <IconResolver
                name={icon}
                size={size}
            />
        );

    if (!(path && localIcon?.trim()) && safeUrl && !error) {
        return fallback;
    }

    return (
        <div className="w-full h-full flex items-center justify-center bg-[var(--color-app-bg)] text-app-accent">
            {path && localIcon?.trim() ? (
                <IconResolver
                    name={localIcon}
                    path={path}
                    size={size}
                    fallback={fallback}
                />
            ) : (
                fallback
            )}
        </div>
    );
};

/** Present registry entries and actions available for each plugin. */
export function Marketplace({
    registry,
    selectedRegistry,
    betaPluginIds,
    onSetPluginBeta,
    onInspectPlugin,
    onUninstallPlugin,
}: MarketplaceProps) {
    const { plugins: installedPlugins } = usePlugins();
    const [installingId, setInstallingId] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<'all' | PluginCategory>('all');
    const registryTrust = registry.some((plugin) => plugin.registryVerified) ? 'trusted' : 'legacy';

    const handleInstall = async (plugin: RegistryPlugin) => {
        setInstallingId(plugin.id);
        try {
            await onInspectPlugin(plugin);
        } catch (err: any) {
            console.error(err);
            alert(`Failed to install: ${err.message || err}`);
        } finally {
            setInstallingId(null);
        }
    };

    /** Uninstall the chosen plugin and refresh the marketplace state. */
    const handleUninstall = async (id: string) => {
        const plugin = installedPlugins.find((item) => item.manifest.id === id);
        if (!plugin || plugin.path.startsWith('builtin://')) {
            return;
        }
        setInstallingId(id); // Use same loading state
        try {
            await onUninstallPlugin(plugin);
        } finally {
            setInstallingId(null);
        }
    };

    /** Check whether the marketplace entry is installed locally. */
    const isInstalled = (id: string) => {
        return installedPlugins.some((p) => p.manifest.id === id);
    };

    /** Look up the installed version for a marketplace entry. */
    const getInstalledVersion = (id: string) => {
        const p = installedPlugins.find((p) => p.manifest.id === id);
        return p?.manifest.version;
    };

    const filteredPlugins = selectedRegistry.filter(
        (p) =>
            (categoryFilter === 'all' || getPluginCategory(p) === categoryFilter) &&
            (p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                p.description.toLowerCase().includes(searchQuery.toLowerCase())),
    );

    const categoryFilters: Array<{ value: 'all' | PluginCategory; label: string }> = [
        { value: 'all', label: 'All' },
        { value: 'editor-provider', label: getPluginCategoryLabel('editor-provider') },
        { value: 'theme', label: getPluginCategoryLabel('theme') },
        { value: 'icon-theme', label: getPluginCategoryLabel('icon-theme') },
        { value: 'tool', label: getPluginCategoryLabel('tool') },
    ];

    return (
        <div className="flex flex-col h-full bg-[var(--color-app-bg)] text-[var(--color-app-text)]">
            {/* Header / Search */}
            <div className="p-4 border-b border-[var(--color-app-border)] flex items-center gap-3">
                <Search className="w-4 h-4 text-[var(--color-app-muted)]" />
                <input
                    type="text"
                    placeholder="Search plugins & themes..."
                    className="bg-transparent border-none outline-none flex-1 placeholder-[var(--color-app-muted)] text-sm"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                />
                <div className="w-[150px] shrink-0">
                    <Select
                        value={categoryFilter}
                        onChange={(value) => setCategoryFilter(value as 'all' | PluginCategory)}
                        options={categoryFilters.map((item) => ({
                            value: item.value,
                            label: item.label,
                        }))}
                        showSearch={false}
                        placeholder="Category"
                        triggerClassName="h-8 rounded-md border-[var(--color-app-border)] text-xs"
                        itemClassName="text-xs"
                        showCheck={false}
                    />
                </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {filteredPlugins.map((plugin) => {
                    const localPlugin = installedPlugins.find(
                        (candidate) => candidate.manifest.id === plugin.id,
                    );
                    const installed = isInstalled(plugin.id);
                    const localVersion = getInstalledVersion(plugin.id);
                    const processing = installingId === plugin.id;
                    const revoked = Boolean(plugin.revokedReason);
                    const betaAvailable = registry.some(
                        (release) =>
                            release.id === plugin.id &&
                            release.channel === 'beta' &&
                            !release.revokedReason,
                    );
                    const betaEnabled = betaPluginIds.has(plugin.id);
                    const categoryLabel = getPluginCategoryLabel(getPluginCategory(plugin));

                    return (
                        <div
                            key={plugin.id}
                            className={clsx(
                                'p-2.5 rounded-lg flex gap-3 border transition-colors',
                                'border-[var(--color-app-border)] hover:bg-[var(--color-app-surface)]',
                            )}
                        >
                            {/* Thumbnail / Icon */}
                            <div className="w-10 h-10 rounded bg-[var(--color-app-surface)] flex items-center justify-center shrink-0 border border-[var(--color-app-border)] overflow-hidden">
                                <PluginImage
                                    key={`${plugin.thumbnailUrl ?? ''}:${localPlugin?.path ?? ''}:${localPlugin?.manifest.icon ?? ''}:${plugin.icon ?? ''}`}
                                    url={plugin.thumbnailUrl}
                                    icon={plugin.icon}
                                    localIcon={localPlugin?.manifest.icon}
                                    path={localPlugin?.path}
                                    name={plugin.name}
                                />
                            </div>

                            {/* Details */}
                            <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="font-medium text-sm text-[var(--color-app-text)] leading-tight">
                                                {plugin.name}
                                            </h3>
                                            <span className="rounded-full border border-[var(--color-app-border)] bg-[var(--color-app-bg)] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[var(--color-app-muted)]">
                                                {categoryLabel}
                                            </span>
                                        </div>
                                        <p className="text-[10px] text-[var(--color-app-muted)] mt-0.5">
                                            v{plugin.version}{' '}
                                            {plugin.channel === 'beta' ? '· Beta' : '· Stable'} • by{' '}
                                            {plugin.publisher ??
                                                plugin.author ??
                                                'Unknown publisher'}
                                        </p>
                                        <p
                                            className={clsx(
                                                'mt-0.5 text-[9px]',
                                                revoked
                                                    ? 'text-app-danger'
                                                    : plugin.registryVerified
                                                      ? 'text-app-success'
                                                      : 'text-app-warning',
                                            )}
                                        >
                                            {revoked
                                                ? `Revoked · ${plugin.revokedReason}`
                                                : plugin.registryVerified
                                                  ? plugin.publisherVerified
                                                      ? 'Verified publisher'
                                                      : 'Signed community publisher'
                                                  : 'Legacy catalog · publisher not verified'}
                                        </p>
                                    </div>
                                    {/* Action Button */}
                                    {installed ? (
                                        <div className="flex items-center gap-2">
                                            {localVersion &&
                                                compareVersion(plugin.version, localVersion) >
                                                    0 && (
                                                    <Button
                                                        size="custom"
                                                        variant="primary"
                                                        onClick={() => handleInstall(plugin)}
                                                        disabled={
                                                            processing ||
                                                            !plugin.registryVerified ||
                                                            revoked
                                                        }
                                                        title={
                                                            revoked
                                                                ? plugin.revokedReason
                                                                : plugin.registryVerified
                                                                  ? 'Review update permissions'
                                                                  : 'A signed marketplace is required'
                                                        }
                                                        className={clsx(
                                                            'px-2 py-1 rounded text-[10px] font-medium flex items-center gap-1.5 transition-colors',
                                                            'bg-app-accent text-control-on-primary enabled:hover:bg-control-primary-hover',
                                                            (processing ||
                                                                !plugin.registryVerified ||
                                                                revoked) &&
                                                                'opacity-50 cursor-not-allowed',
                                                        )}
                                                    >
                                                        {processing &&
                                                        installingId === plugin.id ? (
                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                        ) : (
                                                            <Download className="w-3 h-3" />
                                                        )}
                                                        Update
                                                    </Button>
                                                )}
                                            {!localPlugin?.path.startsWith('builtin://') && (
                                                <Button
                                                    size="custom"
                                                    variant="ghost"
                                                    onClick={() => handleUninstall(plugin.id)}
                                                    disabled={processing}
                                                    className={clsx(
                                                        'px-2 py-1 rounded text-[10px] font-medium flex items-center gap-1.5 transition-colors',
                                                        'bg-[var(--color-app-surface)] hover:bg-app-danger/10 hover:text-app-danger text-[var(--color-app-muted)]',
                                                        processing &&
                                                            'opacity-50 cursor-not-allowed',
                                                    )}
                                                >
                                                    {processing && !installingId ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="w-3 h-3" />
                                                    )}
                                                    Uninstall
                                                </Button>
                                            )}
                                        </div>
                                    ) : (
                                        <Button
                                            size="custom"
                                            variant="primary"
                                            onClick={() => handleInstall(plugin)}
                                            disabled={
                                                processing || !plugin.registryVerified || revoked
                                            }
                                            title={
                                                revoked
                                                    ? plugin.revokedReason
                                                    : plugin.registryVerified
                                                      ? 'Review plugin permissions'
                                                      : 'A signed marketplace is required'
                                            }
                                            className={clsx(
                                                'px-2.5 py-1.5 rounded text-[10px] font-medium flex items-center gap-1.5 transition-colors',
                                                'bg-[var(--color-app-accent)] text-control-on-primary enabled:hover:bg-control-primary-hover',
                                                (processing ||
                                                    !plugin.registryVerified ||
                                                    revoked) &&
                                                    'opacity-50 cursor-not-allowed',
                                            )}
                                        >
                                            {processing ? (
                                                <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                                <Download className="w-3 h-3" />
                                            )}
                                            {revoked
                                                ? 'Revoked'
                                                : plugin.registryVerified
                                                  ? 'Install'
                                                  : 'Unavailable'}
                                        </Button>
                                    )}
                                </div>
                                <p className="text-[11px] text-[var(--color-app-muted)] mt-1 line-clamp-1 opacity-80">
                                    {plugin.description}
                                </p>
                                {plugin.registryVerified && betaAvailable && (
                                    <label className="mt-2 inline-flex items-center gap-1.5 text-[10px] text-[var(--color-app-muted)] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={betaEnabled}
                                            onChange={(event) => {
                                                void onSetPluginBeta(
                                                    plugin.id,
                                                    event.target.checked,
                                                );
                                            }}
                                            aria-label={`Receive beta releases for ${plugin.name}`}
                                        />
                                        Receive beta releases
                                    </label>
                                )}
                                {installed && localVersion?.includes('-') && !betaEnabled && (
                                    <p className="mt-1 text-[10px] text-[var(--color-app-muted)]">
                                        Beta updates are off. This installed beta remains until a
                                        newer stable release is available.
                                    </p>
                                )}
                                {getPluginCategory(plugin) === 'editor-provider' &&
                                plugin.editor?.supports?.length ? (
                                    <p className="mt-1 text-[10px] text-[var(--color-app-muted)]">
                                        Capabilities:{' '}
                                        {formatEditorCapabilities(plugin.editor.supports, 4)}
                                    </p>
                                ) : null}
                            </div>
                        </div>
                    );
                })}

                {filteredPlugins.length === 0 && (
                    <div className="text-center py-12 text-[var(--color-app-muted)]">
                        <p>No results found for "{searchQuery}"</p>
                    </div>
                )}
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-[var(--color-app-border)] text-[10px] text-[var(--color-app-muted)] flex justify-between">
                <span>
                    {registryTrust === 'trusted'
                        ? 'Registry: signed and verified'
                        : 'Registry: legacy catalog'}
                </span>
                {/* <button className="hover:text-[var(--color-app-text)] flex items-center gap-1">
                    <GitBranch className="w-3 h-3" />
                    Submit Plugin
                </button> */}
            </div>
        </div>
    );
}
