import { Provider as TooltipProvider } from '@radix-ui/react-tooltip';
import { createRoot } from 'react-dom/client';

import { CommandPalette } from '../../src/components/layout/CommandPalette';
import { Sidebar } from '../../src/components/layout/Sidebar';
import { type Connection, useAppStore } from '../../src/store/useAppStore';
import '../../src/index.css';

const params = new URLSearchParams(location.search);
const count = Number(params.get('count') ?? 1000);
const mixed = params.has('mixed');
const connections = Array.from(
    { length: count },
    (_, index): Connection => ({
        id: 'demo-' + index,
        name: 'Demo ' + String(index).padStart(4, '0'),
        host: 'server-' + index + '.invalid',
        username: 'demo',
        port: 22,
        status: 'disconnected',
        icon: 'Server',
    }),
);
if (mixed) {
    connections[0].status = 'connected';
    connections[1].folder = 'Dev/QA';
    connections[1].status = 'connecting';
}
Object.assign(window, {
    ipcRenderer: { invoke: async () => null, on: () => () => {}, off() {}, send() {} },
});
useAppStore.setState({
    connections,
    folders: mixed ? [{ name: 'Dev' }, { name: 'Dev/QA' }] : [],
    tabs: connections.slice(0, 8).map(({ id, name }) => ({
        id: 'tab-' + id,
        connectionId: id,
        title: name,
        type: 'connection',
        view: 'terminal',
    })),
    activeConnectionId: 'demo-0',
    settings: {
        ...useAppStore.getState().settings,
        expandedFolders: [],
        compactMode: !params.has('regular'),
    },
    openTab(id) {
        document.body.dataset.opened = id;
    },
    updateConnectionFolder(id, path) {
        document.body.dataset.moved = id + '@' + path;
    },
    async toggleExpandedFolder(path) {
        const settings = useAppStore.getState().settings;
        const expanded = new Set(settings.expandedFolders);
        if (expanded.has(path)) {
            expanded.delete(path);
        } else {
            expanded.add(path);
        }
        useAppStore.setState({ settings: { ...settings, expandedFolders: [...expanded] } });
    },
});
createRoot(document.getElementById('root')!).render(
    <TooltipProvider>
        <div className="flex h-screen bg-app-bg text-app-text">
            <Sidebar />
            <CommandPalette />
        </div>
    </TooltipProvider>,
);
