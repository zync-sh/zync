import { Provider as TooltipProvider } from '@radix-ui/react-tooltip';
import { createRoot } from 'react-dom/client';

import { SettingsModal } from '../../src/components/settings/SettingsModal';
import '../../src/index.css';

declare global {
    interface Window {
        settingsCommands: string[];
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

createRoot(document.getElementById('root')!).render(
    <TooltipProvider>
        <SettingsModal
            isOpen
            onClose={() => {}}
        />
    </TooltipProvider>,
);
