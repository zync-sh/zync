import { colorContrast, contrastingForeground } from './colorContrast.js';

export interface SemanticPalette {
    background: string;
    panel: string;
    surface: string;
    accent: string;
    muted: string;
}

/** Blend opaque, normalized sRGB colors without exposing arbitrary CSS to the host. */
function mix(from: string, to: string, amount: number): string {
    let result = '#';
    for (const offset of [1, 3, 5]) {
        const start = Number.parseInt(from.slice(offset, offset + 2), 16);
        const end = Number.parseInt(to.slice(offset, offset + 2), 16);
        result += Math.round(start + (end - start) * amount)
            .toString(16)
            .padStart(2, '0');
    }
    return result;
}

/** Preserve the hue when possible. Opposing custom surfaces may require prioritizing the panel. */
function readable(seed: string, surfaces: string[], minimum: number): string {
    const endpoint = contrastingForeground(surfaces[0]) ?? '#ffffff';
    for (let step = 0; step < 20; step++) {
        const candidate = mix(seed, endpoint, step / 20);
        if (surfaces.every((surface) => (colorContrast(candidate, surface) ?? 0) >= minimum)) {
            return candidate;
        }
    }
    return endpoint;
}

/** Shift only the fill on hover. Reverse direction if the label would lose contrast. */
function primaryHover(accent: string, label: string): string {
    const candidate = mix(accent, label, 0.12);
    if ((colorContrast(label, candidate) ?? 0) >= 4.5) {
        return candidate;
    }
    return mix(accent, label === '#ffffff' ? '#000000' : '#ffffff', 0.12);
}

/** Derive transient UI colors once per theme, leaving saved palettes and terminal colors intact. */
export function semanticColors({ background, panel, surface, accent, muted }: SemanticPalette) {
    const surfaces = [panel, background, surface];
    const onAccent = contrastingForeground(accent) ?? '#ffffff';
    /** Include the tinted backgrounds commonly used by status chips and selected items. */
    const foreground = (seed: string) =>
        readable(seed, [...surfaces, ...surfaces.map((base) => mix(base, seed, 0.15))], 4.5);
    return {
        '--color-foreground-on-accent': onAccent,
        '--zync-primary-hover': primaryHover(accent, onAccent),
        '--zync-accent-foreground': foreground(accent),
        '--zync-success-foreground': foreground('#10b981'),
        '--zync-warning-foreground': foreground('#f59e0b'),
        '--zync-danger-foreground': foreground('#ef4444'),
        '--zync-info-foreground': foreground('#3b82f6'),
        '--zync-help-foreground': readable(muted, [panel], 4.5),
        '--zync-disabled-foreground': readable(muted, surfaces, 3),
        '--zync-focus-ring': readable(accent, surfaces, 3),
        '--zync-selection-background': accent,
        '--zync-selection-foreground': onAccent,
        '--zync-checked-thumb': (colorContrast('#ebebeb', accent) ?? 0) >= 3 ? '#ebebeb' : onAccent,
    };
}
