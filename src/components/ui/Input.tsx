import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';

import { cn } from '../../lib/utils.js';
import { CONTROL_LABEL_CLASSES, fieldControlClasses } from './controlStyles.js';
import { fieldDescriptionIds } from './fieldAccessibility.js';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
    label?: string;
    error?: string;
    rightElement?: ReactNode;
}

/** Native input with shared control styling and associated label/error descriptions. */
export const Input = forwardRef<HTMLInputElement, InputProps>(
    (
        {
            className,
            label,
            error,
            rightElement,
            id,
            'aria-describedby': describedBy,
            'aria-invalid': ariaInvalid,
            ...props
        },
        ref,
    ) => {
        const generatedId = useId();
        const inputId = id ?? generatedId;
        const isNumber = props.type === 'number';
        const errorId = `${inputId}-error`;
        const invalid = error ? true : ariaInvalid;
        const descriptionIds = fieldDescriptionIds(describedBy, error ? errorId : undefined);

        return (
            <div className="space-y-1 w-full">
                {label && (
                    <label
                        htmlFor={inputId}
                        className={CONTROL_LABEL_CLASSES}
                    >
                        {label}
                    </label>
                )}
                <div className="relative">
                    <input
                        ref={ref}
                        id={inputId}
                        data-zync-color="control"
                        aria-invalid={invalid}
                        aria-describedby={descriptionIds}
                        className={cn(
                            fieldControlClasses(invalid),
                            'flex h-[var(--zync-control-height-md)] placeholder:text-app-muted',
                            '[&::-ms-reveal]:hidden [&::-ms-clear]:hidden',
                            isNumber &&
                                '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none',
                            rightElement && 'pr-9',
                            className,
                        )}
                        {...props}
                    />
                    {rightElement && (
                        <div className="absolute inset-y-0 right-0 flex items-center pr-2.5">
                            {rightElement}
                        </div>
                    )}
                </div>
                {error && (
                    <span
                        id={errorId}
                        className="text-xs text-control-danger"
                    >
                        {error}
                    </span>
                )}
            </div>
        );
    },
);
Input.displayName = 'Input';
