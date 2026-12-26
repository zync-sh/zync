import { ChevronRight, Folder as FolderIcon, FolderOpen, Pencil, Trash2 } from 'lucide-react';
import { memo, useState } from 'react';

import { cn } from '../../../lib/utils';
import { useAppStore } from '../../../store/useAppStore';
import { Button } from '../../ui/Button';
import type { TreeNode } from './types';

export interface FolderActions {
    toggleFolder: (path: string) => void;
    updateConnectionFolder: (id: string, path: string) => void;
    onDeleteFolder: (path: string) => void;
    onRenameFolder: (path: string) => void;
    onMoveFolder: (oldName: string, newName: string) => void;
    onOpenContextMenu: (folderPath: string, x: number, y: number) => void;
}

interface FolderItemProps extends FolderActions {
    node: TreeNode;
    compactMode: boolean;
    isExpanded: boolean;
}

/** Render one folder header. The host viewport owns its expanded descendants. */
export const FolderItem = memo(function FolderItem({
    node,
    isExpanded,
    compactMode,
    toggleFolder,
    updateConnectionFolder,
    onDeleteFolder,
    onRenameFolder,
    onMoveFolder,
    onOpenContextMenu,
}: FolderItemProps) {
    const [isDragOver, setIsDragOver] = useState(false);
    /** Normalize drag endpoints before checking for cycles. */
    const normalizePath = (path: string) => path.replace(/\/+$/, '');

    /** Accept host moves and reject folder moves into the source subtree. */
    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);

        const connId = e.dataTransfer.getData('connection-id');
        const srcFolderPath = e.dataTransfer.getData('folder-path');

        const types = Array.from(e.dataTransfer.types);
        if (
            !connId &&
            !srcFolderPath &&
            (types.includes('Files') || types.includes('text/uri-list'))
        ) {
            useAppStore
                .getState()
                .showToast(
                    'info',
                    'External file drop into sidebar is currently disabled. We are working to bring this feature soon!',
                );
            return;
        }

        if (connId) {
            updateConnectionFolder(connId, node.path);
        } else if (srcFolderPath) {
            const normalizedSource = normalizePath(srcFolderPath);
            const normalizedTargetFolder = normalizePath(node.path);

            if (normalizedSource === normalizedTargetFolder) {
                return;
            }
            if (normalizedTargetFolder.startsWith(`${normalizedSource}/`)) {
                return;
            }

            const sourceBaseName = normalizedSource.split('/').pop();
            if (!sourceBaseName) {
                return;
            }

            const newName = normalizePath(`${normalizedTargetFolder}/${sourceBaseName}`);
            if (newName === normalizedSource) {
                return;
            }

            onMoveFolder(normalizedSource, newName);
        }
    };

    return (
        <div
            className={cn(
                'flex items-center group cursor-pointer transition-colors rounded-lg relative select-none',
                compactMode ? 'px-2 py-1 text-xs gap-2' : 'px-4 py-1.5 text-sm gap-2',
                'text-app-muted hover:text-app-text hover:bg-app-surface/30',
                isDragOver && 'bg-app-accent/10',
            )}
            onClick={() => toggleFolder(node.path)}
            role="button"
            tabIndex={0}
            aria-expanded={isExpanded}
            aria-label={`Folder ${node.name}`}
            onKeyDown={(e) => {
                if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    onOpenContextMenu(node.path, rect.left + 10, rect.top + 10);
                    return;
                }
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleFolder(node.path);
                }
            }}
            draggable
            onDragStart={(e) => {
                e.dataTransfer.setData('folder-path', node.path);
                e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onOpenContextMenu(node.path, event.clientX, event.clientY);
            }}
        >
            <div className={cn('transition-transform duration-200', isExpanded ? 'rotate-90' : '')}>
                <ChevronRight size={compactMode ? 12 : 14} />
            </div>
            {isExpanded ? (
                <FolderOpen
                    size={compactMode ? 14 : 16}
                    className="text-app-accent/80"
                />
            ) : (
                <FolderIcon size={compactMode ? 14 : 16} />
            )}
            <span
                data-zync-color-label
                className="font-semibold truncate flex-1 flex items-center gap-2"
            >
                {node.name}
            </span>
            <span className="ml-auto text-[10px] opacity-0 group-hover:opacity-60 mr-2">
                {node.connections.length}
            </span>

            <div className="flex opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Rename folder"
                    className="h-5 w-5 hover:text-app-text"
                    onClick={(e) => {
                        e.stopPropagation();
                        onRenameFolder(node.path);
                    }}
                >
                    <Pencil className="h-3 w-3" />
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete folder"
                    className="h-5 w-5 hover:text-control-danger"
                    onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFolder(node.path);
                    }}
                >
                    <Trash2 className="h-3 w-3" />
                </Button>
            </div>
        </div>
    );
});
