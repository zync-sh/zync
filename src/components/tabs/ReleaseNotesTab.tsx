import { ChevronDown, ExternalLink, Gift, Tag } from 'lucide-react';
import React, { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
    buildHeadingIdLookup,
    extractToc,
    headingKey,
    headingLookupKey,
    slugify,
} from '../../lib/releaseNotes/headings';
import { getNodeText } from '../../lib/releaseNotes/reactText';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/Button.js';
import { ReleaseNotesMarkdown } from './releaseNotes/ReleaseNotesMarkdown';

interface GithubRelease {
    tag_name: string;
    name: string;
    published_at: string;
    body: string;
    html_url: string;
}

const SECTION_BADGES: Record<string, { label: string; color: string }> = {
    added: { label: '+ Added', color: 'bg-app-success/15 text-app-success border-app-success/30' },
    fixed: { label: '! Fixed', color: 'bg-app-danger/15 text-app-danger border-app-danger/30' },
    changed: { label: '* Changed', color: 'bg-blue-500/15 text-app-info border-blue-500/30' },
    security: {
        label: 'Security',
        color: 'bg-app-warning/15 text-app-warning border-app-warning/30',
    },
    enhancements: {
        label: 'Enhancements',
        color: 'bg-app-accent/15 text-app-accent border-app-accent/30',
    },
    deprecated: {
        label: 'Deprecated',
        color: 'bg-app-warning/15 text-app-warning border-app-warning/30',
    },
    removed: { label: 'Removed', color: 'bg-app-danger/15 text-app-danger border-app-danger/30' },
};

/** Format a release date for display. */
function formatDate(iso: string): string {
    if (!iso) {
        return '';
    }
    return new Date(iso).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
}

