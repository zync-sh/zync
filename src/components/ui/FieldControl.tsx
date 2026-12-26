import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';

import { cn } from '../../lib/utils.js';
import { fieldControlClasses } from './controlStyles.js';

/** Native field surface for compact layouts whose labels and validation are owned by the parent. */
export const InputControl = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
    ({ className, 'aria-invalid': invalid, ...props }, ref) => (
        <input
            {...props}
            ref={ref}
            data-zync-color="control"
            aria-invalid={invalid}
            className={cn(fieldControlClasses(invalid), 'placeholder:text-app-muted', className)}
        />
    ),
);
InputControl.displayName = 'InputControl';

/** Native multiline surface retaining parent-owned resizing, labeling and validation. */
export const TextareaControl = forwardRef<
    HTMLTextAreaElement,
    TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, 'aria-invalid': invalid, ...props }, ref) => (
    <textarea
        {...props}
        ref={ref}
        data-zync-color="control"
        aria-invalid={invalid}
        className={cn(fieldControlClasses(invalid), 'placeholder:text-app-muted', className)}
    />
));
TextareaControl.displayName = 'TextareaControl';
