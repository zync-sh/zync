import assert from 'node:assert/strict';
import test from 'node:test';

import { ConnectionsUploadError, uploadConnections } from '../../src/vault/connectionsUpload.js';
import {
    __resetSyncIpcInvokeForTests,
    __setSyncIpcInvokeForTests,
    syncIpc,
} from '../../src/vault/syncIpc.js';

const hosts = {
    domain: 'hosts',
    hostLogicalIds: ['host-a'],
    uploaded: 2,
    credentialsUploaded: 1,
    skipped: 0,
    syncedAt: 10,
};
const domain = {
    domain: 'tunnels',
    uploaded: 1,
    skipped: 0,
    missingHostLogicalIds: [] as string[],
    syncedAt: 11,
};

test('a host lost after acknowledgement prevents grouped success in either dependency category', async () => {
    for (const category of ['tunnels', 'snippets']) {
        await assert.rejects(
            uploadConnections(
                'google',
                { tunnels: true, hostSnippets: true },
                {
                    hostsUpload: async () => hosts,
                    tunnelsUpload: async () => ({
                        ...domain,
                        missingHostLogicalIds: category === 'tunnels' ? ['host-a'] : [],
                    }),
                    snippetsUpload: async () => ({ ...domain, missingHostLogicalIds: ['host-a'] }),
                },
            ),
            (error: unknown) => {
                assert.ok(error instanceof ConnectionsUploadError);
                assert.match(error.message, /removed locally/);
                assert.deepEqual(
                    error.completed,
                    category === 'tunnels'
                        ? ['Hosts and referenced credentials']
                        : ['Hosts and referenced credentials', 'Tunnels'],
                );
                return true;
            },
        );
    }
});

test('intentional out-of-scope skips remain successful when the acknowledged host set is intact', async () => {
    const result = await uploadConnections(
        'google',
        { tunnels: true, hostSnippets: true },
        {
            hostsUpload: async () => hosts,
            tunnelsUpload: async () => ({ ...domain, skipped: 3 }),
            snippetsUpload: async () => ({ ...domain, skipped: 4 }),
        },
    );
    assert.equal(result.tunnels?.skipped, 3);
    assert.equal(result.hostSnippets?.skipped, 4);
});

test('older dependency responses cannot claim grouped completion without a scope acknowledgement', async () => {
    const receipt = { ...domain };
    Reflect.deleteProperty(receipt, 'missingHostLogicalIds');
    await assert.rejects(
        uploadConnections(
            'google',
            { tunnels: true, hostSnippets: false },
            {
                hostsUpload: async () => hosts,
                tunnelsUpload: async () => receipt,
                snippetsUpload: async () => domain,
            },
        ),
        /acknowledgement is incomplete/,
    );
});

test('grouped upload errors retain the original error instance and stack as their cause', async () => {
    const cause = new Error('fixture provider upload failure');
    await assert.rejects(
        uploadConnections(
            'google',
            { tunnels: true, hostSnippets: true },
            {
                hostsUpload: async () => hosts,
                tunnelsUpload: async () => {
                    throw cause;
                },
                snippetsUpload: async () => {
                    throw new Error('must not run after tunnel failure');
                },
            },
        ),
        (error: unknown) => {
            assert.ok(error instanceof ConnectionsUploadError);
            assert.equal(error.cause, cause);
            assert.equal((error.cause as Error).stack, cause.stack);
            assert.deepEqual(error.completed, ['Hosts and referenced credentials']);
            assert.match(error.message, /^Tunnels: fixture provider upload failure$/);
            return true;
        },
    );
});

test('grouped upload publishes the full host/credential snapshot before host-scoped dependencies', async () => {
    const calls: unknown[] = [];
    const result = await uploadConnections(
        'google',
        { tunnels: true, hostSnippets: true },
        {
            hostsUpload: async (provider, args) => {
                calls.push(['hosts', provider, args]);
                return hosts;
            },
            tunnelsUpload: async (provider, args) => {
                calls.push(['tunnels', provider, args]);
                return domain;
            },
            snippetsUpload: async (provider, args) => {
                calls.push(['snippets', provider, args]);
                return { ...domain, domain: 'snippets' };
            },
        },
    );
    assert.deepEqual(calls, [
        ['hosts', 'google', { includeAll: true }],
        ['tunnels', 'google', { scope: 'hosts', hostLogicalIds: ['host-a'] }],
        ['snippets', 'google', { scope: 'hosts', hostLogicalIds: ['host-a'] }],
    ]);
    assert.equal(result.hosts.credentialsUploaded, 1);
    assert.equal(result.hostSnippets?.domain, 'snippets');
});

