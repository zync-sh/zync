import { ChevronRight, Folder as FolderIcon, FolderOpen } from 'lucide-react';
import { memo } from 'react';

import { cn } from '../../../lib/utils';

interface ConnectedHostsGroupProps {
    count: number;
    expanded: boolean;
    onToggle: () => void;
    compactMode: boolean;
}

/** Keep expansion state in the list so scrolling the header away never resets it. */
export const ConnectedHostsGroup = memo(function ConnectedHostsGroup({
    count,
    expanded,
    onToggle,
    compactMode,
}: ConnectedHostsGroupProps) {
    return (
        <div
            role="button"
            tabIndex={0}
            aria-expanded={expanded}
            aria-label={`Connected hosts, ${count}`}
            onClick={onToggle}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onToggle();
                }
            }}
            className={cn(
                'group relative flex cursor-pointer items-center rounded-lg select-none transition-colors',
                compactMode ? 'gap-2 px-2 py-1 text-xs' : 'gap-2 px-4 py-1.5 text-sm',
                'text-app-muted hover:bg-app-surface/30 hover:text-app-text',
                expanded && 'text-app-text',
            )}
        >
            <div className={cn('transition-transform duration-200', expanded && 'rotate-90')}>
                <ChevronRight size={compactMode ? 12 : 14} />
            </div>
            {expanded ? (
                <FolderOpen
                    size={compactMode ? 14 : 16}
                    className="shrink-0 text-app-accent/80"
                />
            ) : (
                <FolderIcon
                    size={compactMode ? 14 : 16}
                    className="shrink-0"
                />
            )}
            <span className="flex min-w-0 flex-1 items-center gap-2 truncate font-semibold">
                Connected
                <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500/90"
                    title="Live sessions"
                    aria-hidden
                />
            </span>
            <span className="ml-auto mr-1 text-[10px] tabular-nums text-app-muted/50 group-hover:text-app-muted/70">
                {count}
            </span>
        </div>
    );
});
