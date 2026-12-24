import { AlertTriangle, Info } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '../../lib/utils';
import { Button } from './Button';

export interface ConfirmationBodyProps {
    message: ReactNode;
    onClose: () => void;
    onConfirm: () => void;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'primary' | 'danger';
    isLoading?: boolean;
    confirmDisabled?: boolean;
}

const actionClasses = 'min-h-[var(--zync-control-height-md)] h-auto max-w-full wrap-anywhere';

/** Share confirmation visuals while each dialog owns its portal, focus and dismissal policy. */
export function ConfirmationBody({
    message,
    onClose,
    onConfirm,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    variant = 'primary',
    isLoading,
    confirmDisabled,
}: ConfirmationBodyProps) {
    const danger = variant === 'danger';
    const Icon = danger ? AlertTriangle : Info;
    return (
        <div className="space-y-5">
            <div className="flex items-start gap-3">
                <div
                    className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-full',
                        danger
                            ? 'bg-control-danger/10 text-control-danger'
                            : 'bg-app-accent/10 text-app-accent',
                    )}
                >
                    <Icon
                        size={19}
                        aria-hidden="true"
                    />
                </div>
                <div className="min-w-0 flex-1 pt-1.5 text-sm leading-relaxed text-app-text wrap-anywhere">
                    {message}
                </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                    type="button"
                    variant="secondary"
                    onClick={onClose}
                    disabled={isLoading}
                    className={actionClasses}
                >
                    {cancelLabel}
                </Button>
                <Button
                    type="button"
                    variant={variant}
                    onClick={onConfirm}
                    isLoading={isLoading}
                    disabled={confirmDisabled}
                    className={actionClasses}
                >
                    {confirmLabel}
                </Button>
            </div>
        </div>
    );
}
