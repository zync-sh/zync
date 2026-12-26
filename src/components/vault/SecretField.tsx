import { Eye, EyeOff } from 'lucide-react';
import { type InputHTMLAttributes, useId } from 'react';

import { IconButton } from '../ui/IconButton.js';
import { Input } from '../ui/Input';

interface SecretFieldProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    showSecret: boolean;
    onToggleShow: () => void;
    placeholder?: string;
    autoFocus?: boolean;
    autoComplete?: InputHTMLAttributes<HTMLInputElement>['autoComplete'];
}

export function SecretField({
    label,
    value,
    onChange,
    showSecret,
    onToggleShow,
    placeholder,
    autoFocus,
    autoComplete,
}: SecretFieldProps) {
    const inputId = useId();
    return (
        <Input
            id={inputId}
            label={label}
            type={showSecret ? 'text' : 'password'}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoFocus={autoFocus}
            autoComplete={autoComplete}
            placeholder={placeholder}
            rightElement={
                <IconButton
                    size="custom"
                    variant="ghost"
                    type="button"
                    onClick={onToggleShow}
                    aria-pressed={showSecret}
                    className="p-1.5 -m-1.5 rounded text-app-muted hover:text-app-text transition-colors"
                    label={showSecret ? `Hide ${label}` : `Show ${label}`}
                    icon={<>{showSecret ? <EyeOff size={18} /> : <Eye size={18} />}</>}
                />
            }
        />
    );
}
