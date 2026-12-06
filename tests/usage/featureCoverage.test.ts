import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type TestContext, test } from 'node:test';
import { runInNewContext } from 'node:vm';

import ts from 'typescript';

import type { Connection } from '../../src/features/connections/domain/types.js';
import type { SerialProfile } from '../../src/features/serial/domain/profile.js';
import { DEFAULT_SERIAL_SETTINGS } from '../../src/features/serial/domain/serialSettings.js';
import { isUsageFeatureId, type UsageFeatureId } from '../../src/features/usage/catalog.js';
import { isUsageEnabled, setUsageEnabled } from '../../src/features/usage/enabled.js';
import { loadQueue, utcDay } from '../../src/features/usage/queue.js';
import { track, usageFeatureForTabView } from '../../src/features/usage/track.js';
import type { VncProfile } from '../../src/features/vnc/domain/profile.js';
import { selectExistingWorkspaceContent } from '../../src/features/workspace/application/selectExistingContent.js';
import { visibleContentFallback } from '../../src/features/workspace/domain/visibleContent.js';
import {
    detachTermFromGroups,
    featureToPromoteOnLastShellExit,
    findLayoutOwner,
    isSplitLayout,
    layoutHasFeature,
    type SplitFeatureId,
    singleFeaturePane,
    singlePane,
    splitPane,
} from '../../src/lib/paneLayout/index.js';
import { buildSessionData } from '../../src/store/sessionPersistence.js';
import type { AppStore } from '../../src/store/useAppStore.js';
import { presentationStore } from '../workspace/presentationFixture.js';

const serial: SerialProfile = {
    id: 'serial-fixture',
    name: 'Private device name',
    portId: '/dev/private-device',
    settings: { ...DEFAULT_SERIAL_SETTINGS, baudRate: 115200 },
    lineEnding: 'cr',
};
const vnc: VncProfile = {
    id: 'vnc-fixture',
    name: 'Private desktop name',
    host: 'private-host.invalid',
    port: 5900,
    resolution: { mode: 'server' },
    scale: 'fit',
};
const host: Connection = {
    id: 'host-fixture',
    name: 'Private host',
    host: 'private-ssh.invalid',
    port: 22,
    username: 'private-user',
    status: 'connected',
};

/** Exercise production tracking and store actions with only local persistence isolated. */
function fixture(t: TestContext) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const previousEnabled = isUsageEnabled();
    const values = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: (key: string) => values.get(key) ?? null,
            setItem: (key: string, value: string) => values.set(key, value),
        },
    });
    setUsageEnabled(true);
    t.after(() => {
        setUsageEnabled(previousEnabled);
        if (descriptor) {
            Object.defineProperty(globalThis, 'localStorage', descriptor);
        } else {
            Reflect.deleteProperty(globalThis, 'localStorage');
        }
    });
    const store = presentationStore([], track);
    store.set({
        connections: [host],
        settings: { serialProfiles: [serial], vncProfiles: [vnc] } as AppStore['settings'],
        setGlobalSidebarSection: () => {},
    });
    return { ...store, values };
}

/** Include UTC rollover so assertions do not depend on the test's wall-clock day. */
function count(feature: UsageFeatureId): number {
    const queue = loadQueue();
    return [queue.current, ...queue.pending].reduce(
        (total, day) => total + (day.features[feature] ?? 0),
        0,
    );
}

