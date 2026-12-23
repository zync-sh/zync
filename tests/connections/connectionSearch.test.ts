import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    indexConnections,
    matchingConnections,
    nextOption,
} from '../../src/components/layout/palette/connectionSearch';
import type { Connection } from '../../src/features/connections/domain/types';

test('connection search preserves duplicate names, inventory order and all endpoint fields', () => {
    const first: Connection = {
        id: 'first',
        name: 'Shared',
        username: 'operator',
        host: 'db.invalid',
        folder: 'Team/Prod',
        tags: ['critical'],
        port: 2080,
        status: 'disconnected',
    };
    const second = { ...first, id: 'second', port: 22 };
    const index = indexConnections([first, second]);
    for (const term of ['', 'SHARED', 'operator', 'DB.invalid', 'team/prod', 'Critical']) {
        assert.deepEqual(matchingConnections(index, term), [first, second]);
    }
    assert.deepEqual(matchingConnections(index, '2080'), [first]);
    assert.deepEqual(matchingConnections(index, '22'), []);
    assert.deepEqual(matchingConnections(index, 'absent'), []);
});

test('keyboard selection wraps the complete result set and leaves typing alone', () => {
    const key = (key: string, current: number, ctrlKey = false, metaKey = false) =>
        nextOption({ key, ctrlKey, metaKey }, current, 5000);
    assert.equal(key('ArrowUp', 0), 4999);
    assert.equal(key('ArrowDown', 4999), 0);
    assert.equal(key('ArrowUp', 90, false, true), 0);
    assert.equal(key('ArrowDown', 90, false, true), 4999);
    assert.equal(key('Home', 45), 0);
    assert.equal(key('End', 45), 4999);
    assert.equal(key('n', 20, true), 21);
    assert.equal(key('j', 20, true), 21);
    assert.equal(key('p', 20, true), 19);
    assert.equal(key('k', 20, true), 19);
    assert.equal(key('n', 20), undefined);
    assert.equal(nextOption({ key: 'End', ctrlKey: false, metaKey: false }, 0, 0), undefined);
});
