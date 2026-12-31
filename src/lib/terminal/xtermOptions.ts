import type { FontWeight, ITerminalOptions, ITheme } from '@xterm/xterm';

import { isLightTheme } from '../../components/terminal/terminalTheme.js';
import { createTerminalLinkHandler } from '../externalLinks.js';

export interface TerminalXtermSettings {
    fontSize: number;
    fontFamily: string;
    fontWeight?: FontWeight;
    fontWeightBold?: FontWeight;
    cursorStyle: 'block' | 'underline' | 'bar';
    lineHeight: number;
}

export interface BuildXtermOptionsParams {
    settings: TerminalXtermSettings;
    theme: ITheme;
    /** Local ConPTY on Windows — enables xterm resize/scrollback heuristics for ConPTY. */
    windowsLocalPty?: boolean;
}

/** Default xterm scrollback rows (xterm default is 1000). */
export const TERMINAL_SCROLLBACK_ROWS = 5000;

/**
 * Build ITerminalOptions for new xterm instances.
 *
 * - Shells own active-line redraw. Compatible local PowerShell sessions use
 *   their authenticated editor boundary for scoped reflow in windowsPromptResize.
 * - windowsPty only for local Windows ConPTY, not remote SSH viewed on Windows.
 * - Synchronized output (DECSET 2026) is negotiated at runtime by xterm 6; no
 *   init option required.
 */
export function buildXtermOptions({
    settings,
    theme,
    windowsLocalPty = false,
}: BuildXtermOptionsParams): ITerminalOptions {
    return {
        cursorBlink: true,
        cursorInactiveStyle: 'outline',
        fontSize: settings.fontSize,
        fontFamily: settings.fontFamily,
        fontWeight: settings.fontWeight ?? 'normal',
        fontWeightBold: settings.fontWeightBold ?? 'bold',
        cursorStyle: settings.cursorStyle,
        lineHeight: settings.lineHeight,
        allowTransparency: true,
        // ImageAddon (Sixel / iTerm IIP) requires proposed APIs.
        allowProposedApi: true,
        minimumContrastRatio: isLightTheme() ? 4.5 : 1,
        theme,
        linkHandler: createTerminalLinkHandler(),
        reflowCursorLine: false,
        scrollback: TERMINAL_SCROLLBACK_ROWS,
        ...(windowsLocalPty ? { windowsPty: { backend: 'conpty' } } : {}),
    };
}

/** Apply ConPTY-specific options only to local terminals running on Windows. */
export function shouldUseWindowsLocalPtyOptions(terminalKey: string): boolean {
    if (terminalKey !== 'local') {
        return false;
    }
    if (typeof window === 'undefined') {
        return false;
    }
    return window.electronUtils?.platform === 'win32';
}
