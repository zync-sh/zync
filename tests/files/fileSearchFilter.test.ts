import assert from 'node:assert/strict';

import {
    createFileFilter,
    fileMatchesQuery,
    fileMatchesSearchType,
} from '../../src/components/file-manager/fileSearchFilter';
import type { FileEntry } from '../../src/components/file-manager/types';

function runTest(name: string, fn: () => void) {
    try {
        fn();
        console.log(`  ok ${name}`);
    } catch (error) {
        console.error(`  fail ${name}`);
        throw error;
    }
}

const file = (name: string, type: FileEntry['type'] = '-'): FileEntry => ({
    name,
    type,
    size: 1,
    lastModified: 0,
    permissions: '644',
    path: `/${name}`,
    owner: '',
    group: '',
});

runTest('type filter folders', () => {
    assert.equal(fileMatchesSearchType(file('bin', 'd'), 'folders'), true);
    assert.equal(fileMatchesSearchType(file('a.png'), 'folders'), false);
    assert.equal(fileMatchesSearchType(file('a.png'), 'images'), true);
    assert.equal(fileMatchesSearchType(file('notes.txt'), 'text'), true);
});

runTest('query matches name case-insensitively', () => {
    assert.equal(fileMatchesQuery(file('README.md'), 'read'), true);
    assert.equal(fileMatchesQuery(file('README.md'), 'zzz'), false);
});

runTest('filtering a sorted listing preserves identity, order, whitespace and type rules', () => {
    const entries = [
        file('Read me', 'd'),
        file('READ ME.pdf'),
        file('readme.txt'),
        file('.hidden'),
    ];
    const filter = createFileFilter(entries);
    assert.equal(filter('', 'all'), entries);
    assert.equal(filter('e', 'all'), entries);
    for (const query of ['read', ' ME', 'README', '.hidden', 'missing', '']) {
        for (const type of ['all', 'documents', 'text', 'folders'] as const) {
            const expected = entries.filter(
                (entry) => fileMatchesQuery(entry, query) && fileMatchesSearchType(entry, type),
            );
            const result = filter(query, type);
            assert.deepEqual(result, expected);
            assert.ok(result.every((item, index) => item === expected[index]));
        }
    }
});

console.log('fileSearchFilter tests passed.');