/** Present release information and links for the selected version. */
const ReleaseNotesTab: React.FC = () => {
    const [releases, setReleases] = useState<GithubRelease[]>([]);
    const [selected, setSelected] = useState<GithubRelease | null>(null);
    const [isLoadingList, setIsLoadingList] = useState(true);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [appVersion, setAppVersion] = useState('');
    const [activeSection, setActiveSection] = useState('');

    const contentRef = useRef<HTMLDivElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const closeTab = useAppStore((state) => state.closeTab);
    const tabs = useAppStore((state) => state.tabs);
    const themeSetting = useAppStore((state) => state.settings.theme);
    const thisTab = tabs.find((t) => t.type === 'release-notes');

    const resolvedTheme = useMemo(() => {
        if (themeSetting !== 'system') {
            return themeSetting;
        }
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }, [themeSetting]);

    const isLightTheme = resolvedTheme === 'light' || resolvedTheme === 'light-warm';

    useEffect(() => {
        /** Close the release picker when clicking outside it. */
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;
        let mounted = true;

        /** Load release entries for the current view. */
        const run = async () => {
            setIsLoadingList(true);
            try {
                const [ver, res] = await Promise.all([
                    window.ipcRenderer.invoke('app:getVersion'),
                    fetch('https://api.github.com/repos/zync-sh/zync/releases?per_page=10', {
                        signal,
                    }),
                ]);

                if (!mounted) {
                    return;
                }

                setAppVersion(ver);
                if (!res.ok) {
                    throw new Error('GitHub API error');
                }

                const data: GithubRelease[] = await res.json();
                if (!mounted) {
                    return;
                }

                setReleases(data);
                const match = data.find((r) => r.tag_name === `v${ver}`) || data[0] || null;
                setSelected(match);
            } catch (err: any) {
                if (err.name === 'AbortError') {
                    return;
                }
                console.error('Failed to fetch releases:', err);
                if (mounted) {
                    setSelected({
                        tag_name: '',
                        name: 'Offline',
                        published_at: '',
                        body: 'Could not load release notes. Please check your internet connection or visit the [Releases page](https://github.com/zync-sh/zync/releases) directly.',
                        html_url: 'https://github.com/zync-sh/zync/releases',
                    });
                }
            } finally {
                if (mounted) {
                    setIsLoadingList(false);
                }
            }
        };

        run();

        return () => {
            mounted = false;
            controller.abort();
        };
    }, []);

    const currentRelease = selected;
    const markdownBody = currentRelease?.body || '';

    const toc = useMemo(() => extractToc(markdownBody), [markdownBody]);

    useEffect(() => {
        setActiveSection('');
    }, [markdownBody]);

    useEffect(() => {
        if (!contentRef.current) {
            return;
        }

        const headings = contentRef.current.querySelectorAll('h1, h2, h3');
        const observer = new IntersectionObserver(
            (entries) => {
                for (const e of entries) {
                    if (e.isIntersecting) {
                        setActiveSection(e.target.id);
                        break;
                    }
                }
            },
            { rootMargin: '-20px 0px -80% 0px' },
        );

        headings.forEach((h) => observer.observe(h));
        return () => observer.disconnect();
    }, [markdownBody, toc]);

    const scrollToSection = useCallback((id: string) => {
        const target =
            contentRef.current?.querySelector<HTMLElement>(`[id="${id}"]`) ??
            document.getElementById(id);

        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, []);

    const headingIdByKey = useMemo(() => buildHeadingIdLookup(toc), [toc]);
    const fallbackSlugMapRef = useRef(new Map<string, number>());
    useEffect(() => {
        fallbackSlugMapRef.current = new Map();
    }, [toc]);

    const renderHeading = useCallback(
        (level: 1 | 2 | 3, children: ReactNode) => {
            const text = getNodeText(children);
            const id =
                headingIdByKey.get(headingLookupKey(level, text)) ??
                slugify(text, fallbackSlugMapRef.current);
            const badge = SECTION_BADGES[headingKey(text)];

            const inner = (
                <span className="group flex items-center gap-2.5 scroll-mt-6">
                    {badge ? (
                        <span
                            className={`inline-flex items-center rounded-md border px-2.5 py-1 text-sm font-semibold tracking-tight ${badge.color}`}
                        >
                            {badge.label}
                        </span>
                    ) : (
                        <span className="text-[var(--color-app-text)]">{children}</span>
                    )}
                    <a
                        href={`#${id}`}
                        className="select-none text-sm text-[var(--color-app-muted)] opacity-0 transition-opacity hover:opacity-80 group-hover:opacity-40"
                    >
                        #
                    </a>
                </span>
            );

            if (level === 1) {
                return (
                    <h1
                        id={id}
                        className="mb-3 mt-6 text-2xl font-bold first:mt-0"
                    >
                        {inner}
                    </h1>
                );
            }
            if (level === 2) {
                return (
                    <h2
                        id={id}
                        className="mb-3 mt-6 text-xl font-bold first:mt-0"
                    >
                        {inner}
                    </h2>
                );
            }
            return (
                <h3
                    id={id}
                    className="mb-2 mt-4 text-lg font-semibold first:mt-0"
                >
                    {inner}
                </h3>
            );
        },
        [headingIdByKey],
    );

    return (
        <div className="flex h-full flex-col bg-[var(--color-app-bg)]">
            <div className="shrink-0 border-b border-[var(--color-app-border)]/50 bg-[var(--color-app-surface)] px-6 py-3.5">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-app-accent)]/20 text-app-accent">
                            <Gift size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-semibold leading-none text-[var(--color-app-text)]">
                                What's New in Zync
                            </h1>
                            {currentRelease?.published_at && (
                                <p className="mt-0.5 text-[10px] text-[var(--color-app-muted)]">
                                    {formatDate(currentRelease.published_at)}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <div
                            className="relative"
                            ref={dropdownRef}
                        >
                            <button
                                onClick={() => setIsDropdownOpen((v) => !v)}
                                disabled={isLoadingList}
                                className="flex items-center gap-2 rounded-md border border-[var(--color-app-border)] bg-[var(--color-app-bg)] px-3 py-1.5 text-xs transition-colors hover:border-[var(--color-app-accent)]/50 disabled:opacity-50"
                            >
                                <Tag
                                    size={11}
                                    className="text-app-accent"
                                />
                                <span className="font-mono text-[var(--color-app-text)]">
                                    {currentRelease?.tag_name ||
                                        (isLoadingList ? 'Loading...' : 'Select')}
                                </span>
                                <ChevronDown
                                    size={11}
                                    className={`text-[var(--color-app-muted)] transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`}
                                />
                            </button>

                            {isDropdownOpen && (
                                <div className="animate-in slide-in-from-top-1 absolute right-0 top-full z-50 mt-1.5 w-44 overflow-hidden rounded-lg border border-[var(--color-app-border)] bg-[var(--color-app-surface)] shadow-2xl fade-in duration-150">
                                    {releases.map((r) => (
                                        <button
                                            key={r.tag_name}
                                            onClick={() => {
                                                setSelected(r);
                                                setIsDropdownOpen(false);
                                                contentRef.current?.scrollTo(0, 0);
                                            }}
                                            className={`w-full px-3 py-2 text-xs transition-colors hover:bg-[var(--color-app-bg)] ${r.tag_name === currentRelease?.tag_name ? 'text-app-accent' : 'text-[var(--color-app-text)]'}`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="font-mono">{r.tag_name}</span>
                                                {r.tag_name === `v${appVersion}` && (
                                                    <span className="rounded-full bg-[var(--color-app-accent)]/20 px-1.5 py-0.5 text-[9px] text-app-accent">
                                                        current
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {currentRelease?.html_url && (
                            <a
                                href={currentRelease.html_url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 rounded-md border border-[var(--color-app-border)] px-3 py-1.5 text-xs text-[var(--color-app-muted)] transition-colors hover:border-[var(--color-app-border)]/70 hover:text-[var(--color-app-text)]"
                            >
                                <ExternalLink size={11} />
                                GitHub
                            </a>
                        )}

                        {thisTab && (
                            <Button
                                size="custom"
                                variant="primary"
                                onClick={() => closeTab(thisTab.id)}
                                className="rounded-md bg-[var(--color-app-accent)] px-4 py-1.5 text-xs font-medium text-control-on-primary transition-all enabled:hover:bg-control-primary-hover"
                            >
                                Got it!
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            <div className="flex flex-1 overflow-hidden">
                {toc.length > 1 && (
                    <aside className="custom-scrollbar hidden w-52 shrink-0 overflow-y-auto border-r border-[var(--color-app-border)]/40 bg-[var(--color-app-surface)]/40 px-3 py-5 md:block">
                        <p className="mb-3 px-1 text-[9px] font-semibold uppercase tracking-widest text-[var(--color-app-muted)]/60">
                            On this page
                        </p>
                        {toc.map((entry) => (
                            <button
                                key={entry.id}
                                onClick={() => scrollToSection(entry.id)}
                                className={`block w-full truncate rounded-md px-2 py-1 text-left text-xs leading-snug transition-colors ${entry.level === 1 ? 'font-semibold' : entry.level === 2 ? 'pl-3 font-medium' : 'pl-5 text-[11px]'} ${activeSection === entry.id ? 'bg-[var(--color-app-accent)]/10 text-app-accent' : 'text-[var(--color-app-muted)] hover:bg-[var(--color-app-bg)]/70 hover:text-[var(--color-app-text)]'}`}
                            >
                                {entry.text}
                            </button>
                        ))}
                    </aside>
                )}

                <div
                    ref={contentRef}
                    className="custom-scrollbar flex-1 overflow-y-auto"
                >
                    {isLoadingList ? (
                        <div className="flex h-full flex-col items-center justify-center gap-4 text-[var(--color-app-muted)]">
                            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--color-app-accent)] border-t-transparent" />
                            <span className="text-sm animate-pulse">Fetching release notes...</span>
                        </div>
                    ) : (
                        <div className="mx-auto max-w-3xl px-8 py-6">
                            <div className="mb-8 border-b border-[var(--color-app-border)]/40 pb-6">
                                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--color-app-accent)]/20 bg-[var(--color-app-accent)]/10 px-2.5 py-1">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-app-accent">
                                        Release
                                    </span>
                                    <span className="font-mono text-[10px] text-app-accent">
                                        {currentRelease?.tag_name}
                                    </span>
                                </div>
                                <h2 className="mb-1 text-3xl font-bold text-[var(--color-app-text)]">
                                    {currentRelease?.name || currentRelease?.tag_name}
                                </h2>
                                {currentRelease?.published_at && (
                                    <p className="text-sm text-[var(--color-app-muted)]">
                                        {formatDate(currentRelease.published_at)}
                                    </p>
                                )}
                            </div>

                            <div className="text-sm leading-7 text-[var(--color-app-text)]/90">
                                <ReleaseNotesMarkdown
                                    markdown={markdownBody}
                                    isLightTheme={isLightTheme}
                                    renderHeading={renderHeading}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default ReleaseNotesTab;
