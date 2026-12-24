import { forwardRef, type TextareaHTMLAttributes, useId } from 'react';

import { cn } from '../../lib/utils.js';
import { CONTROL_LABEL_CLASSES, fieldControlClasses } from './controlStyles.js';
import { fieldDescriptionIds } from './fieldAccessibility.js';

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
    label?: string;
    error?: string;
}

/** Native multiline field; its owner controls value, validation and submission. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
    (
        {
            className,
            label,
            error,
            id,
            'aria-describedby': describedBy,
            'aria-invalid': ariaInvalid,
            ...props
        },
        ref,
    ) => {
        const generatedId = useId();
        const fieldId = id ?? generatedId;
        const errorId = `${fieldId}-error`;
        const invalid = error ? true : ariaInvalid;

        return (
            <div className="w-full space-y-1">
                {label && (
                    <label
                        htmlFor={fieldId}
                        className={CONTROL_LABEL_CLASSES}
                    >
                        {label}
                    </label>
                )}
                <textarea
                    ref={ref}
                    id={fieldId}
                    data-zync-color="control"
                    aria-invalid={invalid}
                    aria-describedby={fieldDescriptionIds(describedBy, error ? errorId : undefined)}
                    className={cn(
                        fieldControlClasses(invalid),
                        'block min-h-[var(--zync-control-height-md)] resize-y placeholder:text-app-muted',
                        className,
                    )}
                    {...props}
                />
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
Textarea.displayName = 'Textarea';
