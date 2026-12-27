import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
    colorContrast,
    contrastingForeground,
} from '../../src/features/appearance/domain/colorContrast.js';
import { semanticColors } from '../../src/features/appearance/domain/semanticColors.js';
import { applySemanticColors } from '../../src/features/appearance/presentation/semanticColorStyle.js';
import { themePreviewStyle } from '../../src/features/appearance/presentation/themeDocumentPresentation.js';
import { bundledPalettes } from './bundledPalettes.js';

test('semantic text, focus and disabled colors are legible on bundled host surfaces', () => {
    const themes = bundledPalettes();
    assert.ok(themes.length >= 13);
    for (const { id, palette } of themes) {
        const colors = semanticColors(palette);
        for (const background of [palette.background, palette.panel, palette.surface]) {
            for (const role of [
                'accent',
                'success',
                'warning',
                'danger',
                'info',
                'disabled',
            ] as const) {
                const ratio = colorContrast(colors[`--zync-${role}-foreground`], background);
                assert.ok(
                    ratio && ratio >= (role === 'disabled' ? 3 : 4.5),
                    id + ' ' + role + ' on ' + background + ': ' + ratio,
                );
            }
            assert.ok((colorContrast(colors['--zync-focus-ring'], background) ?? 0) >= 3, id);
        }
        assert.ok(
            (colorContrast(colors['--zync-help-foreground'], palette.panel) ?? 0) >= 4.5,
            id + ' help',
        );
        if ((colorContrast(palette.muted, palette.panel) ?? 0) >= 4.5) {
            assert.equal(
                colors['--zync-help-foreground'],
                palette.muted,
                id + ' keeps readable help color',
            );
        }
    }
});

test('help text adapts to custom popup surfaces independently of the accent', () => {
    for (const panel of ['#000000', '#ffffff', '#eee8d5', '#282a36']) {
        for (const accent of ['#000000', '#ffffff', '#ffce00']) {
            const colors = semanticColors({
                background: panel,
                panel,
                surface: panel,
                accent,
                muted: '#777777',
            });
            assert.ok((colorContrast(colors['--zync-help-foreground'], panel) ?? 0) >= 4.5);
        }
    }
});

test('primary controls, selected text and checked switches follow arbitrary accents', () => {
    for (const { palette } of bundledPalettes()) {
        for (const accent of [
            palette.accent,
            '#ffffff',
            '#000000',
            '#ffce00',
            '#3bb49f',
            '#767676',
            '#777777',
        ]) {
            const colors = semanticColors({ ...palette, accent });
            const text = colors['--color-foreground-on-accent'];
            assert.equal(text, contrastingForeground(accent));
            assert.ok((colorContrast(text, accent) ?? 0) >= 4.5);
            const hover = colors['--zync-primary-hover'];
            assert.notEqual(hover, accent);
            assert.ok((colorContrast(text, hover) ?? 0) >= 4.5, accent + ' on hover');
            assert.equal(colors['--zync-selection-background'], accent);
            assert.equal(colors['--zync-selection-foreground'], text);
            assert.ok((colorContrast(colors['--zync-checked-thumb'], accent) ?? 0) >= 3);
        }
    }
});

test('preview tokens stay local and never enter the portable theme document', () => {
    const { theme } = JSON.parse(readFileSync('tests/fixtures/themeDocument.json', 'utf8'));
    const original = structuredClone(theme);
    const style = themePreviewStyle(theme);
    assert.equal(
        Reflect.get(style, '--color-foreground-on-accent'),
        contrastingForeground(theme.palette.accent),
    );
    assert.deepEqual(theme, original);
});

test('reapplying the same host palette does not rewrite resolved colors', () => {
    let accent = '#ffffff';
    const values = new Map<string, string>();
    let writes = 0;
    const body = {
        ownerDocument: {
            defaultView: {
                getComputedStyle: () => ({
                    getPropertyValue: (name: string) =>
                        name === '--color-app-accent' ? accent : '',
                }),
            },
        },
        style: {
            getPropertyValue: (name: string) => values.get(name) ?? '',
            setProperty: (name: string, value: string) => {
                writes++;
                values.set(name, value);
            },
        },
    } as unknown as HTMLElement;
    applySemanticColors(body);
    const initialWrites = writes;
    assert.equal(values.get('--color-foreground-on-accent'), '#000000');
    applySemanticColors(body);
    assert.equal(writes, initialWrites);
    accent = '#000000';
    applySemanticColors(body);
    assert.equal(values.get('--color-foreground-on-accent'), '#ffffff');
    assert.ok(writes > initialWrites && writes < 2 * initialWrites);
});
