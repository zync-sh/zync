import * as Dialog from '@radix-ui/react-dialog';

import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { ConfirmationBody } from './ConfirmationBody';
import { DIALOG_SURFACE_CLASSES } from './surfaceStyles';

/** Show queued confirmations and let Radix release the overlay after the last dismissal. */
export function GlobalConfirmDialog() {
    const dialog = useAppStore((state) => state.confirmDialog);

    // Keep Root mounted through close so the portal cannot leave a pointer-blocking overlay.
    return (
        <Dialog.Root
            open={Boolean(dialog)}
            onOpenChange={(open) => {
                if (!open) {
                    dialog?.onCancel();
                }
            }}
        >
            <Dialog.Portal container={document.getElementById('modal-portal-root') ?? undefined}>
                <Dialog.Overlay className="absolute inset-0 z-[20000] bg-black/70 motion-safe:animate-in motion-safe:fade-in pointer-events-auto" />
                <Dialog.Content
                    className={cn(
                        DIALOG_SURFACE_CLASSES,
                        'absolute z-[20000] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
                        'w-[calc(100%-2rem)] max-w-sm max-h-[90vh] overflow-y-auto pointer-events-auto',
                        'motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150',
                    )}
                >
                    {dialog && (
                        <>
                            <Dialog.Title className="p-5 border-b border-app-border/50 text-lg font-semibold tracking-tight wrap-anywhere">
                                {dialog.title}
                            </Dialog.Title>
                            <div className="p-5">
                                <ConfirmationBody
                                    message={
                                        <Dialog.Description>{dialog.message}</Dialog.Description>
                                    }
                                    onClose={dialog.onCancel}
                                    onConfirm={dialog.onConfirm}
                                    cancelLabel={dialog.cancelText || 'Cancel'}
                                    confirmLabel={dialog.confirmText || 'Confirm'}
                                    variant={dialog.variant}
                                />
                            </div>
                        </>
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
