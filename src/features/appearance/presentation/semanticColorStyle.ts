import { opaqueCssColor } from '../domain/colorContrast.js';
import { semanticColors } from '../domain/semanticColors.js';

/** Read the resolved host cascade before writing any tokens, including after late theme registration. */
export function applySemanticColors(body: HTMLElement): void {
    const view = body.ownerDocument.defaultView;
    if (!view) {
        return;
    }
    const style = view.getComputedStyle(body);
    const background = opaqueCssColor(style.getPropertyValue('--color-app-bg')) ?? '#09090b';
    const panel = opaqueCssColor(style.getPropertyValue('--color-app-panel')) ?? background;
    const surface = opaqueCssColor(style.getPropertyValue('--color-app-surface')) ?? panel;
    const accent = opaqueCssColor(style.getPropertyValue('--color-app-accent')) ?? '#797bce';
    const muted = opaqueCssColor(style.getPropertyValue('--color-app-muted')) ?? '#a1a1aa';

    for (const [property, value] of Object.entries(
        semanticColors({ background, panel, surface, accent, muted }),
    )) {
        if (body.style.getPropertyValue(property) !== value) {
            body.style.setProperty(property, value);
        }
    }
}
