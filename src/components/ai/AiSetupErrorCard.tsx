import { AlertCircle, Settings } from 'lucide-react';

import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/Button.js';
import { friendlyAiError } from './aiSetupErrors';
import type { ProviderValue } from './providerCatalog';

interface AiSetupErrorCardProps {
    message: string;
    provider?: ProviderValue;
    className?: string;
}

/**
 * Chat-inline setup / auth error with optional one-click open to Settings → AI.
 */
export function AiSetupErrorCard({ message, provider, className }: AiSetupErrorCardProps) {
    const openSettings = useAppStore((s) => s.openSettings);
    const settingsProvider = useAppStore((s) => s.settings.ai?.provider) as
        | ProviderValue
        | undefined;
    const resolvedProvider = provider ?? settingsProvider;
    const { text, showSettingsCta } = friendlyAiError(message, resolvedProvider);

    return (
        <div
            className={
                className ??
                'flex flex-col gap-2 p-2.5 rounded-lg bg-amber-500/8 border border-amber-500/20 text-app-warning'
            }
        >
            <div className="flex items-start gap-2">
                <AlertCircle
                    size={12}
                    className="shrink-0 mt-0.5 text-app-warning"
                />
                <p className="text-[length:var(--zync-ai-font-small)] leading-relaxed text-app-warning">
                    {text}
                </p>
            </div>
            {showSettingsCta && (
                <Button
                    size="custom"
                    variant="ghost"
                    type="button"
                    onClick={() => openSettings('ai')}
                    className="self-start ml-5 inline-flex items-center gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[length:var(--zync-ai-font-small)] font-semibold text-app-warning hover:bg-amber-500/20 transition-colors"
                >
                    <Settings size={11} />
                    Open Settings → AI
                </Button>
            )}
        </div>
    );
}