/** Execute the production selection callback and recovery effect without mounting native app composition. */
function recoverHiddenSelection(store: ReturnType<typeof fixture>, tabId: string): void {
    const source = ts.createSourceFile(
        'MainLayout.tsx',
        readFileSync('src/components/layout/MainLayout.tsx', 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
    );
    let selection: string | undefined;
    let recovery: string | undefined;
    const visit = (node: ts.Node): void => {
        if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'selectContent') {
            assert.ok(node.initializer && ts.isCallExpression(node.initializer));
            selection = node.initializer.arguments[0].getText(source);
        }
        if (ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect') {
            const callback = node.arguments[0]?.getText(source);
            if (callback?.includes('hiddenIds.has(selected)')) {
                recovery = callback;
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    assert.ok(selection && recovery, 'production workspace selection and recovery must exist');
    const script = ts.transpileModule(`const selectContent = ${selection}; (${recovery})();`, {
        compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    runInNewContext(script, {
        tab: store.get().tabs.find((tab) => tab.id === tabId),
        isActive: true,
        hiddenIds: new Set(['term:hidden-shell']),
        selectedContentId: () => 'term:hidden-shell',
        useAppStore: { getState: store.get },
        setActiveFeatureTabId: () => {},
        setTabView: store.get().setTabView,
        selectExistingWorkspaceContent,
        visibleContentFallback,
    });
}

/** Run the real shell-exit promotion with pure allocation and real usage tracking, isolating PTY teardown. */
function exitShell(store: ReturnType<typeof fixture>, features: SplitFeatureId[]): void {
    let layout = singlePane('exited-shell', 'shell-pane');
    for (const featureId of features) {
        const split = splitPane(layout, layout.activePaneId, 'horizontal', {
            kind: 'feature',
            featureId,
            instanceId: `${featureId}-instance`,
        });
        assert.ok(split.ok);
        layout = split.layout;
    }
    store.set({
        paneLayouts: { [host.id]: { 'exited-shell': layout } },
        closeTerminal: (scope, termId) => {
            const result = detachTermFromGroups(store.get().paneLayouts[scope], termId);
            store.set({ paneLayouts: { [scope]: result.next ?? {} } });
        },
        activatePaneGroup: (scope, owner) => {
            store.set({ activePaneGroupOwner: { [scope]: owner } });
        },
    });
    const source = ts.createSourceFile(
        'terminalSlice.ts',
        readFileSync('src/store/terminalSlice.ts', 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS,
    );
    let callback: string | undefined;
    const visit = (node: ts.Node): void => {
        if (ts.isPropertyAssignment(node) && node.name.getText(source) === 'closePaneOnShellExit') {
            callback = node.initializer.getText(source);
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    assert.ok(callback, 'production shell-exit action must exist');
    const context = {
        get: store.get,
        findLayoutOwner,
        featureToPromoteOnLastShellExit,
        layoutHasFeature,
        isSplitLayout,
        exit: undefined as AppStore['closePaneOnShellExit'] | undefined,
    };
    runInNewContext(
        ts.transpileModule(`exit = ${callback};`, {
            compilerOptions: { target: ts.ScriptTarget.ES2022 },
        }).outputText,
        context,
    );
    assert.ok(context.exit);
    context.exit(host.id, 'exited-shell');
}

test('Serial and VNC count valid explicit opens and reopens without counting focus', (t) => {
    const store = fixture(t);
    for (const [profile, open, feature] of [
        [serial, store.get().openSerialTab, 'serial'],
        [vnc, store.get().openVncTab, 'vnc'],
    ] as const) {
        open('missing', { connect: true });
        assert.equal(count(feature), 0);
        open(profile.id);
        const tab = store.get().tabs.find((item) => item.type === feature)!;
        assert.equal(count(feature), 1);
        open(profile.id, { connect: true });
        assert.equal(count(feature), 2);
        assert.equal(store.get().tabs.filter((item) => item.type === feature).length, 1);
        assert.equal(store.get().tabs.find((item) => item.id === tab.id)?.id, tab.id);
        store.get().activateTab(tab.id);
        assert.equal(count(feature), 2);
    }
    assert.equal(count('serial'), 2);
    assert.equal(count('vnc'), 2);
    assert.equal(count('security_audit'), 0);
});

test('audit library and host audit navigation share one feature counter', (t) => {
    const store = fixture(t);
    store.get().openSecurityAuditsTab();
    const libraryId = store.get().activeTabId;
    store.get().openSecurityAuditsTab();
    assert.equal(store.get().activeTabId, libraryId);
    assert.equal(count('security_audit'), 2);
    store.get().openTab(host.id, 'security');
    const hostTab = store.get().tabs.find((tab) => tab.connectionId === host.id)!;
    assert.equal(count('security_audit'), 3);
    store.get().openTab(host.id, 'security');
    assert.equal(count('security_audit'), 4);
    store.get().setTabView(hostTab.id, 'security');
    assert.equal(count('security_audit'), 5);
    store.get().setTabView('missing', 'security');
    store.get().openTab('missing', 'security');
    assert.equal(count('security_audit'), 5);
    store.get().activateTab(libraryId!);
    assert.equal(count('security_audit'), 5);
});

test('restoring transport and audit tabs does not record feature access', (t) => {
    const store = fixture(t);
    store.get().openSerialTab(serial.id);
    store.get().openVncTab(vnc.id);
    store.get().openSecurityAuditsTab();
    store.get().openTab(host.id, 'security');
    const snapshot = buildSessionData(store.get());
    const savedQueue = store.values.get('zync.usage.queue');
    store.set({ tabs: [] });
    store
        .get()
        .restoreTabState(
            snapshot.tabs,
            snapshot.activeTabId ?? null,
            snapshot.activeConnectionId ?? null,
            false,
        );
    assert.equal(store.get().tabs.length, snapshot.tabs.length);
    assert.equal(store.values.get('zync.usage.queue'), savedQueue);
});

test('automatic selection recovery can show an audit panel without recording an open', (t) => {
    const store = fixture(t);
    store.get().openTab(host.id, 'terminal');
    const tabId = store.get().activeTabId!;
    store.set({
        paneLayouts: { [host.id]: { audit: singleFeaturePane('security', 'audit-pane', 'audit') } },
        activeTerminalIds: {},
        activePaneGroupOwner: {},
        focusPane: () => {},
    });
    recoverHiddenSelection(store, tabId);
    assert.equal(store.get().tabs.find((tab) => tab.id === tabId)?.view, 'security');
    assert.equal(count('security_audit'), 0);
    store.get().setTabView(tabId, 'security');
    assert.equal(count('security_audit'), 1, 'explicit navigation must still count');
});

test('shell exit promotes security without recording an explicit audit open', (t) => {
    const store = fixture(t);
    store.get().openTab(host.id, 'terminal');
    const tabId = store.get().activeTabId!;
    exitShell(store, ['security']);
    assert.equal(store.get().tabs.find((tab) => tab.id === tabId)?.view, 'security');
    assert.equal(count('security_audit'), 0);
    store.get().setTabView(tabId, 'security');
    assert.equal(count('security_audit'), 1, 'explicit audit navigation still counts');
});

test('shell exit preserves default usage tracking for other feature promotions', (t) => {
    const store = fixture(t);
    store.get().openTab(host.id, 'terminal');
    const tabId = store.get().activeTabId!;
    for (const [view, counter] of [
        ['files', 'files'],
        ['dashboard', 'dashboard'],
        ['port-forwarding', 'tunnels'],
        ['snippets', 'snippets'],
    ] as const) {
        exitShell(store, [view]);
        assert.equal(store.get().tabs.find((tab) => tab.id === tabId)?.view, view);
        assert.equal(count(counter), 1, `${view} promotion retains its tracking default`);
    }
    assert.equal(count('security_audit'), 0);
});

test('shell exit retains a surviving split canvas and its default terminal tracking', (t) => {
    const store = fixture(t);
    store.get().openTab(host.id, 'terminal');
    exitShell(store, ['security', 'dashboard']);
    assert.equal(
        store.get().tabs.find((tab) => tab.id === store.get().activeTabId)?.view,
        'terminal',
    );
    assert.ok(store.get().activePaneGroupOwner[host.id]);
    assert.equal(count('terminal'), 1);
    assert.equal(count('security_audit'), 0);
});

test('legacy daily queues preserve every released counter when new counters are recorded', (t) => {
    const store = fixture(t);
    // Freeze the released contract rather than deriving it from the expanded catalog.
    const legacy = {
        files: 2,
        terminal: 2,
        split: 2,
        tunnels: 2,
        vault: 2,
        public_urls: 2,
        snippets: 2,
        dashboard: 2,
        plugins: 2,
        connect_ok: 2,
        connect_fail: 2,
        auth_key: 2,
        auth_password: 2,
        tunnel_start: 2,
        file_transfer: 2,
        snippet_insert: 2,
        split_files: 2,
    } satisfies Partial<Record<UsageFeatureId, number>>;
    store.values.set(
        'zync.usage.queue',
        JSON.stringify({
            current: { day: utcDay(), features: legacy, dirty: true },
            pending: [],
            lastFlushAt: 1234,
        }),
    );
    store.get().openSerialTab(serial.id);
    for (const id of Object.keys(legacy) as Array<keyof typeof legacy>) {
        assert.equal(count(id), 2, `released counter ${id} must survive upgrade`);
    }
    assert.equal(count('serial'), 1);
    assert.equal(loadQueue().lastFlushAt, 1234);
});

test('disabled sharing allows feature navigation without writing usage data', (t) => {
    const store = fixture(t);
    setUsageEnabled(false);
    store.get().openSerialTab(serial.id);
    store.get().openVncTab(vnc.id);
    store.get().openSecurityAuditsTab();
    store.get().openTab(host.id, 'security');
    store.get().setTabView(store.get().activeTabId!, 'security');
    assert.equal(store.get().tabs.length, 4);
    assert.equal(store.values.size, 0);
});

test('new counters retain only fixed IDs and counts', (t) => {
    const store = fixture(t);
    store.get().openSerialTab(serial.id);
    store.get().openVncTab(vnc.id);
    store.get().openSecurityAuditsTab();
    assert.deepEqual(
        { serial: count('serial'), vnc: count('vnc'), security_audit: count('security_audit') },
        { serial: 1, vnc: 1, security_audit: 1 },
    );
    const data = store.values.get('zync.usage.queue')!;
    for (const secret of [serial.name, serial.portId, vnc.name, vnc.host, host.username]) {
        assert.equal(data.includes(secret), false);
    }
    for (const id of ['serial', 'vnc', 'security_audit']) {
        assert.equal(isUsageFeatureId(id), true);
    }
    assert.equal(usageFeatureForTabView('security'), 'security_audit');
    assert.equal(usageFeatureForTabView('serial'), null);
    assert.equal(usageFeatureForTabView('vnc'), null);
    assert.equal(isUsageFeatureId('private-host.invalid'), false);
});
