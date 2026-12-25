import { Provider as TooltipProvider } from '@radix-ui/react-tooltip';
import { Profiler } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { CombinedTabBar } from '../../src/components/layout/CombinedTabBar';
import { TerminalComponent } from '../../src/components/terminal/Terminal';
import { TerminalManager } from '../../src/components/terminal/TerminalManager';
import { type Connection, type TerminalTab, useAppStore } from '../../src/store/useAppStore';

const hosts = Array.from(
    { length: 10 },
    (_, index): Connection => ({
        id: 'host-' + index,
        name: 'Fixture ' + index,
        host: 'fixture.invalid',
        username: 'tester',
        port: 22,
        status: 'disconnected',
    }),
);
const retained = hosts.slice(2);
let filters = 0;
let commits = 0;
const noop = () => {};

/** Observe list filtering without changing the store or replacing React subscriptions. */
function inventory(id: string) {
    const tabs: TerminalTab[] = [{ id, title: 'Shell ' + id }];
    if (!retained.some((host) => host.id === id)) {
        return tabs;
    }
    return new Proxy(tabs, {
        get(target, key, receiver) {
            if (key === 'filter') {
                filters++;
            }
            return Reflect.get(target, key, receiver);
        },
    });
}

Object.assign(window, {
    ipcRenderer: { invoke: async () => null, on: () => noop, off: noop, send: noop },
});
useAppStore.setState({
    connections: hosts,
    activeConnectionId: hosts[0].id,
    activeTabId: 'tab-0',
    terminals: Object.fromEntries(hosts.map(({ id }) => [id, inventory(id)])),
    activeTerminalIds: Object.fromEntries(hosts.map(({ id }) => [id, id])),
});

const root = createRoot(document.getElementById('root')!);
flushSync(() =>
    root.render(
        <TooltipProvider>
            <Profiler
                id="retained"
                onRender={() => {
                    commits++;
                }}
            >
                {retained.map(({ id }) => (
                    <section key={id}>
                        <TerminalManager
                            connectionId={id}
                            isWorkspaceActive={false}
                            hideTabs
                        />
                        <TerminalComponent
                            connectionId={id}
                            termId={id}
                            isWorkspaceActive={false}
                            isVisible={false}
                        />
                        <CombinedTabBar
                            connectionId={id}
                            tabId={id}
                            activeView="terminal"
                            activeTerminalId={id}
                            featureTabs={[]}
                            activeFeatureTabId={null}
                            pinnedFeatures={[]}
                            onTabSelect={noop}
                            onPluginTabSelect={noop}
                            onPluginTabClose={noop}
                            onFeatureTabSelect={noop}
                            onFeatureTabClose={noop}
                            onTerminalClose={noop}
                            onNewTerminal={noop}
                            onTogglePin={noop}
                        />
                    </section>
                ))}
            </Profiler>
            <aside>
                <TerminalManager isWorkspaceActive={false} />
            </aside>
        </TooltipProvider>,
    ),
);

/** Flush each notification separately so batching cannot disguise unrelated renders. */
function measure() {
    function sample(update: (index: number) => void) {
        commits = 0;
        filters = 0;
        for (let index = 1; index <= 20; index++) {
            flushSync(() => update(index));
        }
        return { commits, filters };
    }
    const switches = sample((index) =>
        useAppStore.setState({
            activeConnectionId: hosts[index % 2].id,
            activeTabId: 'tab-' + (index % 2),
        }),
    );
    const unrelated = sample((index) =>
        useAppStore.setState({
            lastAction: { message: String(index), type: 'info' },
        }),
    );
    const settings = sample((index) =>
        useAppStore.setState((state) => ({
            settings: { ...state.settings, sidebarWidth: 260 + index },
        })),
    );
    const otherHost = sample((index) =>
        useAppStore.setState({
            connections: [{ ...hosts[0], name: 'Rename ' + index }, ...hosts.slice(1)],
        }),
    );
    const noise = { switches, unrelated, settings, otherHost };
    commits = 0;
    flushSync(() =>
        useAppStore.setState({
            activeConnectionId: hosts[1].id,
            connections: hosts.map((host) =>
                host === retained[0] ? { ...host, name: 'Changed host' } : host,
            ),
        }),
    );
    const hostCommits = commits;
    commits = 0;
    flushSync(() =>
        useAppStore.setState((state) => ({
            settings: {
                ...state.settings,
                terminal: {
                    ...state.settings.terminal,
                    fontSize: state.settings.terminal.fontSize + 1,
                },
            },
        })),
    );
    const terminalCommits = commits;
    flushSync(() =>
        useAppStore.setState((state) => ({
            terminals: {
                ...state.terminals,
                [retained[0].id]: [
                    { id: retained[0].id, title: 'Updated shell' },
                    { id: 'other', title: 'Split only', tabVisible: false },
                ],
            },
        })),
    );
    return { noise, hostCommits, terminalCommits };
}

declare global {
    interface Window {
        measureWorkspaceUpdates: typeof measure;
    }
}
window.measureWorkspaceUpdates = measure;
