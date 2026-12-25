import { getConnectionSearchText } from '../../../features/connections/domain/connectionDisplay';
import type { Connection } from '../../../features/connections/domain/types';

/** Normalize searchable fields once per inventory while preserving the original display order. */
export function indexConnections(connections: Connection[]) {
    return connections.map((connection) => ({
        connection,
        text: getConnectionSearchText(connection).toLowerCase(),
    }));
}

/** Match the complete inventory, including endpoints hidden by the display privacy setting. */
export function matchingConnections(index: ReturnType<typeof indexConnections>, search: string) {
    const query = search.toLowerCase();
    return index.filter(({ text }) => text.includes(query)).map(({ connection }) => connection);
}

/** Mirror cmdk's looping arrows, Mac boundary shortcuts and Ctrl navigation across all matches. */
export function nextOption(
    { key, ctrlKey, metaKey }: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>,
    current: number,
    count: number,
) {
    if (count === 0) {
        return;
    }
    const down = key === 'ArrowDown' || (ctrlKey && (key === 'j' || key === 'n'));
    const up = key === 'ArrowUp' || (ctrlKey && (key === 'k' || key === 'p'));
    if (key === 'Home' || (metaKey && up)) {
        return 0;
    }
    if (key === 'End' || (metaKey && down)) {
        return count - 1;
    }
    if (up || down) {
        return (current + (down ? 1 : -1) + count) % count;
    }
}
