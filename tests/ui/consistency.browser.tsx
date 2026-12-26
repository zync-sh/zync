import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import { Button } from '../../src/components/ui/Button';
import { ConfirmModal } from '../../src/components/ui/ConfirmModal';
import { GlobalConfirmDialog } from '../../src/components/ui/GlobalConfirmDialog';
import { Input } from '../../src/components/ui/Input';
import { Select } from '../../src/components/ui/Select';
import { Switch } from '../../src/components/ui/Switch';
import { Textarea } from '../../src/components/ui/Textarea';
import { useAppStore } from '../../src/store/useAppStore';
import '../../src/index.css';
import '../uiOverlays.browser.css';
import { ThemeControlsFixture } from './ThemeControlsFixture';

const options = [
    { value: 'work', label: 'Work' },
    { value: 'home', label: 'Home' },
];

/** Compare production controls in the same theme, including both confirmation owners. */
function Fixture() {
    const [value, setValue] = useState('work');
    const [enabled, setEnabled] = useState(false);
    const [local, setLocal] = useState(false);
    const [result, setResult] = useState('');
    const [invalid, setInvalid] = useState(false);
    const error = invalid ? 'Choose another profile' : undefined;

    return (
        <main className="mx-auto grid min-h-screen max-w-lg content-start gap-3 p-5 bg-app-panel text-app-text">
            <Input
                label="Name"
                defaultValue="Work"
                error={error}
            />
            <Select
                label="Profile"
                options={options}
                value={value}
                onChange={setValue}
                ariaInvalid={invalid}
                ariaDescribedBy={invalid ? 'profile-error' : undefined}
                portal
            />
            {error && (
                <p
                    id="profile-error"
                    className="text-control-danger"
                >
                    {error}
                </p>
            )}
            <Textarea
                label="Notes"
                rows={1}
                defaultValue="Work"
                error={error}
            />
            <Switch
                label="Show errors"
                checked={invalid}
                onCheckedChange={setInvalid}
                showLabel
            />
            <Switch
                label="Locked"
                checked
                disabled
                showLabel
                onCheckedChange={() => {}}
            />
            <Switch
                label="Compact"
                checked={enabled}
                onCheckedChange={setEnabled}
            />
            <Button
                type="button"
                onClick={() => setLocal(true)}
            >
                Local confirmation
            </Button>
            <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                    const confirmed = await useAppStore.getState().showConfirmDialog({
                        title: 'Remove profile?',
                        message: 'This removes the selected profile.',
                        variant: 'danger',
                        confirmText: 'Remove',
                    });
                    setResult(confirmed ? 'Global confirmed' : 'Global cancelled');
                }}
            >
                Global confirmation
            </Button>
            <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                    const { showConfirmDialog } = useAppStore.getState();
                    const first = showConfirmDialog({
                        title: 'Apply changes?',
                        message: 'Save these settings for this workspace.',
                        confirmText: 'Apply changes to this workspace',
                        cancelText: 'Keep editing',
                    });
                    const next = showConfirmDialog({
                        title: 'Continue?',
                        message: 'Open the next workspace.',
                    });
                    setResult((await Promise.all([first, next])).join(','));
                }}
            >
                Queue confirmations
            </Button>
            <output>{result}</output>
            <ConfirmModal
                isOpen={local}
                title="Remove profile?"
                message="This removes the selected profile."
                variant="danger"
                confirmLabel="Remove"
                onClose={() => setLocal(false)}
                onConfirm={() => {
                    setLocal(false);
                    setResult('Local confirmed');
                }}
            />
            <GlobalConfirmDialog />
        </main>
    );
}

const hostTheme = new URLSearchParams(location.search).has('hostTheme');
if (!hostTheme) {
    document.body.dataset.overlayGalleryTheme = 'dark';
}
createRoot(document.getElementById('root')!).render(
    hostTheme ? <ThemeControlsFixture /> : <Fixture />,
);
