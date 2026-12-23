import {
    type KeyboardEvent,
    useCallback,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import { type Connection, useAppStore } from '../../../store/useAppStore';
import { indexConnections, matchingConnections, nextOption } from './connectionSearch';

const empty: Connection[] = [];

/** Own connection selection independently of cmdk, which navigates only mounted items. */
export function useConnectionPicker(search: string | null, onOpen: (id: string) => void) {
    const listRef = useRef<HTMLDivElement>(null);
    const prefix = useId();
    const connections = useAppStore((state) => (search === null ? empty : state.connections));
    const searching = Boolean(search);
    const index = useMemo(
        () => (searching ? indexConnections(connections) : null),
        [connections, searching],
    );
    const matches = useMemo(
        () => (index && search ? matchingConnections(index, search) : connections),
        [connections, index, search],
    );
    const [selection, setSelection] = useState<{ id: string; reveal: boolean } | null>(null);
    const selected = selection ? matches.findIndex((conn) => conn.id === selection.id) : 0;
    const active = Math.max(0, selected);
    const activeId = matches.length ? prefix + active : undefined;

    useLayoutEffect(() => {
        setSelection(null);
        if (search !== null && listRef.current) {
            listRef.current.scrollTop = 0;
        }
    }, [search]);

    useLayoutEffect(() => {
        if (selection?.reveal && active === 0 && listRef.current) {
            listRef.current.scrollTop = 0;
        }
    }, [active, selection]);

    const hover = useCallback((id: string) => {
        setSelection((last) => (last?.id === id ? last : { id, reveal: false }));
    }, []);

    /** Let composition and unrelated shortcuts pass through to the input. */
    function handleKeyDown(event: KeyboardEvent) {
        if (!matches.length || event.nativeEvent.isComposing || event.keyCode === 229) {
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            onOpen(matches[active].id);
            return;
        }
        const next = nextOption(event, active, matches.length);
        if (next !== undefined) {
            event.preventDefault();
            setSelection({ id: matches[next].id, reveal: true });
        }
    }

    return { listRef, prefix, matches, active, activeId, selection, hover, handleKeyDown, onOpen };
}
