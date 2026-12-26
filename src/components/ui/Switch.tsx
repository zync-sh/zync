import { type ButtonHTMLAttributes, forwardRef, type ReactNode, useId } from 'react';

import { cn } from '../../lib/utils.js';
import { CONTROL_BASE_CLASSES } from './controlStyles.js';
import { fieldDescriptionIds } from './fieldAccessibility.js';

export interface SwitchProps
    extends Omit<
        ButtonHTMLAttributes<HTMLButtonElement>,
        'children' | 'type' | 'role' | 'aria-checked' | 'aria-label' | 'onChange' | 'onClick'
    > {
    label: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    /** Show a clickable label/description row instead of the compact indicator. */
    showLabel?: boolean;
    description?: ReactNode;
}

/** Controlled on/off switch with native Space/Enter activation and no persistence.
 * Compact and labeled-row variants share indicator geometry and focus/disabled states.
 * The caller owns asynchronous saves; use disabled while a write is pending.
 */
export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(
    (
        {
            label,
            checked,
            onCheckedChange,
            showLabel = false,
            description,
            disabled = false,
            className,
            'aria-describedby': describedBy,
            ...props
        },
        ref,
    ) => {
        const descriptionId = useId();
        const hasDescription = showLabel && description != null;
        const descriptionIds = fieldDescriptionIds(
            describedBy,
            hasDescription ? descriptionId : undefined,
        );
        return (
            <button
                {...props}
                ref={ref}
                type="button"
                role="switch"
                aria-label={label}
                aria-checked={checked}
                aria-describedby={descriptionIds}
                disabled={disabled}
                onClick={() => {
                    if (!disabled) {
                        onCheckedChange(!checked);
                    }
                }}
                className={cn(
                    CONTROL_BASE_CLASSES,
                    'group/switch inline-flex shrink-0 cursor-pointer items-center gap-4 text-left',
                    showLabel
                        ? 'w-full justify-between px-4 py-3 enabled:hover:bg-app-surface/30 focus-visible:ring-inset'
                        : 'h-[var(--zync-control-height-sm)] min-w-11 justify-center p-0',
                    className,
                )}
            >
                {showLabel && (
                    <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-app-text">{label}</span>
                        {hasDescription && (
                            <span
                                id={descriptionId}
                                className="mt-0.5 block text-xs text-app-muted"
                            >
                                {description}
                            </span>
                        )}
                    </span>
                )}
                {/* A shared coordinate system keeps both shapes centered at fractional UI scales. */}
                <svg
                    aria-hidden="true"
                    viewBox="0 0 64 40"
                    className="block h-[var(--zync-switch-height)] w-[var(--zync-switch-width)] shrink-0"
                >
                    <rect
                        width="64"
                        height="40"
                        rx="20"
                        className={cn(
                            'transition-colors duration-150 motion-reduce:transition-none',
                            checked
                                ? 'fill-app-accent group-[:enabled:hover]/switch:fill-app-accent/90'
                                : 'fill-app-muted/65 group-[:enabled:hover]/switch:fill-app-muted/80',
                        )}
                    />
                    <circle
                        cx={checked ? 44 : 20}
                        cy="20"
                        r="14"
                        fill={
                            checked
                                ? 'var(--zync-checked-thumb, var(--zync-switch-thumb-color))'
                                : 'var(--zync-switch-thumb-color)'
                        }
                        className="origin-center [transform-box:fill-box] transition-[cx,scale] duration-200 ease-out motion-safe:group-[:enabled:active]/switch:scale-90 motion-reduce:transition-none"
                    />
                </svg>
            </button>
        );
    },
);
Switch.displayName = 'Switch';
