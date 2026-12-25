import { type DragEventHandler, memo, type ReactNode, useCallback, useMemo, useState } from 'react';

import type { HostCatalogEntry } from '../../../features/connections/domain/hostCatalog';
import type { Connection } from '../../../features/connections/domain/types';
import { ConnectedHostsGroup } from './ConnectedHostsGroup';
import { ConnectionItem } from './ConnectionItem';
import { type FolderActions, FolderItem } from './FolderItem';
import { HostListViewport } from './HostListViewport';
import { type HostRow, hostRows } from './hostRows';
import { RemoteHostItem } from './RemoteHostItem';
import type { ConnectionItemProps, TreeNode } from './types';

interface HostListProps {
    root: TreeNode;
    connected: Connection[];
    remote: HostCatalogEntry[];
    expandedFolders: ReadonlySet<string>;
    compactMode: boolean;
    connectionActions: ConnectionItemProps;
    folderActions: FolderActions;
    materializingIds: ReadonlySet<string>;
    onKeepOnDevice: (entry: HostCatalogEntry) => void;
    onKeepAndConnect: (entry: HostCatalogEntry) => void;
    onDragOver: DragEventHandler<HTMLDivElement>;
    onDrop: DragEventHandler<HTMLDivElement>;
    empty: ReactNode;
}

/** Project connected, local and remote hosts into one scroll surface under the fixed toolbar. */
export const HostList = memo(function HostList({
    root,
    connected,
    remote,
    expandedFolders,
    compactMode,
    connectionActions,
    folderActions,
    materializingIds,
    onKeepOnDevice,
    onKeepAndConnect,
    onDragOver,
    onDrop,
    empty,
}: HostListProps) {
    const [connectedExpanded, setConnectedExpanded] = useState(true);
    const toggleConnected = useCallback(() => setConnectedExpanded((expanded) => !expanded), []);
    const { getLocations, onEdit, onOpenContextMenu } = connectionActions;
    const rows = useMemo(
        () =>
            hostRows({
                root,
                connected,
                remote,
                expandedFolders,
                connectedExpanded,
                getLocations,
            }),
        [root, connected, remote, expandedFolders, connectedExpanded, getLocations],
    );

    /** Delegate each mounted row to its existing keyboard, context menu and drop handlers. */
    function renderRow(row: HostRow) {
        switch (row.kind) {
            case 'connected':
                return (
                    <ConnectedHostsGroup
                        count={row.count}
                        expanded={row.expanded}
                        onToggle={toggleConnected}
                        compactMode={compactMode}
                    />
                );
            case 'folder':
                return (
                    <FolderItem
                        node={row.node}
                        isExpanded={row.expanded}
                        compactMode={compactMode}
                        {...folderActions}
                    />
                );
            case 'remote':
                return (
                    <RemoteHostItem
                        entry={row.entry}
                        compactMode={compactMode}
                        isMaterializing={materializingIds.has(row.entry.logicalId)}
                        onKeepOnDevice={onKeepOnDevice}
                        onKeepAndConnect={onKeepAndConnect}
                    />
                );
            case 'host':
            case 'badged':
                return (
                    <ConnectionItem
                        conn={row.connection}
                        isCollapsed={false}
                        locations={row.locations}
                        onEdit={onEdit}
                        onOpenContextMenu={onOpenContextMenu}
                    />
                );
        }
    }

    return (
        <HostListViewport
            rows={rows}
            renderRow={renderRow}
            empty={empty}
            onDragOver={onDragOver}
            onDrop={onDrop}
        />
    );
});
