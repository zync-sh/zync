import type {
    HostCatalogEntry,
    HostLocationTag,
} from '../../../features/connections/domain/hostCatalog';
import type { Connection } from '../../../features/connections/domain/types';
import type { TreeNode } from './types';

export type HostRow = { key: string; depth: number } & (
    | { kind: 'connected'; count: number; expanded: boolean }
    | { kind: 'folder'; node: TreeNode; expanded: boolean }
    | { kind: 'host' | 'badged'; connection: Connection; locations?: HostLocationTag[] }
    | { kind: 'remote'; entry: HostCatalogEntry }
);

interface HostGroups {
    root: TreeNode;
    connected: Connection[];
    remote: HostCatalogEntry[];
    expandedFolders: ReadonlySet<string>;
    connectedExpanded: boolean;
    getLocations: (connection: Connection) => HostLocationTag[] | undefined;
}

/** Flatten only expanded branches in display order. Host identity survives folder and status changes. */
export function hostRows({
    root,
    connected,
    remote,
    expandedFolders,
    connectedExpanded,
    getLocations,
}: HostGroups): HostRow[] {
    const rows: HostRow[] = [];

    /** Location badges can increase the second line's height at larger interface font sizes. */
    function appendHost(connection: Connection, depth: number) {
        const locations = getLocations(connection);
        rows.push({
            key: `host:${connection.id}`,
            depth,
            connection,
            locations,
            kind: locations?.some((location) => location !== 'local') ? 'badged' : 'host',
        });
    }

    /** Folders precede direct connections at every nesting level. */
    function appendBranch(parent: TreeNode, depth: number) {
        for (const name of Object.keys(parent.children).sort()) {
            const node = parent.children[name];
            const expanded = expandedFolders.has(node.path);
            rows.push({ kind: 'folder', key: `folder:${node.path}`, depth, node, expanded });
            if (expanded) {
                appendBranch(node, depth + 1);
            }
        }
        for (const connection of parent.connections) {
            appendHost(connection, depth);
        }
    }

    if (connected.length) {
        rows.push({
            kind: 'connected',
            key: 'connected',
            depth: 0,
            count: connected.length,
            expanded: connectedExpanded,
        });
        if (connectedExpanded) {
            for (const connection of connected) {
                appendHost(connection, 1);
            }
        }
    }
    appendBranch(root, 0);
    for (const entry of remote) {
        rows.push({ kind: 'remote', key: `remote:${entry.logicalId}`, depth: 0, entry });
    }
    return rows;
}

export type RowHeights = Partial<Record<HostRow['kind'], number>>;

/** Prefix sums include the trailing edge so any omitted range has an exact spacer height. */
export function rowOffsets(rows: HostRow[], measured: RowHeights) {
    const offsets = [0];
    for (const row of rows) {
        const estimate = row.kind === 'folder' || row.kind === 'connected' ? 34 : 52;
        offsets.push(offsets[offsets.length - 1] + (measured[row.kind] ?? estimate));
    }
    return offsets;
}
