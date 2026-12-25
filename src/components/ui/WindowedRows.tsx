import {
    Fragment,
    type ReactNode,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import { mountedRows } from './rowWindow';

export const WINDOW_ROWS_ABOVE = 80;

interface WindowedRowsProps {
    keys: string[];
    estimate: number;
    renderRow: (index: number) => ReactNode;
    /** Keep the active descendant mounted even during independent mouse scrolling. */
    active?: number;
    /** Tab can enter a list of controls from either end. */
    tabbable?: boolean;
}

/** Find the existing scroll owner so an embedded list never adds another scrollbar. */
function scrollOwner(list: HTMLElement): HTMLElement | null {
    for (let node = list.parentElement; node; node = node.parentElement) {
        if (/^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) {
            return node;
        }
    }
    return null;
}

/** Measure visible rows by stable identity, preserving native scrolling and focus across gaps. */
export function WindowedRows({
    keys,
    estimate,
    renderRow,
    active = -1,
    tabbable,
}: WindowedRowsProps) {
    const listRef = useRef<HTMLDivElement>(null);
    const [viewport, setViewport] = useState({ top: 0, height: 480 });
    const [focused, setFocused] = useState<string>();
    const [sizes, setSizes] = useState(new Map<string, number>());
    const [rows] = useState(() => new WeakMap<Element, string>());
    const [observer] = useState(
        () =>
            new ResizeObserver((entries) => {
                setSizes((previous) => {
                    let next = previous;
                    for (const entry of entries) {
                        const key = rows.get(entry.target);
                        const height =
                            entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
                        if (key === undefined || !height || previous.get(key) === height) {
                            continue;
                        }
                        if (next === previous) {
                            next = new Map(previous);
                        }
                        next.set(key, height);
                    }
                    return next;
                });
            }),
    );

    const observe = useCallback(
        (node: HTMLDivElement | null) => {
            if (!node) {
                return;
            }
            rows.set(node, keys[Number(node.dataset.rowIndex)]);
            observer.observe(node);
            return () => {
                observer.unobserve(node);
                rows.delete(node);
            };
        },
        [keys, observer, rows],
    );

    useLayoutEffect(() => {
        const list = listRef.current!;
        const owner = scrollOwner(list);
        const target = owner ?? window;

        /** Account for headers, content above the list and changes in viewport size. */
        const measure = () => {
            const top =
                (owner?.getBoundingClientRect().top ?? 0) - list.getBoundingClientRect().top;
            const height = owner?.clientHeight ?? window.innerHeight;
            setViewport((current) =>
                current.top === top && current.height === height ? current : { top, height },
            );
        };
        measure();
        const resize = new ResizeObserver(measure);
        for (let node: HTMLElement | null = list; node; node = node.parentElement) {
            resize.observe(node);
            if (node === owner) {
                break;
            }
        }
        target.addEventListener('scroll', measure, { passive: true });
        return () => {
            target.removeEventListener('scroll', measure);
            resize.disconnect();
        };
    }, []);

    useEffect(() => {
        const live = new Set(keys);
        setSizes((previous) => {
            let next = previous;
            for (const key of previous.keys()) {
                if (!live.has(key)) {
                    if (next === previous) {
                        next = new Map(previous);
                    }
                    next.delete(key);
                }
            }
            return next;
        });
    }, [keys]);

    const offsets = useMemo(() => {
        const result = [0];
        for (const key of keys) {
            result.push(result[result.length - 1] + (sizes.get(key) ?? estimate));
        }
        return result;
    }, [keys, sizes, estimate]);
    const focusIndex = useMemo(
        () => (focused === undefined ? -1 : keys.indexOf(focused)),
        [keys, focused],
    );
    const indices = mountedRows(
        offsets,
        Math.max(0, viewport.top),
        viewport.height,
        focusIndex,
        active,
    );
    if (tabbable && keys.length) {
        if (indices[0] !== 0) {
            indices.unshift(0);
        }
        if (indices[indices.length - 1] !== keys.length - 1) {
            indices.push(keys.length - 1);
        }
    }
    return (
        <div
            ref={listRef}
            onBlurCapture={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                    setFocused(undefined);
                }
            }}
        >
            {indices.map((index, i) => {
                const gap = offsets[index] - (i ? offsets[indices[i - 1] + 1] : 0);
                return (
                    <Fragment key={keys[index]}>
                        {gap > 0 && (
                            <div
                                aria-hidden
                                style={{ height: gap }}
                            />
                        )}
                        <div
                            ref={observe}
                            data-row-index={index}
                            onFocusCapture={tabbable ? () => setFocused(keys[index]) : undefined}
                        >
                            {renderRow(index)}
                        </div>
                    </Fragment>
                );
            })}
            {indices.length > 0 && (
                <div
                    aria-hidden
                    style={{
                        height: offsets[keys.length] - offsets[indices[indices.length - 1] + 1],
                    }}
                />
            )}
        </div>
    );
}
