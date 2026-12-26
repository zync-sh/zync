import { Command, defaultFilter } from 'cmdk';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { cn } from '../../lib/utils';
import { CONTROL_LABEL_CLASSES, fieldControlClasses } from './controlStyles';
import { MENU_ITEM_CLASSES, POPUP_SURFACE_CLASSES } from './surfaceStyles';
import { WINDOW_ROWS_ABOVE } from './WindowedRows';
import { WindowedSelect } from './WindowedSelect';
import { ZPortal } from './ZPortal';

export interface SelectOption {
    value: string;
    label: string;
    description?: string;
    disabled?: boolean;
    icon?: React.ReactNode;
}

interface SelectProps {
    id?: string;
    ariaLabel?: string;
    ariaDescribedBy?: string;
    /** Pair an external validation message with the same invalid state as a text field. */
    ariaInvalid?: boolean;
    title?: string;
    value?: string;
    onChange: (value: string) => void;
    options: SelectOption[];
    placeholder?: string;
    autoFocus?: boolean;
    disabled?: boolean;
    className?: string;
    label?: string;
    showSearch?: boolean;
    triggerClassName?: string;
    showCheck?: boolean;
    itemClassName?: string;
    portal?: boolean;
}

interface BoundsRect {
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
}

interface DropdownCoords {
    top: number;
    bottom: number;
    left: number;
    width: number;
    maxHeight: number;
    openUpward: boolean;
}

const EDGE_MARGIN = 8;
const DROPDOWN_GAP = 6;
const MIN_PANEL_HEIGHT = 140;
const MAX_PANEL_HEIGHT = 280;
const MIN_LIST_HEIGHT = 120;
const SEARCH_HEADER_HEIGHT = 44;
const LIST_PADDING = 8;

const createDefaultBounds = (): BoundsRect => ({
    top: EDGE_MARGIN,
    left: EDGE_MARGIN,
    right: window.innerWidth - EDGE_MARGIN,
    bottom: window.innerHeight - EDGE_MARGIN,
    width: window.innerWidth - EDGE_MARGIN * 2,
});

const calculateDropdownCoords = (
    trigger: HTMLElement,
    /** When true (portal menus), escape modal overflow and use the viewport. */
    useViewportBounds = false,
): DropdownCoords => {
    const triggerRect = trigger.getBoundingClientRect();
    const modalSurface = useViewportBounds
        ? null
        : (trigger.closest('[data-zync-modal-surface]') as HTMLElement | null);
    const bounds: BoundsRect = modalSurface
        ? {
              top: modalSurface.getBoundingClientRect().top,
              left: modalSurface.getBoundingClientRect().left,
              right: modalSurface.getBoundingClientRect().right,
              bottom: modalSurface.getBoundingClientRect().bottom,
              width: modalSurface.getBoundingClientRect().width,
          }
        : createDefaultBounds();

    const availableBelow = Math.max(0, bounds.bottom - triggerRect.bottom - DROPDOWN_GAP);
    const availableAbove = Math.max(0, triggerRect.top - bounds.top - DROPDOWN_GAP);
    const openUpward = availableBelow < MIN_PANEL_HEIGHT && availableAbove > availableBelow;

    return {
        top: triggerRect.bottom + DROPDOWN_GAP,
        // Anchor the real popup's bottom, not an estimated maximum-height box.
        // Short or filtered menus must stay next to the trigger when opening up.
        bottom: window.innerHeight - triggerRect.top + DROPDOWN_GAP,
        left: Math.max(bounds.left + DROPDOWN_GAP, triggerRect.left),
        width: Math.min(triggerRect.width, bounds.width - DROPDOWN_GAP * 2),
        maxHeight: Math.min(openUpward ? availableAbove : availableBelow, MAX_PANEL_HEIGHT),
        openUpward,
    };
};

