import {
    type KeyboardEvent,
    type PointerEvent,
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';

export interface SidebarWidthLimits {
    minWidth: number;
    maxWidth: number;
    defaultWidth: number;
}
export const DEFAULT_SIDEBAR_WIDTH_LIMITS: SidebarWidthLimits = {
    minWidth: 200,
    maxWidth: 600,
    defaultWidth: 288,
};

interface SidebarDrag {
    node: HTMLDivElement;
    pointerId: number;
    startX: number;
    startWidth: number;
    side: 'left' | 'right';
    cursor: string;
    paintedWidth?: number;
}

/** Persist whole pixels while allowing fractional geometry during a drag. */
export function clampSidebarWidth(width: number, limits = DEFAULT_SIDEBAR_WIDTH_LIMITS) {
    return Math.max(
        limits.minWidth,
        Math.min(Number.isFinite(width) ? Math.round(width) : limits.defaultWidth, limits.maxWidth),
    );
}

/** Paint primary and AI sidebar previews locally, committing a single width on release. */
export function useSidebarResize(
    savedWidth: number,
    onCommit: (width: number) => void,
    side: 'left' | 'right' = 'left',
    limits = DEFAULT_SIDEBAR_WIDTH_LIMITS,
    enabled = true,
) {
    const { minWidth, maxWidth, defaultWidth } = limits;
    const clampWidth = useCallback(
        (value: number) => clampSidebarWidth(value, { minWidth, maxWidth, defaultWidth }),
        [minWidth, maxWidth, defaultWidth],
    );
    const [width, setWidth] = useState(clampWidth(savedWidth));
    const [isResizing, setIsResizing] = useState(false);
    const sidebarRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const widthRef = useRef(width);
    const enabledRef = useRef(enabled);
    enabledRef.current = enabled;
    const commitRef = useRef(onCommit);
    commitRef.current = onCommit;
    const drag = useRef<SidebarDrag | null>(null);
    const frame = useRef(0);
    const releaseFrame = useRef(0);
    /** Keep fractional movement visible without republishing the same rounded separator value. */
    const paintWidth = useCallback((value: number, current: SidebarDrag) => {
        const sidebar = sidebarRef.current;
        if (!sidebar) {
            return;
        }
        sidebar.style.width = `${enabledRef.current ? value : 0}px`;
        // Keep sizing local: an inherited live CSS variable invalidates styles
        // across the entire host/AI subtree on every pointer frame.
        if (contentRef.current) {
            contentRef.current.style.width = `${value}px`;
            contentRef.current.style.minWidth = `${value}px`;
        }
        const rounded = Math.round(value);
        if (current.paintedWidth === undefined || Math.round(current.paintedWidth) !== rounded) {
            current.node.setAttribute('aria-valuenow', String(rounded));
        }
        current.paintedWidth = value;
    }, []);

    /** Flush pending pointer input before restoring collapse transitions and saving. */
    const finish = useCallback(
        (commit: boolean) => {
            const current = drag.current;
            if (!current) {
                return;
            }
            drag.current = null;
            cancelAnimationFrame(frame.current);
            frame.current = 0;
            if (current.node.hasPointerCapture(current.pointerId)) {
                current.node.releasePointerCapture(current.pointerId);
            }
            document.body.style.cursor = current.cursor;
            widthRef.current = clampWidth(widthRef.current);
            paintWidth(widthRef.current, current);
            setWidth(widthRef.current);
            // Paint the final width without a transition before restoring collapse animations.
            cancelAnimationFrame(releaseFrame.current);
            releaseFrame.current = 0;
            if (commit) {
                releaseFrame.current = requestAnimationFrame(() => {
                    releaseFrame.current = 0;
                    setIsResizing(false);
                });
            } else {
                setIsResizing(false);
            }
            window.dispatchEvent(new CustomEvent('zync:layout-transition-end'));
            // A caller's persistence failure must not interrupt interaction cleanup.
            if (commit) {
                commitRef.current(widthRef.current);
            }
        },
        [clampWidth, paintWidth],
    );
    useEffect(() => {
        if (drag.current) {
            return;
        }
        widthRef.current = clampWidth(savedWidth);
        setWidth(widthRef.current);
    }, [savedWidth, clampWidth]);
    useEffect(() => {
        finish(false);
    }, [side, minWidth, maxWidth, finish]);
    useEffect(() => {
        if (!enabled) {
            finish(true);
        }
    }, [enabled, finish]);
    useEffect(() => {
        /** Keep the last pointer position when the window loses focus. */
        const onBlur = () => finish(true);
        window.addEventListener('blur', onBlur);
        return () => {
            window.removeEventListener('blur', onBlur);
            finish(false);
            cancelAnimationFrame(releaseFrame.current);
        };
    }, [finish]);

    /** Release, cancellation and capture loss all save only the owning pointer's draft. */
    function finishPointer(event: PointerEvent<HTMLDivElement>) {
        if (drag.current?.pointerId === event.pointerId) {
            finish(true);
        }
    }

    const handlers = {
        /** Capture the initial width and pointer offset, including during a transition. */
        onPointerDown(event: PointerEvent<HTMLDivElement>) {
            if (!enabled || drag.current || event.button !== 0 || !event.isPrimary) {
                return;
            }
            event.preventDefault();
            const node = event.currentTarget;
            node.setPointerCapture(event.pointerId);
            const bounds = node.parentElement?.getBoundingClientRect();
            widthRef.current = Math.max(
                minWidth,
                Math.min(bounds?.width ?? widthRef.current, maxWidth),
            );
            drag.current = {
                node,
                pointerId: event.pointerId,
                startX: event.clientX,
                startWidth: widthRef.current,
                side,
                cursor: document.body.style.cursor,
            };
            cancelAnimationFrame(releaseFrame.current);
            document.body.style.cursor = 'col-resize';
            setIsResizing(true);
            window.dispatchEvent(new CustomEvent('zync:layout-transition-start'));
        },
        /** Coalesce moves and skip frames while the pointer stays beyond a width limit. */
        onPointerMove(event: PointerEvent<HTMLDivElement>) {
            const current = drag.current;
            if (!current || current.pointerId !== event.pointerId) {
                return;
            }
            const delta = (event.clientX - current.startX) * (current.side === 'right' ? -1 : 1);
            widthRef.current = Math.max(minWidth, Math.min(current.startWidth + delta, maxWidth));
            if (frame.current || current.paintedWidth === widthRef.current) {
                return;
            }
            frame.current = requestAnimationFrame(() => {
                frame.current = 0;
                if (drag.current === current && current.paintedWidth !== widthRef.current) {
                    paintWidth(widthRef.current, current);
                }
            });
        },
        onPointerUp: finishPointer,
        onPointerCancel: finishPointer,
        onLostPointerCapture: finishPointer,
        /** Mirror arrow increments on the opposite edge and support Home and End. */
        onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
            const direction = side === 'right' ? -1 : 1;
            if (!enabled || drag.current) {
                return;
            }
            const next =
                event.key === 'ArrowLeft'
                    ? widthRef.current - 16 * direction
                    : event.key === 'ArrowRight'
                      ? widthRef.current + 16 * direction
                      : event.key === 'Home'
                        ? minWidth
                        : event.key === 'End'
                          ? maxWidth
                          : null;
            if (next === null) {
                return;
            }
            event.preventDefault();
            widthRef.current = clampWidth(next);
            setWidth(widthRef.current);
            commitRef.current(widthRef.current);
        },
    };
    return { width, isResizing, sidebarRef, contentRef, handlers };
}
