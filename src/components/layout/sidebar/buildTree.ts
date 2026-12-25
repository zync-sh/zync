import type { Connection, Folder } from '../../../store/useAppStore';
import type { TreeNode } from './types';

const hostNames = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Partition the filtered catalog once, retaining local name and tag search semantics. */
export function buildTree(conns: Connection[], allFolders: Folder[], searchTerm: string) {
    const connected: Connection[] = [];
    const root: TreeNode = {
        name: 'root',
        path: '',
        children: Object.create(null),
        connections: [],
    };
    const folderMap = new Map(allFolders.map((f) => [f.name, f]));
    const normalizedSearch = searchTerm.toLowerCase();

    /** Create missing ancestors once and preserve explicit folder metadata. */
    const getNode = (path: string) => {
        const parts = path.split('/').filter(Boolean);
        let current = root;
        let currentPath = '';
        parts.forEach((part) => {
            currentPath = currentPath ? `${currentPath}/${part}` : part;
            if (!current.children[part]) {
                const folderMeta = folderMap.get(currentPath);
                current.children[part] = {
                    name: part,
                    path: currentPath,
                    children: Object.create(null),
                    connections: [],
                    folderTags: folderMeta?.tags,
                };
            }
            current = current.children[part];
        });
        return current;
    };

    // 1. Ensure matching folders exist
    if (!searchTerm) {
        allFolders.forEach((f) => getNode(f.name));
    } else {
        allFolders
            .filter(
                (f) =>
                    f.name.toLowerCase().includes(normalizedSearch) ||
                    (f.tags && f.tags.some((t) => t.toLowerCase().includes(normalizedSearch))),
            )
            .forEach((f) => getNode(f.name));
    }

    // 2. Populate Connections
    conns.forEach((conn: Connection) => {
        const matchesSearch =
            !searchTerm ||
            (conn.name ?? conn.host ?? '').toLowerCase().includes(normalizedSearch) ||
            (conn.tags && conn.tags.some((t) => t.toLowerCase().includes(normalizedSearch)));

        if (matchesSearch) {
            // Keep connecting hosts in place until the connection succeeds to avoid retargeting double-clicks.
            if (conn.status === 'connected') {
                connected.push(conn);
            } else if (conn.folder) {
                getNode(conn.folder).connections.push(conn);
            } else {
                root.connections.push(conn);
            }
        }
    });

    connected.sort((a, b) => hostNames.compare(a.name || a.host || '', b.name || b.host || ''));
    return { root, connected };
}
