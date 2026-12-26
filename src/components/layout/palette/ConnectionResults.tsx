import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { resolveHostIcon } from '../../../features/connections/domain/hostAppearance';
import { useConnectionDisplayLabels } from '../../../features/connections/presentation/useConnectionDisplayLabels';
import type { Connection } from '../../../store/useAppStore';
import { OSIcon } from '../../icons/OSIcon';
import { mountedRows } from '../../ui/rowWindow';
import type { useConnectionPicker } from './useConnectionPicker';

type Picker = ReturnType<typeof useConnectionPicker>;

/** Measure one two-line option including spacing, so the scroll range follows UI font changes. */
export function ConnectionResults({ picker }: { picker: Picker }) {
    const { listRef, matches, active, prefix, selection, hover, onOpen } = picker;
    const optionRef = useRef<HTMLDivElement>(null);
    const [height, setHeight] = useState(480);
    const [rowHeight, setRowHeight] = useState(49);
    const [top, setTop] = useState(0);
    const offsets = useMemo(
        () => Array.from({ length: matches.length + 1 }, (_, i) => i * rowHeight),
        [matches.length, rowHeight],
    );
    const activeConnection = matches[active];
    const visible = mountedRows(offsets, top, height, -1, activeConnection ? active : -1);

    // The parent Command.List attaches its ref after child layout effects run.
    useEffect(() => {
        const list = listRef.current;
        if (!list) {
            return;
        }
        const observer = new ResizeObserver(() => setHeight(list.clientHeight));
        observer.observe(list);

        /** Keep scrolling local to the list so input and command groups stay untouched. */
        const scroll = () => setTop(list.scrollTop);
        scroll();
        list.addEventListener('scroll', scroll);
        return () => {
            observer.disconnect();
            list.removeEventListener('scroll', scroll);
        };
    }, [listRef]);

    useLayoutEffect(() => {
        const row = optionRef.current;
        if (!row) {
            return;
        }
        const observer = new ResizeObserver(([entry]) => {
            const size = entry.borderBoxSize[0]?.blockSize ?? row.offsetHeight;
            if (size > 0) {
                setRowHeight(size);
            }
        });
        observer.observe(row, { box: 'border-box' });
        return () => observer.disconnect();
    }, [activeConnection]);

    useLayoutEffect(() => {
        if (selection?.reveal) {
            optionRef.current?.scrollIntoView({ block: 'nearest' });
        }
    }, [active, selection, rowHeight]);

    if (!matches.length) {
        return <div className="py-6 text-center text-sm text-app-muted">No results found.</div>;
    }

    return (
        <div className="text-[10px] font-semibold text-app-muted uppercase tracking-wider mb-1 px-2 mt-2">
            <div aria-hidden>Connections</div>
            <div
                role="group"
                aria-label="Connections"
                className="relative"
                style={{ height: offsets[matches.length] }}
            >
                {visible.map((index) => (
                    <div
                        key={matches[index].id}
                        ref={index === active ? optionRef : undefined}
                        className="absolute inset-x-0 pb-0.5"
                        style={{ top: offsets[index] }}
                    >
                        <ConnectionOption
                            conn={matches[index]}
                            id={prefix + index}
                            position={index + 1}
                            count={matches.length}
                            selected={index === active}
                            onHover={hover}
                            onOpen={onOpen}
                        />
                    </div>
                ))}
            </div>
        </div>
    );
}

/** Keep the active option accessible by ID even when it is outside the visible window. */
const ConnectionOption = memo(function ConnectionOption({
    conn,
    id,
    position,
    count,
    selected,
    onHover,
    onOpen,
}: {
    conn: Connection;
    id: string;
    position: number;
    count: number;
    selected: boolean;
    onHover: (id: string) => void;
    onOpen: (id: string) => void;
}) {
    const { primary, secondary } = useConnectionDisplayLabels(conn);
    return (
        <div
            id={id}
            role="option"
            aria-selected={selected}
            aria-posinset={position}
            aria-setsize={count}
            data-selected={selected}
            onPointerMove={() => onHover(conn.id)}
            onClick={() => onOpen(conn.id)}
            className="relative flex cursor-pointer select-none items-center rounded-lg px-2 py-1.5 text-sm outline-none data-[selected=true]:bg-app-accent/20 data-[selected=true]:text-app-accent text-app-text transition-colors group"
        >
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-app-surface border border-app-border mr-2 group-data-[selected=true]:border-app-accent/50 group-data-[selected=true]:bg-app-accent/10">
                <OSIcon
                    icon={resolveHostIcon(conn)}
                    className="w-3.5 h-3.5"
                />
            </div>
            <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{primary}</span>
                <span className="truncate text-[10px] text-app-muted/70">{secondary}</span>
            </div>
            {conn.status === 'connected' && (
                <span className="ml-auto text-[10px] bg-green-500/20 text-app-success px-1.5 py-0.5 rounded animate-pulse">
                    Connected
                </span>
            )}
        </div>
    );
});
