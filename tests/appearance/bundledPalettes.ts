import { readdirSync, readFileSync } from 'node:fs';

/** Exercise the same bundled styles that the trusted theme registry installs in the host. */
export function bundledPalettes() {
    const directory = 'src-tauri/src/plugins/builtins/themes';
    return readdirSync(directory)
        .filter((name) => name.endsWith('.rs'))
        .flatMap((name) => {
            const source = readFileSync(directory + '/' + name, 'utf8');
            return Array.from(
                source.matchAll(/\[data-theme='([^']+)'\]\s*\{([^}]+)\}/g),
                ([css, id, body]) => {
                    const colors = Object.fromEntries(
                        Array.from(
                            body.matchAll(/--color-app-(\w+):\s*(#[a-f0-9]+);/gi),
                            ([, key, value]) => [key, value.toLowerCase()],
                        ),
                    );
                    return {
                        id,
                        css,
                        palette: {
                            background: colors.bg,
                            panel: colors.panel,
                            surface: colors.surface,
                            muted: colors.muted,
                            accent: colors.accent,
                        },
                    };
                },
            );
        });
}
