import { useEffect, useState } from 'react';

import { Button } from '../../src/components/ui/Button';
import { InputControl, TextareaControl } from '../../src/components/ui/FieldControl';
import { IconButton } from '../../src/components/ui/IconButton';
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
            <MigrationControls />
        </main>
    );
}

/** Exercise migrated compact geometry, native refs, values and form semantics under each host theme. */
function MigrationControls() {
    const [count, setCount] = useState(0);
    return (
        <form
            data-testid="migration-controls"
            onSubmit={(event) => {
                event.preventDefault();
                setCount(-1);
            }}
        >
            <Button
                size="custom"
                className="h-7 px-2"
                onClick={() => setCount(count + 1)}
                type="button"
            >
                Compact action
            </Button>
            <IconButton
                size="custom"
                className="h-5 w-5 p-0"
                label="Compact icon action"
                icon={
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                    >
                        <path d="M5 10h10" />
                    </svg>
                }
                onClick={() => setCount(count + 1)}
            />
            <IconButton
                size="custom"
                label="Disabled icon action"
                icon={<span>×</span>}
                disabled
                onClick={() => setCount(-2)}
            />
            <div
                className="flex w-60 gap-2"
                data-testid="compact-fields"
            >
                <InputControl
                    aria-label="Compact native input"
                    className="h-7 min-w-0 flex-1"
                    defaultValue="Before"
                />
                <TextareaControl
                    aria-label="Compact native textarea"
                    className="h-14 min-w-0 flex-1"
                    defaultValue="Before"
                />
            </div>
            <output data-testid="migration-count">{count}</output>
        </form>
    );
}
