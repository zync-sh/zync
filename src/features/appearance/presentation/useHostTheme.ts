import { useLayoutEffect } from 'react';

import type { AppSettings } from '../../../store/settingsSlice';
import { syncBootTheme } from './bootTheme';
import { applySemanticColors } from './semanticColorStyle';
import { useCustomThemeStyle } from './useCustomThemeStyle';

type HostAppearance = Pick<
    AppSettings,
    'theme' | 'accentColor' | 'customTheme' | 'globalFontFamily' | 'globalFontSize'
>;

/** Apply the resolved host palette before paint and keep the splash and terminal caches in sync. */
export function useHostTheme(
    { theme, accentColor, customTheme, globalFontFamily, globalFontSize }: HostAppearance,
    isLoadingSettings: boolean,
    refreshTerminals: () => void,
) {
    useCustomThemeStyle(theme, customTheme);
    useLayoutEffect(() => {
        if (isLoadingSettings) {
            return;
        }

        if (accentColor) {
            document.body.style.setProperty('--color-app-accent', accentColor);
            document.documentElement.style.setProperty('--color-app-accent', accentColor);
        } else {
            document.body.style.removeProperty('--color-app-accent');
            document.documentElement.style.removeProperty('--color-app-accent');
        }

        if (globalFontFamily?.trim()) {
            const normalizedFont = globalFontFamily.trim();
            document.documentElement.style.setProperty('--font-sans', normalizedFont);
            document.body.style.setProperty('--font-sans', normalizedFont);
        } else {
            document.documentElement.style.removeProperty('--font-sans');
            document.body.style.removeProperty('--font-sans');
        }

        if (Number.isFinite(globalFontSize) && globalFontSize >= 10 && globalFontSize <= 24) {
            document.documentElement.style.fontSize = `${globalFontSize}px`;
        } else {
            document.documentElement.style.removeProperty('font-size');
        }

        const system =
            theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
        let frame = 0;

        /** Resolve the app and splash together, including live OS appearance changes. */
        const applyTheme = () => {
            const resolved = system ? (system.matches ? 'dark' : 'light') : theme;
            const previous = document.body.dataset.theme;
            if (previous) {
                document.body.classList.remove(previous);
            }
            document.body.classList.add(resolved);
            document.body.dataset.theme = resolved;
            syncBootTheme(window, theme, resolved, accentColor ?? null, customTheme);
            applySemanticColors(document.body);
            refreshTerminals();
            window.cancelAnimationFrame(frame);
            frame = window.requestAnimationFrame(refreshTerminals);
        };

        applyTheme();
        system?.addEventListener('change', applyTheme);
        return () => {
            system?.removeEventListener('change', applyTheme);
            window.cancelAnimationFrame(frame);
        };
    }, [
        theme,
        customTheme,
        accentColor,
        globalFontFamily,
        globalFontSize,
        isLoadingSettings,
        refreshTerminals,
    ]);

    useLayoutEffect(() => {
        /** Recompute host contrast after the built-in stylesheets replace the boot palette. */
        const refreshAfterRegistry = () => {
            applySemanticColors(document.body);
            refreshTerminals();
        };
        window.addEventListener('zync:theme-registry-ready', refreshAfterRegistry);
        return () => window.removeEventListener('zync:theme-registry-ready', refreshAfterRegistry);
    }, [refreshTerminals]);
}
