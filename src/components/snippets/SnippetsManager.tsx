import { Code, Copy, Edit2, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
    GLOBAL_SNIPPETS_CONNECTION_ID,
    LOCAL_TERMINAL_CONNECTION_ID,
} from '../../features/connections/application/tabService';
import type { Snippet } from '../../store/useAppStore';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/Button';
import { ConfirmModal } from '../ui/ConfirmModal';
import { TextareaControl } from '../ui/FieldControl.js';
import { IconButton } from '../ui/IconButton';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { PanelHeader } from '../ui/PanelHeader';
import { Toolbar } from '../ui/Toolbar';

// Snippet interface is now imported from store
// export interface Snippet ... removed

export function SnippetsManager({ connectionId }: { connectionId?: string }) {
    const showToast = useAppStore((state) => state.showToast);
    const storeActiveConnectionId = useAppStore((state) => state.activeConnectionId);
    const lastRealConnectionId = useAppStore((state) => state.lastRealConnectionId);
    // Always call hook unconditionally. Use the prop if provided, otherwise fall back to the store.
    const activeConnectionId = connectionId ?? storeActiveConnectionId;

    // Zustand State
    const snippets = useAppStore((state) => state.snippets);
    const addSnippet = useAppStore((state) => state.addSnippet);
    const deleteSnippet = useAppStore((state) => state.deleteSnippet);
    const loadSnippets = useAppStore((state) => state.loadSnippets);

    // Modal
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [deletingSnippet, setDeletingSnippet] = useState<Snippet | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [editingSnippet, setEditingSnippet] = useState<Partial<Snippet>>({
        name: '',
        command: '',
        category: '',
        connectionId: undefined, // Default to global
    });

    // Initial Load
    useEffect(() => {
        loadSnippets();
    }, []); // Only run on mount

    const handleSave = async () => {
        if (!editingSnippet.name || !editingSnippet.command) {
            showToast('error', 'Name and Command are required');
            return;
        }

        const snippet: Snippet = {
            id: editingSnippet.id || crypto.randomUUID(),
            name: editingSnippet.name,
            command: editingSnippet.command,
            category: editingSnippet.category || 'General',
            connectionId: editingSnippet.connectionId,
        };

        await addSnippet(snippet);
        showToast('success', 'Snippet saved');
        setIsModalOpen(false);
        setEditingSnippet({ name: '', command: '', category: '', connectionId: undefined });
    };

    const handleDeleteClick = (snippet: Snippet, e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        setDeletingSnippet(snippet);
    };

    const handleConfirmDelete = async () => {
        if (!deletingSnippet) {
            return;
        }

        setIsDeleting(true);
        try {
            await deleteSnippet(deletingSnippet.id);
            showToast('success', 'Snippet deleted');
            setDeletingSnippet(null);
        } finally {
            setIsDeleting(false);
        }
    };

    const handleEdit = (snippet: Snippet, e: React.MouseEvent) => {
        e.stopPropagation();
        setEditingSnippet(snippet);
        setIsModalOpen(true);
    };

    const handleCopy = (command: string, e: React.MouseEvent) => {
        e.stopPropagation();
        navigator.clipboard.writeText(command);
        showToast('success', 'Copied to clipboard');
    };

    const handleRun = (command: string) => {
        const targetConnectionId =
            connectionId === GLOBAL_SNIPPETS_CONNECTION_ID
                ? lastRealConnectionId
                : activeConnectionId;
        if (!targetConnectionId) {
            showToast('error', 'No active connection to run command');
            return;
        }

        window.dispatchEvent(
            new CustomEvent('ssh-ui:run-command', {
                detail: { connectionId: targetConnectionId, command: command + '\r' },
            }),
        );
        showToast('success', 'Command sent to terminal');
    };

    // Filter snippets based on connection scope.
    // Global snippets tab (connectionId='global'): show only truly global snippets.
    // Connection tab: show global + host-scoped snippets for that connection.
    const filteredSnippets = snippets.filter((s) => {
        if (connectionId === GLOBAL_SNIPPETS_CONNECTION_ID) {
            return !s.connectionId;
        }
        return !s.connectionId || s.connectionId === activeConnectionId;
    });

    // Group snippets by category
    const groupedSnippets = filteredSnippets.reduce(
        (acc, snippet) => {
            const cat = snippet.category || 'General';
            if (!acc[cat]) {
                acc[cat] = [];
            }
            acc[cat].push(snippet);
            return acc;
        },
        {} as Record<string, Snippet[]>,
    );

    return (
        <div className="flex flex-col h-full bg-app-bg">
            <PanelHeader
                title="Snippets"
                icon={<Code size={20} />}
                titleClassName="text-lg font-semibold"
                className="p-4 bg-app-panel"
                actions={
                    <Button
                        type="button"
                        onClick={() => {
                            // On the global snippets tab, default to global scope (undefined).
                            // On a real SSH connection tab, default to that connection.
                            const defaultScope =
                                activeConnectionId &&
                                activeConnectionId !== LOCAL_TERMINAL_CONNECTION_ID &&
                                activeConnectionId !== GLOBAL_SNIPPETS_CONNECTION_ID
                                    ? activeConnectionId
                                    : undefined;
                            setEditingSnippet({
                                name: '',
                                command: '',
                                category: '',
                                connectionId: defaultScope,
                            });
                            setIsModalOpen(true);
                        }}
                    >
                        <Plus
                            aria-hidden="true"
                            size={16}
                            className="mr-2"
                        />{' '}
                        New
                    </Button>
                }
            />

            <div className="flex-1 overflow-auto p-4 space-y-6">
                {filteredSnippets.length === 0 && (
                    <div className="text-center text-app-muted mt-20">
                        <p>No snippets found.</p>
                        <p className="text-sm">Save your frequently used commands here.</p>
                    </div>
                )}

                {Object.entries(groupedSnippets).map(([category, items]) => (
                    <div key={category}>
                        <h3 className="text-xs font-bold text-app-muted uppercase tracking-wider mb-2 ml-1">
                            {category}
                        </h3>
                        <div className="grid gap-3">
                            {items.map((snippet) => (
                                <div
                                    key={snippet.id}
                                    className="bg-app-panel border border-app-border rounded-lg p-3 hover:border-app-accent transition-colors cursor-pointer group relative"
                                    onClick={() => handleRun(snippet.command)}
                                >
                                    <div className="flex flex-wrap justify-between items-start gap-2 mb-1">
                                        <div className="flex min-w-0 flex-1 basis-32 items-center gap-2">
                                            <h4 className="min-w-0 break-words font-medium text-app-text text-sm">
                                                {snippet.name}
                                            </h4>
                                            {snippet.connectionId && (
                                                <span className="text-[10px] bg-app-accent/20 text-app-accent px-1.5 py-0.5 rounded-full">
                                                    Host Only
                                                </span>
                                            )}
                                        </div>
                                        <Toolbar
                                            label={`Actions for ${snippet.name}`}
                                            className="shrink-0"
                                        >
                                            <IconButton
                                                label="Copy to Clipboard"
                                                icon={<Copy size={14} />}
                                                onClick={(e) => handleCopy(snippet.command, e)}
                                            />
                                            <IconButton
                                                label="Edit"
                                                icon={<Edit2 size={14} />}
                                                onClick={(e) => handleEdit(snippet, e)}
                                            />
                                            <IconButton
                                                label="Delete"
                                                variant="danger"
                                                icon={<Trash2 size={14} />}
                                                onClick={(e) => handleDeleteClick(snippet, e)}
                                            />
                                        </Toolbar>
                                    </div>
                                    <div className="bg-app-bg/50 p-1.5 rounded border border-app-border/50 font-mono text-[10px] text-app-muted/80 truncate">
                                        {snippet.command}
                                    </div>
                                    <div className="absolute right-3 bottom-3 opacity-0 group-hover:opacity-100 transition-opacity">
                                        {/* Play icon or similar status could go here */}
                                        <div className="text-[10px] text-app-accent font-medium bg-app-accent/10 px-2 py-0.5 rounded">
                                            Run
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>

            <ConfirmModal
                isOpen={!!deletingSnippet}
                onClose={() => {
                    if (isDeleting) {
                        return;
                    }
                    setDeletingSnippet(null);
                }}
                onConfirm={handleConfirmDelete}
                title="Delete Snippet"
                message={
                    <span className="text-app-text/90">
                        Are you sure you want to delete snippet{' '}
                        <span className="text-app-accent font-bold">
                            &quot;{deletingSnippet?.name}&quot;
                        </span>
                        ? This action cannot be undone.
                    </span>
                }
                confirmLabel="Delete"
                variant="danger"
                isLoading={isDeleting}
            />

            <Modal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title={editingSnippet.id ? 'Edit Snippet' : 'New Snippet'}
            >
                <div className="space-y-4">
                    <Input
                        label="Name"
                        value={editingSnippet.name}
                        onChange={(e) =>
                            setEditingSnippet({ ...editingSnippet, name: e.target.value })
                        }
                        placeholder="e.g. Check Disk Space"
                    />
                    <Input
                        label="Category"
                        value={editingSnippet.category || ''}
                        onChange={(e) =>
                            setEditingSnippet({ ...editingSnippet, category: e.target.value })
                        }
                        placeholder="e.g. System, Logs (Optional)"
                    />

                    {/* Scope Selection */}
                    <div className="p-3 bg-app-surface/30 rounded-lg border border-app-border">
                        <span className="text-xs font-medium text-app-text block mb-2">Scope</span>
                        <div className="flex gap-4">
                            <label className="flex items-center gap-2 text-sm text-app-muted cursor-pointer hover:text-app-text">
                                <input
                                    type="radio"
                                    name="scope"
                                    checked={!editingSnippet.connectionId}
                                    onChange={() =>
                                        setEditingSnippet({
                                            ...editingSnippet,
                                            connectionId: undefined,
                                        })
                                    }
                                    className="accent-app-accent"
                                />
                                Global (All Hosts)
                            </label>
                            {activeConnectionId && (
                                <label className="flex items-center gap-2 text-sm text-app-muted cursor-pointer hover:text-app-text">
                                    <input
                                        type="radio"
                                        name="scope"
                                        checked={editingSnippet.connectionId === activeConnectionId}
                                        onChange={() =>
                                            setEditingSnippet({
                                                ...editingSnippet,
                                                connectionId: activeConnectionId,
                                            })
                                        }
                                        className="accent-app-accent"
                                    />
                                    {activeConnectionId === 'local'
                                        ? 'Local Terminal Only'
                                        : 'This Host Only'}
                                </label>
                            )}
                        </div>
                    </div>
                    <div className="space-y-1">
                        <label className="text-xs font-medium text-app-muted uppercase tracking-wider">
                            Command
                        </label>
                        <TextareaControl
                            className="flex min-h-[80px] w-full rounded-md border border-app-border bg-app-surface/50 px-3 py-2 text-sm text-app-text shadow-sm transition-colors placeholder:text-app-muted/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-app-accent font-mono"
                            rows={4}
                            value={editingSnippet.command}
                            onChange={(e) =>
                                setEditingSnippet({
                                    ...editingSnippet,
                                    command: e.target.value,
                                })
                            }
                            placeholder="df -h"
                        />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button
                            variant="ghost"
                            onClick={() => setIsModalOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button onClick={handleSave}>Save</Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
