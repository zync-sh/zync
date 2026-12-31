import { useId } from 'react';

interface RememberGoogleUnlockProps {
    checked: boolean;
    onChange: (remember: boolean) => void;
    disabled?: boolean;
    ttlSecs?: number;
}

/** Explain the existing expiry while making persistent device unlock an explicit choice. */
export function RememberGoogleUnlock({
    checked,
    onChange,
    disabled,
    ttlSecs = 43200,
}: RememberGoogleUnlockProps) {
    const descriptionId = useId();
    const hours = ttlSecs / 3600;
    const duration = Number.isInteger(hours)
        ? `${hours} hours`
        : `${Math.ceil(ttlSecs / 60)} minutes`;
    return (
        <div className="space-y-1 text-xs">
            <label className="flex items-center gap-2 text-app-text">
                <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => onChange(event.target.checked)}
                    disabled={disabled}
                    aria-describedby={descriptionId}
                    className="accent-app-accent"
                />
                Remember unlock on this device
            </label>
            <p
                id={descriptionId}
                className="text-app-muted"
            >
                Remembered access lasts up to {duration}. Without this option, closing Zync clears
                unlock access.
            </p>
        </div>
    );
}
