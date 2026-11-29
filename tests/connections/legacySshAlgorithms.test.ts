import assert from 'node:assert/strict';
import { test } from 'node:test';

import { connectWithHostKeyVerification } from '../../src/features/connections/application/hostKeyVerification.js';
import {
    type LegacyAlgorithm,
    readLegacyAlgorithms,
    writeLegacyAlgorithms,
} from '../../src/features/connections/application/legacySshAlgorithms.js';

interface Hop {
    id: string;
    host: string;
    port: number;
    jump_host: Hop | null;
    legacy_algorithms?: LegacyAlgorithm[];
    host_key_approval?: { fingerprint: string; replace: boolean };
}

const algorithm = 'diffie-hellman-group-exchange-sha1';
const jump: Hop = { id: 'jump', host: 'jump.example', port: 2222, jump_host: null };
const target: Hop = { id: 'target', host: 'target.example', port: 22, jump_host: jump };
const challenge = `Connection Failed: Failed to connect to jump host: ZYNC_LEGACY_SSH:${JSON.stringify(
    {
        connectionId: jump.id,
        host: jump.host,
        port: jump.port,
        algorithm,
    },
)}`;

test('approval changes only the failing hop and still requires host key verification', async () => {
    let attempts = 0;
    const prompts: string[] = [];
    const remembered: LegacyAlgorithm[] = [];
    await connectWithHostKeyVerification(
        target,
        async (candidate) => {
            attempts += 1;
            assert.equal(candidate.legacy_algorithms, undefined);
            assert.equal(remembered.length, 0);
            if (attempts === 1) {
                assert.equal(candidate.jump_host?.legacy_algorithms, undefined);
                throw challenge;
            }
            assert.deepEqual(candidate.jump_host?.legacy_algorithms, [algorithm]);
            if (attempts === 2) {
                throw `ZYNC_HOST_KEY:${JSON.stringify({
                    kind: 'unknown',
                    connectionId: jump.id,
                    host: jump.host,
                    port: jump.port,
                    algorithm: 'ssh-ed25519',
                    fingerprint: 'SHA256:fixture',
                })}`;
            }
            assert.equal(candidate.jump_host?.host_key_approval?.fingerprint, 'SHA256:fixture');
        },
        async (options) => {
            prompts.push(options.title);
            return true;
        },
        {
            load: () => undefined,
            onSuccess: (endpoint, accepted) => {
                assert.equal(endpoint.id, jump.id);
                remembered.push(...accepted);
            },
        },
    );
    assert.equal(attempts, 3);
    assert.deepEqual(prompts, ['Allow legacy SSH key exchange?', 'Unknown SSH host']);
    assert.deepEqual(remembered, [algorithm]);
});

test('declining, repeating a challenge, or mismatching a hop never saves an exception', async () => {
    for (const scenario of ['decline', 'repeat', 'different-port'] as const) {
        let attempts = 0;
        let prompts = 0;
        await assert.rejects(
            connectWithHostKeyVerification(
                target,
                async () => {
                    attempts += 1;
                    throw scenario === 'different-port'
                        ? challenge.replace('2222', '2223')
                        : challenge;
                },
                async () => {
                    prompts += 1;
                    return scenario !== 'decline';
                },
                {
                    load: () => undefined,
                    onSuccess: () => assert.fail('unsuccessful approval was saved'),
                },
            ),
        );
        assert.equal(attempts, scenario === 'repeat' ? 2 : 1);
        assert.equal(prompts, scenario === 'different-port' ? 0 : 1);
    }
});

