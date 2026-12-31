import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { IconButton } from './IconButton';
import { Tooltip } from './Tooltip';
import { TopbarDropdown } from './TopbarDropdown';

const HELP_TEXT_CLASS = 'text-[color:var(--zync-help-foreground,var(--color-app-text))]';

/** Reuse the shared information icon/tooltip, with a persistent explanation for click, touch and keyboard activation.
 * Open-help markers let the existing dialog Escape guard defer to this layer.
 */
export function InfoButton({ label, content }: { label: string; content: string }) {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const contentId = useId();

    useEffect(() => {
        if (!open) {
            return;
        }
        /** Dismiss without moving focus away from the reader's next action. */
        const dismissOutside = (event: Event) => {
            if (
                event.target instanceof Node &&
                !trigger.current?.contains(event.target) &&
                !document.getElementById(contentId)?.contains(event.target)
            ) {
                setOpen(false);
            }
        };
        /** The information layer owns Escape before any enclosing dialog. */
        const dismissOnEscape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) {
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            setOpen(false);
            trigger.current?.focus({ preventScroll: true });
        };
        document.addEventListener('pointerdown', dismissOutside);
        document.addEventListener('focusin', dismissOutside);
        document.addEventListener('keydown', dismissOnEscape, true);
        return () => {
            document.removeEventListener('pointerdown', dismissOutside);
            document.removeEventListener('focusin', dismissOutside);
            document.removeEventListener('keydown', dismissOnEscape, true);
        };
    }, [open, contentId]);

    return (
        <>
            <Tooltip
                content={content}
                disabled={open}
                contentClassName={`max-w-xs whitespace-normal leading-relaxed ${HELP_TEXT_CLASS}`}
            >
                <IconButton
                    ref={trigger}
                    label={label}
                    icon={<Info size={14} />}
                    aria-expanded={open}
                    aria-controls={open ? contentId : undefined}
                    onClick={() => setOpen((value) => !value)}
                />
            </Tooltip>
            {open && (
                <TopbarDropdown
                    anchor={trigger.current}
                    widthClass="w-80 max-w-[calc(100vw-16px)]"
                    className={`p-3 text-xs leading-relaxed ${HELP_TEXT_CLASS}`}
                    id={contentId}
                    role="region"
                    aria-label={label}
                    data-zync-tooltip=""
                    data-state="instant-open"
                >
                    {content}
                </TopbarDropdown>
            )}
        </>
    );
}
