import { Provider as TooltipProvider } from '@radix-ui/react-tooltip';
import { mockIPC } from '@tauri-apps/api/mocks';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { useAgentRunStore } from '../../src/ai/store/agentRunStore';
import { AiSidebar } from '../../src/components/ai/AiSidebar';
import { ConversationThread } from '../../src/components/ai/ConversationThread';
import { AddTunnelModal } from '../../src/components/modals/AddTunnelModal';
import { ExportConnectionsModal } from '../../src/components/modals/ExportConnectionsModal';
import { SettingsModal } from '../../src/components/settings/SettingsModal';
import { TerminalSearchBar } from '../../src/components/terminal/TerminalSearchBar';
import { useHostTheme } from '../../src/features/appearance/presentation/useHostTheme';
import type { AppSettings } from '../../src/store/settingsSlice';
import { type Connection, useAppStore } from '../../src/store/useAppStore';
import '../../src/index.css';

type Appearance = Pick<AppSettings, 'theme' | 'accentColor' | 'customTheme' | 'globalFontSize'>;

const host: Connection = {
    id: 'responsive-host',
    name: 'Development workstation',
    host: 'fixture.invalid',
    port: 22,
    username: 'developer',
    status: 'disconnected',
};

/** Substitute native reads without accessing settings, credentials or a remote host. */
async function invoke(command: string) {
    if (command === 'app:getVersion') {
        return '2.41.6';
    }
    if (command === 'app:isAppImage' || command === 'plugins:developer_mode_get') {
        return false;
    }
    if (command === 'plugins:registry_load') {
        return { plugins: [], revocations: [] };
    }
    return [];
}

Object.assign(window, {
    ipcRenderer: { invoke, on: () => () => {}, off() {}, send() {} },
});
Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
        writeText: async (text: string) => {
            document.body.dataset.copiedCommand = text;
        },
    },
});
mockIPC(() => 0);
useAppStore.setState({
    connections: [host],
    isLoadingSettings: false,
    isReloadingSettings: false,
    isAiSidebarOpen: true,
    aiMode: 'ask',
    aiDisplayHistory: {
        [host.id]: [
            {
                id: 'responsive-ask',
                query: 'Explain this service configuration',
                result: {
                    command: 'echo synthetic-command',
                    explanation: '',
                    safety: 'dangerous',
                    answer: 'Synthetic Ask response',
                },
                error: null,
                timestamp: 0,
            },
        ],
    },
    settings: {
        ...useAppStore.getState().settings,
        ai: {
            ...useAppStore.getState().settings.ai,
            provider: 'ollama',
            model: 'synthetic-model-with-a-very-long-name',
        },
    },
    checkOllama: async () => true,
    getOllamaModels: async () => ['synthetic-model-with-a-very-long-name'],
});
useAgentRunStore.setState({
    conversations: {
        responsive: [
            { id: 'responsive-user', type: 'user', text: 'Synthetic Agent request' },
            { id: 'responsive-thinking', type: 'thinking', text: 'Synthetic Agent reasoning' },
            {
                id: 'responsive-plan',
                type: 'plan',
                planId: 'responsive-plan-id',
                summary: 'Synthetic plan summary',
                steps: [
                    {
                        id: 'responsive-step',
                        title: 'Synthetic plan step',
                        reason: 'Synthetic plan reason',
                        command: 'echo synthetic-plan',
                        risk: 'low',
                        requiresApproval: false,
                    },
                ],
                response: null,
            },
            {
                id: 'responsive-approved-plan',
                type: 'plan',
                planId: 'responsive-approved-plan-id',
                summary: 'Approved plan summary remains readable across the full text column.',
                steps: [],
                response: 'approved',
            },
            {
                id: 'responsive-checkpoint',
                type: 'checkpoint',
                checkpointId: 'responsive-checkpoint-id',
                question: 'Synthetic checkpoint question',
                response: null,
            },
            {
                id: 'responsive-tool',
                type: 'tool-call',
                toolCallId: 'responsive-tool-id',
                toolName: 'synthetic_tool_with_a_very_long_name',
                input: { command: 'echo synthetic-tool' },
                output: 'Synthetic tool output',
                diff: {
                    before: 'Synthetic old text',
                    after: 'Synthetic new text',
                    path: 'example.txt',
                },
                status: 'done',
            },
            { id: 'responsive-error', type: 'error', message: 'Synthetic setup error' },
            {
                id: 'responsive-done',
                type: 'done',
                success: true,
                summary: 'Synthetic Agent summary',
            },
        ],
    },
});
useAgentRunStore.setState(({ conversations }) => ({
    conversations: { ...conversations, [host.id]: conversations.responsive },
}));

/** Keep theme updates independent of terminal sessions in this isolated fixture. */
function refreshTerminals() {}

/** Exercise the real search callbacks and input ref inside a constrained terminal surface. */
function SearchFixture() {
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const [result, setResult] = useState('');
    const [open, setOpen] = useState(true);
    return (
        <main className="relative h-full w-full overflow-hidden bg-app-bg">
            <TerminalSearchBar
                isOpen={open}
                searchText={query}
                inputRef={inputRef}
                onSearchTextChange={setQuery}
                onNext={() => setResult('next')}
                onPrev={() => setResult('previous')}
                onClose={() => {
                    setOpen(false);
                    setResult('closed');
                }}
            />
            <output
                className="absolute bottom-0"
                data-testid="search-action"
            >
                {result}
            </output>
        </main>
    );
}

/** Mount production surfaces with synthetic state and record actions without performing them. */
function Fixture() {
    const screen = new URLSearchParams(location.search).get('screen');
    const [appearance, setAppearance] = useState<Appearance>({ theme: 'dark', globalFontSize: 14 });
    const [open, setOpen] = useState(true);
    useHostTheme({ ...appearance, globalFontFamily: '' }, false, refreshTerminals);
    useEffect(() => {
        /** Apply host appearance through the production hook, including custom/system themes. */
        const choose = (event: Event) => setAppearance((event as CustomEvent<Appearance>).detail);
        window.addEventListener('responsive:appearance', choose);
        document.body.dataset.responsiveReady = 'true';
        return () => window.removeEventListener('responsive:appearance', choose);
    }, []);
    return (
        <TooltipProvider>
            <div className="h-screen bg-app-bg text-app-text">
                {screen === 'settings' && (
                    <SettingsModal
                        isOpen
                        onClose={() => {}}
                    />
                )}
                {screen === 'export' && (
                    <ExportConnectionsModal
                        isOpen={open}
                        onClose={() => setOpen(false)}
                        title="Export connections"
                        scopeLabel="All hosts"
                        scopeKey="all"
                        defaultFileBaseName="connections"
                        connections={[host]}
                        onExport={async (...args) => {
                            document.body.dataset.exportReceipt = JSON.stringify(args);
                        }}
                    />
                )}
                {screen === 'tunnel' && (
                    <AddTunnelModal
                        isOpen
                        onClose={() => {}}
                        initialConnectionId={host.id}
                    />
                )}
                {screen === 'search' && <SearchFixture />}
                {screen === 'ai' && (
                    <div className="flex h-full min-w-0">
                        <section
                            className="flex min-w-0 flex-1 flex-col"
                            aria-label="Agent conversation"
                        >
                            <ConversationThread
                                scope="responsive"
                                activeRunId={null}
                            />
                        </section>
                        <AiSidebar connectionId={host.id} />
                    </div>
                )}
            </div>
        </TooltipProvider>
    );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
