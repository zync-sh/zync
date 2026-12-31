import { ArrowDown, ArrowUp, Search, X } from 'lucide-react';
import { memo, type RefObject } from 'react';

import { cn } from '../../lib/utils';
import { IconButton } from '../ui/IconButton.js';

export interface TerminalSearchBarProps {
    isOpen: boolean;
    searchText: string;
    inputRef: RefObject<HTMLInputElement | null>;
    onSearchTextChange: (value: string) => void;
    onNext: () => void;
    onPrev: () => void;
    onClose: () => void;
}

/** Fit search and its actions inside a narrow terminal pane without changing keyboard routing. */
export const TerminalSearchBar = memo(function TerminalSearchBar({
    isOpen,
    searchText,
    inputRef,
    onSearchTextChange,
    onNext,
    onPrev,
    onClose,
}: TerminalSearchBarProps) {
    if (!isOpen) {
        return null;
    }

    return (
        <div
            className={cn(
                'absolute top-4 right-4 max-w-[calc(100%-2rem)] z-50 flex flex-wrap items-center gap-1 p-1 bg-app-panel backdrop-blur-xl border border-app-border rounded-lg shadow-xl transition-all duration-200 ease-out origin-top-right opacity-100 scale-100 translate-y-0',
            )}
        >
            <div className="relative flex min-w-0 flex-1 basis-48 items-center">
                <Search className="absolute left-2 w-3.5 h-3.5 text-app-muted" />
                <input
                    ref={inputRef}
                    type="text"
                    value={searchText}
                    onChange={(e) => onSearchTextChange(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            if (e.shiftKey) {
                                onPrev();
                            } else {
                                onNext();
                            }
                        }
                        if (e.key === 'Escape') {
                            onClose();
                        }
                    }}
                    placeholder="Find..."
                    className="w-48 min-w-0 max-w-full bg-transparent text-sm text-app-text placeholder:text-app-muted/50 pl-7 pr-2 py-1 focus:outline-none"
                />
            </div>

            <div className="h-4 w-[1px] shrink-0 bg-app-border mx-1" />

            <IconButton
                size="custom"
                variant="ghost"
                onClick={onPrev}
                className="shrink-0 p-1 hover:bg-app-surface rounded text-app-muted hover:text-app-text transition-colors"
                title="Previous (Shift+Enter)"
                type="button"
                label="Previous (Shift+Enter)"
                icon={
                    <>
                        <ArrowUp className="w-4 h-4" />
                    </>
                }
            />
            <IconButton
                size="custom"
                variant="ghost"
                onClick={onNext}
                className="shrink-0 p-1 hover:bg-app-surface rounded text-app-muted hover:text-app-text transition-colors"
                title="Next (Enter)"
                type="button"
                label="Next (Enter)"
                icon={
                    <>
                        <ArrowDown className="w-4 h-4" />
                    </>
                }
            />

            <IconButton
                size="custom"
                variant="ghost"
                onClick={onClose}
                className="shrink-0 p-1 hover:bg-app-danger/10 hover:text-control-danger rounded text-app-muted transition-colors ml-1"
                type="button"
                label="Close terminal search"
                icon={
                    <>
                        <X className="w-4 h-4" />
                    </>
                }
            />
        </div>
    );
});