test('cipher and server host key approvals accumulate on the same hop after success', async () => {
    const approved: LegacyAlgorithm[] = [algorithm, 'ssh-dss', 'aes128-cbc'];
    const prompts: string[] = [];
    const remembered: LegacyAlgorithm[][] = [];
    let attempt = 0;
    await connectWithHostKeyVerification(
        target,
        async (candidate) => {
            attempt++;
            assert.equal(candidate.legacy_algorithms, undefined);
            assert.deepEqual(candidate.jump_host?.legacy_algorithms, approved.slice(0, attempt));
            assert.deepEqual(remembered, []);
            if (attempt < approved.length) {
                throw challenge.replace(algorithm, approved[attempt]);
            }
        },
        async (options) => {
            prompts.push(options.title);
            return true;
        },
        {
            load: (endpoint) => (endpoint.id === jump.id ? [algorithm] : undefined),
            onSuccess: (endpoint, algorithms) => {
                assert.equal(endpoint.id, jump.id);
                remembered.push(algorithms);
            },
        },
    );
    assert.equal(attempt, 3);
    assert.deepEqual(prompts, ['Allow legacy SSH server host key?', 'Allow legacy SSH cipher?']);
    assert.deepEqual(remembered, [approved]);
});

test('host key and all legacy categories survive successive challenges until authentication', async () => {
    const algorithms: LegacyAlgorithm[] = [
        'diffie-hellman-group14-sha1',
        'ssh-dss',
        'aes128-cbc',
        'hmac-sha1-etm@openssh.com',
        'hmac-sha1',
    ];
    let attempts = 0;
    let prompts = 0;
    const remembered: LegacyAlgorithm[][] = [];
    await connectWithHostKeyVerification(
        target,
        async (candidate) => {
            const step = attempts++;
            if (step === 0) {
                throw `ZYNC_HOST_KEY:${JSON.stringify({
                    kind: 'unknown',
                    connectionId: jump.id,
                    host: jump.host,
                    port: jump.port,
                    algorithm: 'ssh-dss',
                    fingerprint: 'SHA256:fixture',
                })}`;
            }
            assert.equal(candidate.jump_host?.host_key_approval?.fingerprint, 'SHA256:fixture');
            assert.deepEqual(
                candidate.jump_host?.legacy_algorithms ?? [],
                algorithms.slice(0, step - 1),
            );
            assert.equal(remembered.length, 0);
            if (step <= algorithms.length) {
                throw challenge.replace(algorithm, algorithms[step - 1]);
            }
            return 'authenticated';
        },
        async () => {
            prompts++;
            return true;
        },
        { load: () => undefined, onSuccess: (_, accepted) => remembered.push(accepted) },
    );
    assert.equal(attempts, 7);
    assert.equal(prompts, 6);
    assert.deepEqual(remembered, [algorithms]);
});

test('explicit selections including empty defaults reach the first attempt and loader stays authoritative', async () => {
    for (const selected of [[], ['aes128-cbc']] as LegacyAlgorithm[][]) {
        await connectWithHostKeyVerification(
            { ...target, legacy_algorithms: selected },
            async (candidate) => assert.deepEqual(candidate.legacy_algorithms, selected),
            async () => assert.fail('explicit selection should be sent immediately'),
            { onSuccess: () => assert.fail('no new approval') },
        );
    }
    await connectWithHostKeyVerification(
        { ...target, legacy_algorithms: ['aes128-cbc'] },
        async (candidate) => assert.deepEqual(candidate.legacy_algorithms, []),
        async () => false,
        { load: () => [], onSuccess: () => assert.fail('no new approval') },
    );
});

test('saved KEX approvals remain readable and are scoped to the original endpoint', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const storage = new Map<string, string>([
        [`zync:legacy-kex:${JSON.stringify([jump.id, jump.host, jump.port])}`, algorithm],
    ]);
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => storage.set(key, value),
            removeItem: (key: string) => storage.delete(key),
        },
    });
    try {
        assert.deepEqual(readLegacyAlgorithms(jump), [algorithm]);
        assert.equal(readLegacyAlgorithms({ ...jump, port: 22 }), undefined);
        writeLegacyAlgorithms(jump, [algorithm, 'aes128-cbc']);
        assert.deepEqual(readLegacyAlgorithms(jump), [algorithm, 'aes128-cbc']);
        writeLegacyAlgorithms(jump);
        assert.equal(readLegacyAlgorithms(jump), undefined);
    } finally {
        if (descriptor) {
            Object.defineProperty(globalThis, 'localStorage', descriptor);
        } else {
            Reflect.deleteProperty(globalThis, 'localStorage');
        }
    }
});
