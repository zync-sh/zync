import { ConfirmationBody, type ConfirmationBodyProps } from './ConfirmationBody';
import { Modal } from './Modal';

interface ConfirmModalProps extends ConfirmationBodyProps {
    isOpen: boolean;
    title: string;
}

/** Render a draggable confirmation with optional rich text, validation and a pending action. */
export function ConfirmModal({ isOpen, title, ...body }: ConfirmModalProps) {
    return (
        <Modal
            isOpen={isOpen}
            onClose={body.onClose}
            title={title}
            width="max-w-sm"
            contentClassName="p-5"
        >
            <ConfirmationBody {...body} />
        </Modal>
    );
}
