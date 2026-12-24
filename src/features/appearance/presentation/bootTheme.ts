import { CUSTOM_THEME_ID, parseThemeDocument } from '../domain/themeDocument.js';

interface BootPalette {
    bg: string;
    panel: string;
    text: string;
    accent: string;
}

declare global {
    interface Window {
        /** Installed by the inline splash script before the application bundle loads. */
        __zyncApplyBootTheme?: (
            id: string,
            accent: string | null,
            custom: BootPalette | null,
        ) => void;
    }
}

/** Keep only the four validated colors needed before the custom stylesheet is installed. */
function customBootPalette(value: unknown): BootPalette | null {
    const palette = parseThemeDocument(value)?.palette;
    if (!palette) {
        return null;
    }
    const { background: bg, panel, text, accent } = palette;
    return { bg, panel, text, accent };
}

/** Keep the current splash and the next launch independent of native theme registration timing. */
export function syncBootTheme(
    view: Window,
    preference: string,
    resolvedTheme: string,
    accent: string | null,
    customTheme: unknown,
): void {
    const custom = preference === CUSTOM_THEME_ID ? customBootPalette(customTheme) : null;
    view.__zyncApplyBootTheme?.(resolvedTheme, accent, custom);
    try {
        if (custom) {
            view.localStorage.setItem('zync-theme-colors', JSON.stringify(custom));
        } else {
            view.localStorage.removeItem('zync-theme-colors');
        }
        if (accent) {
            view.localStorage.setItem('zync-accent-color', accent);
        } else {
            view.localStorage.removeItem('zync-accent-color');
        }
        // Preserve "system" so the next launch follows the current OS preference.
        view.localStorage.setItem('zync-theme', preference);
    } catch (error) {
        console.warn('Failed to persist splash theme', error);
    }
}
