import { useEffect, useState } from 'react';

import { Button } from '../../src/components/ui/Button';
import { Input } from '../../src/components/ui/Input';
import { Switch } from '../../src/components/ui/Switch';
import { useElementColorStyle } from '../../src/features/appearance/presentation/useElementColorStyle';
import { useHostTheme } from '../../src/features/appearance/presentation/useHostTheme';

interface ThemeChoice {
    theme: string;
    accentColor?: string;
    customTheme?: unknown;
}

/** Keep the production theme lifecycle isolated from native storage and terminal sessions. */
function refreshTerminals() {}

/** Render real controls with host tokens, without the overlay gallery's theme overrides. */
export function ThemeControlsFixture() {
    const [choice, setChoice] = useState<ThemeChoice>({ theme: 'dark' });
    useHostTheme({ ...choice, globalFontFamily: '', globalFontSize: 14 }, false, refreshTerminals);
    useElementColorStyle(
        {
            version: 1,
            overrides: { 'control.foreground': '#123456', 'control.background': '#fafafa' },
        },
        refreshTerminals,
    );
    useEffect(() => {
        const choose = (event: Event) => setChoice((event as CustomEvent<ThemeChoice>).detail);
        window.addEventListener('fixture:theme', choose);
        document.body.dataset.ready = 'true';
        return () => window.removeEventListener('fixture:theme', choose);
    }, []);
    return (
        <main className="bg-app-panel">
            <Button>Apply</Button>
            <Switch
                label="Enabled"
                checked
                onCheckedChange={() => {}}
            />
            <Input label="Override" />
            <Input
                label="Disabled with override"
                disabled
            />
            <div data-zync-color-protected>
                <Input
                    label="Disabled"
                    disabled
                />
            </div>
            <span className="text-app-danger">Error</span>
            <span className="text-app-warning">Warning</span>
            <span className="text-app-success">Success</span>
            <span className="text-app-info">Information</span>
            <span className="text-app-accent">Link</span>
        </main>
    );
}
