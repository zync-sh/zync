import { AlertTriangle, Check, Info as InfoIcon, XCircle } from 'lucide-react';

import { cn } from '../../lib/utils';
import type { ToastType } from '../../store/toastSlice';

/** Map a notification type to its status icon and semantic foreground. */
export function toastTypeIcon(type: ToastType, className = 'w-4 h-4 shrink-0') {
    if (type === 'success') {
        return <Check className={cn(className, 'text-app-success')} />;
    }
    if (type === 'error') {
        return <XCircle className={cn(className, 'text-app-danger')} />;
    }
    if (type === 'warning') {
        return <AlertTriangle className={cn(className, 'text-app-warning')} />;
    }
    return <InfoIcon className={cn(className, 'text-app-accent')} />;
}

/** Map the notification type to its leading border color. */
export function toastAccentClass(type: ToastType): string {
    if (type === 'success') {
        return 'border-l-app-success';
    }
    if (type === 'error') {
        return 'border-l-app-danger';
    }
    if (type === 'warning') {
        return 'border-l-app-warning';
    }
    return 'border-l-app-accent';
}