test('unchanged hosts do not suppress related uploads, and disabled categories are omitted', async () => {
    for (const tunnels of [false, true]) {
        for (const hostSnippets of [false, true]) {
            const calls: string[] = [];
            const result = await uploadConnections(
                'google',
                { tunnels, hostSnippets },
                {
                    hostsUpload: async () => ({ ...hosts, uploaded: 0 }),
                    tunnelsUpload: async () => {
                        calls.push('tunnels');
                        return domain;
                    },
                    snippetsUpload: async () => {
                        calls.push('snippets');
                        return domain;
                    },
                },
            );
            assert.deepEqual(calls, [
                ...(tunnels ? ['tunnels'] : []),
                ...(hostSnippets ? ['snippets'] : []),
            ]);
            assert.equal(Boolean(result.tunnels), tunnels);
            assert.equal(Boolean(result.hostSnippets), hostSnippets);
        }
    }
});

test('dependency failures retain completed categories and stop later uploads without rollback or false success', async () => {
    for (const failing of ['hosts', 'tunnels', 'snippets']) {
        const calls: string[] = [];
        const invoke = (category: string) => {
            calls.push(category);
            if (category === failing) {
                throw '[provider_http_failed] fixture unavailable';
            }
        };
        await assert.rejects(
            uploadConnections(
                'google',
                { tunnels: true, hostSnippets: true },
                {
                    hostsUpload: async () => {
                        invoke('hosts');
                        return hosts;
                    },
                    tunnelsUpload: async () => {
                        invoke('tunnels');
                        return domain;
                    },
                    snippetsUpload: async () => {
                        invoke('snippets');
                        return domain;
                    },
                },
            ),
            (error: unknown) => {
                assert.ok(error instanceof ConnectionsUploadError);
                assert.ok(error.message.includes('fixture unavailable'));
                assert.equal(
                    error.completed.length,
                    ['hosts', 'tunnels', 'snippets'].indexOf(failing),
                );
                return true;
            },
        );
        assert.deepEqual(
            calls,
            ['hosts', 'tunnels', 'snippets'].slice(
                0,
                ['hosts', 'tunnels', 'snippets'].indexOf(failing) + 1,
            ),
        );
    }
});

test('skipped hosts stop dependency uploads and preserve an explicit partial-backup error', async () => {
    await assert.rejects(
        uploadConnections(
            'google',
            { tunnels: true, hostSnippets: true },
            {
                hostsUpload: async () => ({ ...hosts, skipped: 1 }),
                tunnelsUpload: async () => {
                    throw new Error('must not upload orphaned dependencies');
                },
                snippetsUpload: async () => {
                    throw new Error('must not upload orphaned dependencies');
                },
            },
        ),
        (error: unknown) => {
            assert.ok(error instanceof ConnectionsUploadError);
            assert.match(error.message, /1 host record.*skipped/);
            assert.deepEqual(error.completed, []);
            return true;
        },
    );
});

test('an incomplete host acknowledgment cannot admit a dependency upload', async () => {
    const receipt = { ...hosts };
    Reflect.deleteProperty(receipt, 'hostLogicalIds');
    let dependencies = 0;
    await assert.rejects(
        uploadConnections(
            'google',
            { tunnels: true, hostSnippets: true },
            {
                hostsUpload: async () => receipt,
                tunnelsUpload: async () => {
                    dependencies++;
                    return domain;
                },
                snippetsUpload: async () => {
                    dependencies++;
                    return domain;
                },
            },
        ),
        /acknowledgment is incomplete/,
    );
    assert.equal(dependencies, 0);
});

test('scoped IPC adds arguments explicitly while existing full-domain payloads stay unchanged', async () => {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { value: new EventTarget(), configurable: true });
    const calls: Array<{ command: string; args: unknown }> = [];
    __setSyncIpcInvokeForTests(async <T>(command: string, args?: unknown) => {
        if (command === 'sync_status') {
            return { connected: true } as T;
        }
        calls.push({ command, args });
        return domain as T;
    });
    try {
        await syncIpc.tunnelsUpload('google');
        await syncIpc.snippetsUpload('google');
        await syncIpc.tunnelsUpload('google', { scope: 'hosts' });
        await syncIpc.snippetsUpload('google', { scope: 'hosts' });
        await syncIpc.snippetsUpload('google', { scope: 'global' });
        assert.deepEqual(
            calls.map((call) => call.args),
            [
                { provider: 'google' },
                { provider: 'google' },
                { provider: 'google', args: { scope: 'hosts' } },
                { provider: 'google', args: { scope: 'hosts' } },
                { provider: 'google', args: { scope: 'global' } },
            ],
        );
    } finally {
        __resetSyncIpcInvokeForTests();
        if (previousWindow) {
            Object.defineProperty(globalThis, 'window', previousWindow);
        } else {
            Reflect.deleteProperty(globalThis, 'window');
        }
    }
});