/** Theme-aware selector; inline/portal placement and local keyboard ownership stay with the control. */
export function Select({
    id,
    ariaLabel,
    ariaDescribedBy,
    ariaInvalid,
    title,
    value,
    onChange,
    options,
    placeholder = 'Select...',
    autoFocus,
    disabled,
    className,
    label,
    showSearch = true,
    triggerClassName,
    showCheck = true,
    itemClassName,
    portal = false,
}: SelectProps) {
    const internalId = useId();
    const reduceMotion = useReducedMotion();
    const dropdownId = `select-dropdown-${internalId}`;
    const triggerId = id ?? `select-trigger-${internalId}`;
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const commandRef = useRef<HTMLDivElement>(null);
    const [coords, setCoords] = useState<DropdownCoords>({
        top: 0,
        bottom: 0,
        left: 0,
        width: 0,
        maxHeight: MIN_LIST_HEIGHT,
        openUpward: false,
    });

    const large = options.length > WINDOW_ROWS_ABOVE;
    const selectedOption = useMemo(
        () => options.find((opt) => opt.value === value),
        [options, value],
    );

    useLayoutEffect(() => {
        if (!(isOpen && portal && triggerRef.current)) {
            return;
        }

        setCoords(calculateDropdownCoords(triggerRef.current, true));
    }, [isOpen, portal]);

    useLayoutEffect(() => {
        if (isOpen && !showSearch) {
            commandRef.current?.focus();
        }
    }, [isOpen, showSearch, large]);

    useEffect(() => {
        const handleEscClose = (event: KeyboardEvent) => {
            if (!isOpen) {
                return;
            }
            if (event.key !== 'Escape') {
                return;
            }
            if (event.isComposing) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            setIsOpen(false);
            triggerRef.current?.focus();
        };

        const handleClickOutside = (event: MouseEvent) => {
            // Check if click is inside the portal content (we can't easily ref the portal content from here without state/ref forwarding,
            // but the containerRef only covers the trigger if portal is used)
            // Actually, we can check if the target is NOT inside the containerRef AND NOT inside the portal.
            // But checking 'portal' is hard.
            // A common trick is to use a large transparent overlay or check specific classes.
            // Or we can rely on Command to handle some of it?

            // For now, simple check: if it's in container, don't close.
            // Using a specific ID or class for portal content might help.
            if (containerRef.current && containerRef.current.contains(event.target as Node)) {
                return;
            }

            // If click is on the portal dropdown itself
            const dropdown = document.getElementById(dropdownId);
            if (dropdown && dropdown.contains(event.target as Node)) {
                return;
            }

            setIsOpen(false);
        };

        if (isOpen) {
            window.addEventListener('keydown', handleEscClose, { capture: true });
            document.addEventListener('mousedown', handleClickOutside);
            let updateCoords: ((event: Event) => void) | null = null;
            if (portal && triggerRef.current) {
                updateCoords = (event) => {
                    if (
                        event.target instanceof Node &&
                        document.getElementById(dropdownId)?.contains(event.target)
                    ) {
                        return;
                    }
                    if (!triggerRef.current) {
                        return;
                    }
                    setCoords(calculateDropdownCoords(triggerRef.current, true));
                };
                window.addEventListener('resize', updateCoords);
                window.addEventListener('scroll', updateCoords, true);
            }
            return () => {
                window.removeEventListener('keydown', handleEscClose, { capture: true });
                document.removeEventListener('mousedown', handleClickOutside);
                if (updateCoords) {
                    window.removeEventListener('resize', updateCoords);
                    window.removeEventListener('scroll', updateCoords, true);
                }
            };
        }

        return undefined;
    }, [isOpen, portal, dropdownId]);

    const maxHeight = portal
        ? Math.max(
              0,
              coords.maxHeight - (showSearch ? SEARCH_HEADER_HEIGHT + LIST_PADDING : LIST_PADDING),
          )
        : undefined;

    /** Share selection and focus restoration across both list sizes. */
    function selectOption(option: SelectOption) {
        setIsOpen(false);
        triggerRef.current?.focus();
        onChange(option.value);
    }

    /** Preserve the same menu theme and disabled treatment for every option. */
    function optionClass(option: SelectOption) {
        return cn(
            MENU_ITEM_CLASSES,
            'cursor-pointer select-none group/item mb-0.5 last:mb-0 aria-selected:bg-app-accent/10',
            value === option.value
                ? 'bg-app-accent/15 font-semibold aria-selected:bg-app-accent/20'
                : 'hover:bg-app-surface',
            option.disabled && 'cursor-not-allowed text-control-disabled',
            itemClassName,
        );
    }

    /** Render the icon, text and committed selection separately from keyboard highlighting. */
    function renderContent(option: SelectOption) {
        return (
            <>
                {option.icon && (
                    <div
                        className={cn(
                            'flex-none shrink-0',
                            value !== option.value && 'text-app-muted',
                        )}
                    >
                        {option.icon}
                    </div>
                )}
                <div className="flex-1 overflow-hidden">
                    <div className="truncate leading-snug font-medium">{option.label}</div>
                    {option.description && (
                        <div className="text-xs text-app-muted truncate mt-0.5">
                            {option.description}
                        </div>
                    )}
                </div>
                {showCheck && value === option.value && (
                    <span
                        className="flex-none"
                        aria-hidden="true"
                    >
                        <Check className="w-3.5 h-3.5 text-current" />
                    </span>
                )}
            </>
        );
    }

    const dropdownContent = isOpen && (
        <motion.div
            id={dropdownId}
            data-zync-select-open="true"
            data-zync-shortcuts="local"
            initial={
                reduceMotion ? false : { opacity: 0, y: coords.openUpward ? -2 : 2, scale: 0.995 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{
                opacity: 0,
                y: reduceMotion ? 0 : coords.openUpward ? -2 : 2,
                scale: reduceMotion ? 1 : 0.995,
            }}
            transition={{ duration: reduceMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
            style={
                portal
                    ? {
                          position: 'fixed',
                          top: coords.openUpward ? undefined : coords.top,
                          bottom: coords.openUpward ? coords.bottom : undefined,
                          left: coords.left || 0,
                          width: coords.width > 0 ? coords.width : 'auto',
                          minWidth: '160px',
                          maxHeight: `${coords.maxHeight}px`,
                          zIndex: 10050,
                      }
                    : undefined
            }
            className={cn(
                !portal && 'absolute z-[110] w-full mt-1.5',
                POPUP_SURFACE_CLASSES,
                'overflow-hidden',
            )}
        >
            {large ? (
                <WindowedSelect
                    id={dropdownId}
                    label={label ?? ariaLabel ?? 'options'}
                    options={options}
                    selected={selectedOption}
                    showSearch={showSearch}
                    commandRef={commandRef}
                    maxHeight={maxHeight}
                    onSelect={selectOption}
                    renderContent={renderContent}
                    optionClass={optionClass}
                />
            ) : (
                <Command
                    ref={commandRef}
                    defaultValue={selectedOption ? `option:${selectedOption.value}` : undefined}
                    filter={(_value, search, keywords) => defaultFilter('', search, keywords)}
                    loop
                    className="flex flex-col w-full bg-transparent"
                >
                    {showSearch && (
                        <div
                            className="flex items-center border-b border-app-border px-3"
                            cmdk-input-wrapper=""
                        >
                            <Search
                                aria-hidden="true"
                                className="w-3.5 h-3.5 text-app-muted"
                            />
                            <Command.Input
                                autoFocus
                                placeholder="Filter..."
                                aria-label={`Filter ${label ?? ariaLabel ?? 'options'}`}
                                className="w-full h-10 bg-transparent text-[length:var(--zync-control-font-size)] text-app-text outline-none px-2.5 placeholder:text-app-muted"
                            />
                        </div>
                    )}
                    <Command.List
                        className="max-h-40 overflow-y-auto custom-scrollbar p-1 scroll-smooth motion-reduce:scroll-auto"
                        style={{ maxHeight }}
                    >
                        <Command.Empty className="py-4 text-center text-xs text-app-muted">
                            No matches
                        </Command.Empty>

                        {options.map((option) => (
                            <Command.Item
                                key={option.value}
                                value={`option:${option.value}`}
                                keywords={[option.label, option.description ?? '']}
                                disabled={option.disabled}
                                onSelect={() => selectOption(option)}
                                className={optionClass(option)}
                            >
                                {renderContent(option)}
                            </Command.Item>
                        ))}
                    </Command.List>
                </Command>
            )}
        </motion.div>
    );

    return (
        <div
            className={cn('relative w-full', className)}
            ref={containerRef}
        >
            {label && (
                <label
                    htmlFor={triggerId}
                    className={cn(CONTROL_LABEL_CLASSES, 'mb-1')}
                >
                    {label}
                </label>
            )}
            <button
                ref={triggerRef}
                id={triggerId}
                data-zync-color="control"
                type="button"
                autoFocus={autoFocus}
                role={ariaLabel ? 'combobox' : undefined}
                aria-label={ariaLabel}
                aria-describedby={ariaDescribedBy}
                aria-invalid={ariaInvalid}
                aria-expanded={isOpen}
                aria-controls={isOpen ? (large ? dropdownId + '-list' : dropdownId) : undefined}
                aria-haspopup="listbox"
                title={title}
                onClick={() => !disabled && setIsOpen(!isOpen)}
                onKeyDown={(event) => {
                    if (
                        !disabled &&
                        !event.nativeEvent.isComposing &&
                        (event.key === 'ArrowDown' || event.key === 'ArrowUp')
                    ) {
                        event.preventDefault();
                        setIsOpen(true);
                    }
                }}
                className={cn(
                    fieldControlClasses(ariaInvalid, isOpen),
                    'h-[var(--zync-control-height-md)] flex items-center justify-between group',
                    !disabled && 'cursor-pointer',
                    triggerClassName,
                )}
                disabled={disabled}
            >
                <div className="flex-1 flex items-center gap-2 overflow-hidden text-left min-w-0">
                    {selectedOption?.icon && (
                        <div className="flex-none shrink-0">
                            {/* Keep badge/image colors fully visible on the closed trigger */}
                            {selectedOption.icon}
                        </div>
                    )}
                    <span className={cn('truncate', !selectedOption && 'text-app-muted')}>
                        {selectedOption ? selectedOption.label : placeholder}
                    </span>
                </div>
                <ChevronDown
                    aria-hidden="true"
                    className={cn(
                        'w-3.5 h-3.5 shrink-0 text-app-muted transition-transform duration-150 motion-reduce:transition-none ml-1.5',
                        isOpen && 'rotate-180',
                    )}
                />
            </button>

            {portal ? (
                <ZPortal>
                    <AnimatePresence mode="wait">{dropdownContent}</AnimatePresence>
                </ZPortal>
            ) : (
                <AnimatePresence mode="wait">{dropdownContent}</AnimatePresence>
            )}
        </div>
    );
}
