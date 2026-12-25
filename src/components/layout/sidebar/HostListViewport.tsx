import {
    type DragEventHandler,
    Fragment,
    type ReactNode,
    useCallback,
    useMemo,
    useState,
} from 'react';

import { mountedRows } from '../../ui/rowWindow';
import { type HostRow, type RowHeights, rowOffsets } from './hostRows';

interface HostListViewportProps {
    rows: HostRow[];
    renderRow: (row: HostRow) => ReactNode;
    empty: ReactNode;
    onDragOver: DragEventHandler<HTMLDivElement>;
    onDrop: DragEventHandler<HTMLDivElement>;
}

/** Share one observer across mounted rows. Measurements follow compact mode, zoom and font changes. */
function useRowMeasurements() {
    const [heights, setHeights] = useState<RowHeights>({});
    const [height, setHeight] = useState(0);
    const [observer] = useState(
        () =>
            new ResizeObserver((entries) => {
                const sizes: RowHeights = {};
                for (const entry of entries) {
                    const kind = entry.target.getAttribute('data-host-kind') as
                        | HostRow['kind']
                        | null;
                    if (!kind) {
                        setHeight(entry.contentRect.height);
                    } else {
                        const size =
                            entry.borderBoxSize[0]?.blockSize ??
                            (entry.target as HTMLElement).offsetHeight;
                        if (size > 0) {
                            sizes[kind] = size;
                        }
                    }
                }
                setHeights((current) => {
                    for (const kind of Object.keys(sizes) as HostRow['kind'][]) {
                        if (current[kind] !== sizes[kind]) {
                            return { ...current, ...sizes };
                        }
                    }
                    return current;
                });
            }),
    );

    const observe = useCallback(
        (node: HTMLDivElement | null) => {
            if (node) {
                observer.observe(node, { box: 'border-box' });
                return () => observer.unobserve(node);
            }
        },
        [observer],
    );

    return { observe, heights, height };
}

/** Keep native scrolling, focus and drag behavior while bounding the number of live host controls. */
export function HostListViewport({
    rows,
    renderRow,
    empty,
    onDragOver,
    onDrop,
}: HostListViewportProps) {
    const { observe, heights, height } = useRowMeasurements();
    const [top, setTop] = useState(0);
    const [focusKey, setFocusKey] = useState<string>();
    const [dragKey, setDragKey] = useState<string>();
    const offsets = useMemo(() => rowOffsets(rows, heights), [rows, heights]);
    const focused = useMemo(
        () => (focusKey ? rows.findIndex((row) => row.key === focusKey) : -1),
        [rows, focusKey],
    );
    const dragged = useMemo(
        () => (dragKey ? rows.findIndex((row) => row.key === dragKey) : -1),
        [rows, dragKey],
    );
    const indices = mountedRows(offsets, top, height, focused, dragged);

    return (
        <div
            ref={observe}
            data-host-viewport
            className="flex-1 min-h-20 [contain:size] [overflow-anchor:none] overflow-y-auto scrollbar-hide p-2"
            onScroll={(event) => setTop(event.currentTarget.scrollTop)}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onDragEndCapture={() => setDragKey(undefined)}
            onBlurCapture={(event) => {
                // During Tab traversal the next control must stay mounted until it receives focus.
                if (!event.currentTarget.contains(event.relatedTarget)) {
                    setFocusKey(undefined);
                }
            }}
        >
            {rows.length === 0 && empty}
            {indices.map((index, position) => {
                const row = rows[index];
                const previousEnd = position ? offsets[indices[position - 1] + 1] : 0;
                const gap = offsets[index] - previousEnd;
                return (
                    <Fragment key={row.key}>
                        {gap > 0 && (
                            <div
                                aria-hidden
                                style={{ height: gap }}
                            />
                        )}
                        <div
                            ref={observe}
                            data-host-kind={row.kind}
                            className="relative pb-0.5"
                            style={
                                row.depth ? { paddingLeft: `${row.depth * 1.25}rem` } : undefined
                            }
                            onFocusCapture={() => setFocusKey(row.key)}
                            onDragStartCapture={() => setDragKey(row.key)}
                        >
                            {row.depth > 0 && (
                                <span
                                    aria-hidden
                                    className="pointer-events-none absolute inset-y-0 left-0 text-app-border/30"
                                    style={{
                                        width: `${row.depth * 1.25}rem`,
                                        backgroundImage:
                                            'repeating-linear-gradient(to right, transparent 0 1rem, currentColor 1rem calc(1rem + 1px), transparent calc(1rem + 1px) 1.25rem)',
                                    }}
                                />
                            )}
                            {renderRow(row)}
                        </div>
                    </Fragment>
                );
            })}
            {indices.length > 0 && (
                <div
                    aria-hidden
                    style={{
                        height: offsets[rows.length] - offsets[indices[indices.length - 1] + 1],
                    }}
                />
            )}
        </div>
    );
}
