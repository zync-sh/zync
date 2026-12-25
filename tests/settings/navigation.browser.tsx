import { Provider as TooltipProvider } from '@radix-ui/react-tooltip';
import { mockIPC } from '@tauri-apps/api/mocks';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import { SettingsJsonEditorPanel } from '../../src/components/settings/SettingsJsonEditorPanel';
import { SettingsModal } from '../../src/components/settings/SettingsModal';
import '../../src/index.css';

declare global {
    interface Window {
        settingsCommands: string[];
        settingsStamp: number;
        holdNextRead?: boolean;
        releaseRead?: () => void;
    }
}

/** Record reads from the real settings dialog without reaching native storage or the registry. */
async function invoke(command: string) {
    window.settingsCommands.push(command);
    switch (command) {
        case 'app:getVersion':
            return '1.0.0';
        case 'app:isAppImage':
            return false;
        case 'plugins:registry_load':
            return { plugins: [], revocations: [] };
        case 'plugins:developer_mode_get':
            return false;
        default:
            return [];
    }
}

Object.assign(window, {
    settingsCommands: [],
    ipcRenderer: { invoke, on: () => () => {}, off() {}, send() {} },
});

/** Retain the real editor across workspace switches without accessing a settings file. */
function EditorFixture() {
    const [active, setActive] = useState(false);
    return (
        <>
            <button
                type="button"
                onClick={() => setActive(!active)}
            >
                Switch workspace
            </button>
            <div
                className="h-96"
                hidden={!active}
            >
                <SettingsJsonEditorPanel active={active} />
            </div>
        </>
    );
}

const editor = location.search === '?editor';
if (editor) {
    window.settingsStamp = 1;
    mockIPC(async (command) => {
        if (command === 'settings_read_raw') {
            window.settingsCommands.push(command);
            const modifiedMs = window.settingsStamp;
            if (window.holdNextRead) {
                window.holdNextRead = false;
                await new Promise<void>((resolve) => {
                    window.releaseRead = resolve;
                });
            }
            return { path: 'settings.json', content: JSON.stringify({ modifiedMs }), modifiedMs };
        }
        return undefined;
    });
}
createRoot(document.getElementById('root')!).render(
    <TooltipProvider>
        {editor ? (
            <EditorFixture />
        ) : (
            <SettingsModal
                isOpen
                onClose={() => {}}
            />
        )}
    </TooltipProvider>,
);
