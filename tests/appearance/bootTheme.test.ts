import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { syncBootTheme } from '../../src/features/appearance/presentation/bootTheme.js';

const script = readFileSync('index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script?.includes('__zyncApplyBootTheme'));
const custom = JSON.parse(readFileSync('tests/fixtures/themeDocument.json', 'utf8')).theme;

/** Run the actual pre-React script with isolated storage and no plugin styles. */
function launch(storage: Map<string, string>, dark = true) {
    const colors: Record<string, string> = {};
    const style = {
        setProperty(name: string, value: string) {
            colors[name.replace('--boot-', '')] = value.toLowerCase();
        },
    };
    const localStorage = {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
    };
    const view = { localStorage, matchMedia: () => ({ matches: dark }) };
    runInNewContext(script!, {
        window: view,
        localStorage,
        document: { documentElement: { style } },
    });
    return { view: view as unknown as Window, colors };
}

test('each bundled theme paints its actual palette even with a stale dark snapshot', () => {
    const directory = 'src-tauri/src/plugins/builtins/themes';
    const stale = JSON.stringify(launch(new Map()).colors);
    const checked = new Set<string>();
    for (const file of readdirSync(directory).filter((name) => name.endsWith('.rs'))) {
        const source = readFileSync(`${directory}/${file}`, 'utf8');
        for (const [, id, css] of source.matchAll(/\[data-theme='([^']+)'\]\s*\{([^}]+)\}/g)) {
            const storage = new Map([
                ['zync-theme', id],
                ['zync-theme-colors', stale],
            ]);
            const { colors, view } = launch(storage);
            for (const token of ['bg', 'panel', 'text', 'accent']) {
                const value = css.match(new RegExp(`--color-app-${token}:\\s*(#[a-f0-9]+);`, 'i'));
                assert.ok(value, `${id} must supply ${token}`);
                assert.equal(colors[token], value[1].toLowerCase(), `${id} ${token}`);
            }
            syncBootTheme(view, id, id, null, null);
            assert.equal(storage.has('zync-theme-colors'), false);
            assert.deepEqual(launch(storage).colors, colors);
            checked.add(id);
        }
    }
    assert.ok(checked.has('oxide') && checked.size >= 13);
});

test('custom palettes and accent overrides survive reload and reset independently', () => {
    const storage = new Map<string, string>();
    const { view, colors } = launch(storage);
    syncBootTheme(view, 'custom', 'custom', '#abc', custom);
    assert.deepEqual(colors, {
        bg: custom.palette.background,
        panel: custom.palette.panel,
        text: custom.palette.text,
        accent: '#abc',
    });
    assert.deepEqual(launch(storage).colors, colors);
    syncBootTheme(view, 'custom', 'custom', null, custom);
    assert.equal(launch(storage).colors.accent, custom.palette.accent);
    syncBootTheme(view, 'oxide', 'oxide', '#123456', custom);
    assert.equal(launch(storage).colors.accent, '#123456');
    assert.equal(storage.has('zync-theme-colors'), false);
    syncBootTheme(view, 'oxide', 'oxide', null, custom);
    assert.equal(launch(storage).colors.accent, '#ed756e');
});

test('system follows the OS at launch even if the previous run used dark mode', () => {
    const storage = new Map<string, string>();
    syncBootTheme(launch(storage).view, 'system', 'dark', null, null);
    assert.equal(launch(storage, false).colors.bg, '#f4f4f5');
    assert.equal(launch(storage, true).colors.bg, '#09090b');
});

test('invalid cached colors and unknown IDs fall back to safe defaults', () => {
    const defaults = launch(new Map()).colors;
    const storage = new Map([
        ['zync-theme', 'custom'],
        ['zync-accent-color', 'var(--unavailable)'],
        ['zync-theme-colors', '{'],
    ]);
    assert.deepEqual(launch(storage).colors, defaults);
    storage.set('zync-theme-colors', JSON.stringify({ ...defaults, bg: 'url(invalid)' }));
    assert.deepEqual(launch(storage).colors, defaults);
    storage.set('zync-theme', 'constructor');
    assert.deepEqual(launch(storage).colors, defaults);
});
