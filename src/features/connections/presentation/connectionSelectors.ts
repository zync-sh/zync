import type { Connection } from '../domain/types';

/**
 * Reuse a host lookup or jump-chain result until the immutable connection list changes.
 * Create one selector per consumer and replace it when the requested host changes.
 */
export function createConnectionListSelector<T>(select: (connections: Connection[]) => T) {
    let previous: Connection[] | undefined;
    let result: T;
    return (state: { connections: Connection[] }) => {
        if (state.connections !== previous) {
            result = select(state.connections);
            previous = state.connections;
        }
        return result;
    };
}

/** Look up the bound host once per inventory, including removal and reconnect updates. */
export function createHostSelector(id?: string | null) {
    return createConnectionListSelector((connections) =>
        id ? connections.find((connection) => connection.id === id) : undefined,
    );
}
