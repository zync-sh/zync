import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mountedRows } from '../../src/components/layout/rowWindow';
import { buildTree } from '../../src/components/layout/sidebar/buildTree';
import { hostRows, rowOffsets } from '../../src/components/layout/sidebar/hostRows';
import type { Connection } from '../../src/features/connections/domain/types';

/** Synthetic inventory shared by the grouping and window calculations. */
function host(
    id: string,
    status: Connection['status'] = 'disconnected',
    folder?: string,
): Connection {
    return { id, name: id, host: id + '.invalid', port: 22, username: 'demo', status, folder };
}

test('connected, nested, ungrouped and remote rows preserve order and identity', () => {
    const groups = buildTree(
        [
            host('z', 'connected', 'QA'),
            host('a', 'connected'),
            host('local-a', 'connecting', 'QA/B'),
            host('local-b'),
        ],
        [{ name: 'QA/A' }],
        '',
    );
    const rows = hostRows({
        ...groups,
        connectedExpanded: true,
        expandedFolders: new Set(['QA', 'QA/B']),
        getLocations: (conn) => (conn.id === 'local-b' ? ['local', 'google'] : ['local']),
        remote: [
            {
                logicalId: 'remote',
                name: 'Remote',
                host: 'remote.invalid',
                port: 22,
                username: 'demo',
                tags: [],
                locations: ['google'],
                isFavorite: false,
                providers: [],
            },
        ],
    });
    assert.deepEqual(
        rows.map(({ key, depth }) => [key, depth]),
        [
            ['connected', 0],
            ['host:a', 1],
            ['host:z', 1],
            ['folder:QA', 0],
            ['folder:QA/A', 1],
            ['folder:QA/B', 1],
            ['host:local-a', 2],
            ['host:local-b', 0],
            ['remote:remote', 0],
        ],
    );
    assert.equal(rows[7].kind, 'badged');
    assert.deepEqual(
        rowOffsets(rows, { connected: 30, host: 42.5, folder: 32, badged: 45, remote: 47 }),
        [0, 30, 72.5, 115, 147, 179, 211, 253.5, 298.5, 345.5],
    );
    const collapsed = hostRows({
        ...groups,
        connectedExpanded: false,
        expandedFolders: new Set(),
        getLocations: () => undefined,
        remote: [],
    });
    assert.deepEqual(
        collapsed.map((row) => row.key),
        ['connected', 'folder:QA', 'host:local-b'],
    );
});

test('case-insensitive tags, named folders and live hosts retain local search rules', () => {
    const tagged = { ...host('db', 'disconnected', 'nested/constructor'), tags: ['Infra'] };
    const { root, connected } = buildTree(
        [tagged, host('infra', 'connected'), host('unrelated')],
        [{ name: 'ops', tags: ['infra'] }],
        'INFRA',
    );
    assert.deepEqual(
        connected.map((conn) => conn.id),
        ['infra'],
    );
    assert.deepEqual(root.connections, []);
    assert.deepEqual(root.children.nested.children['constructor'].connections, [tagged]);
    assert.ok(root.children.ops);
});

test('scrolling bounds work, retains focused neighbors and drag source, and clamps filtered results', () => {
    const offsets = Array.from({ length: 5001 }, (_, index) => index * 50);
    const visible = mountedRows(offsets, 125000, 500, 5, 4999);
    assert.deepEqual(visible.slice(0, 3), [4, 5, 6]);
    assert.equal(visible.at(-1), 4999);
    assert.ok(visible.includes(2500) && visible.includes(2509));
    assert.ok(visible.length < 25);
    assert.deepEqual(mountedRows([0, 52], 125000, 500, -1, -1), [0]);
    assert.deepEqual(mountedRows([0], 0, 500, -1, -1), []);
});
