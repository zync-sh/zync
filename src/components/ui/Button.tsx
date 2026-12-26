import { Loader2 } from 'lucide-react';
import { ButtonHTMLAttributes, forwardRef } from 'react';

import { cn } from '../../lib/utils.js';
import { CONTROL_BASE_CLASSES } from './controlStyles.js';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    /** Custom geometry lets compact chrome retain its existing dimensions. */
    size?: 'sm' | 'md' | 'lg' | 'icon' | 'custom';
    isLoading?: boolean;
}

const variants = {
    primary: 'bg-app-accent hover:bg-control-primary-hover text-control-on-primary',
    secondary: 'bg-app-surface hover:bg-app-border/50 text-app-text border border-app-border',
    ghost: 'hover:bg-app-surface text-app-muted hover:text-app-text',
    danger: 'bg-app-danger/10 hover:bg-app-danger/15 text-control-danger border border-control-danger/50 focus-visible:ring-control-danger',
};

const sizes = {
    custom: '',
    sm: 'h-[var(--zync-control-height-sm)] px-3 text-xs',
    md: 'h-[var(--zync-control-height-md)] px-4 py-2',
    lg: 'h-[var(--zync-control-height-lg)] px-6 text-lg',
    icon: 'h-[var(--zync-control-height-icon)] w-[var(--zync-control-height-icon)] p-0',
};

/** Theme-aware action control. Native button type and caller overrides are preserved. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
    (
        {
            className,
            variant = 'primary',
            size = 'md',
            isLoading,
            children,
            disabled,
            'aria-busy': ariaBusy,
            ...props
        },
        ref,
    ) => {
        return (
            <button
                ref={ref}
                data-zync-color={variant === 'secondary' ? 'control' : undefined}
                disabled={disabled || isLoading}
                aria-busy={isLoading || ariaBusy}
                className={cn(
                    CONTROL_BASE_CLASSES,
                    'inline-flex cursor-pointer items-center justify-center font-medium disabled:pointer-events-none',
                    variants[variant],
                    sizes[size],
                    className,
                )}
                {...props}
            >
                {isLoading && (
                    <Loader2
                        aria-hidden="true"
                        className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
                    />
                )}
                {children}
            </button>
        );
    },
);
Button.displayName = 'Button';
