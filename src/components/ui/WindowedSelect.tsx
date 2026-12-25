import { defaultFilter } from 'cmdk';
import { Search } from 'lucide-react';
import {
    type KeyboardEvent,
    type ReactNode,
    type RefObject,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import type { SelectOption } from './Select';
import { WindowedRows } from './WindowedRows';

interface WindowedSelectProps {
    id: string;
    label: string;
    options: SelectOption[];
    selected?: SelectOption;
    showSearch: boolean;
    maxHeight?: number;
    commandRef: RefObject<HTMLDivElement | null>;
    onSelect: (option: SelectOption) => void;
    renderContent: (option: SelectOption) => ReactNode;
    optionClass: (option: SelectOption) => string;
}

/** Preserve cmdk's label and description ranking without requiring every option in the DOM. */
function rankedOptions(options: SelectOption[], query: string) {
    if (!query) {
        return options;
    }
    return options
        .map((option) => ({
            option,
            score: defaultFilter('', query, [
                option.label.trim(),
                option.description?.trim() ?? '',
            ]),
        }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.option);
}

/** Keep keyboard selection in the complete result set, independent of the mounted window. */
export function WindowedSelect({
    id,
    label,
    options,
    selected,
    showSearch,
    maxHeight,
    commandRef,
    onSelect,
    renderContent,
    optionClass,
}: WindowedSelectProps) {
    const [query, setQuery] = useState('');
    const matches = useMemo(() => rankedOptions(options, query), [options, query]);
    const keys = useMemo(() => matches.map((option) => option.value), [matches]);
    const [highlight, setHighlight] = useState(selected?.value);
    const reveal = useRef(true);
    const current = useRef<HTMLDivElement>(null);
    const index = highlight === undefined ? -1 : keys.indexOf(highlight);
    const active =
        index >= 0 && !matches[index].disabled
            ? index
            : matches.findIndex((option) => !option.disabled);
    const listId = id + '-list';
    const activeId = active < 0 ? undefined : listId + '-' + active;

    useLayoutEffect(() => {
        if (reveal.current) {
            current.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }
    }, [active, matches]);

    /** Loop past disabled options, including when the current result is offscreen. */
    function handleKey(event: KeyboardEvent<HTMLDivElement>) {
        if (event.nativeEvent.isComposing || active < 0) {
            return;
        }
        let key = event.key;
        // Match cmdk's first/last enabled option shortcuts on macOS.
        if (event.metaKey && (key === 'ArrowDown' || key === 'ArrowUp')) {
            key = key === 'ArrowDown' ? 'End' : 'Home';
        }
        if (key === 'Enter') {
            event.preventDefault();
            onSelect(matches[active]);
            return;
        }
        const down = key === 'ArrowDown' || (event.ctrlKey && (key === 'n' || key === 'j'));
        const up = key === 'ArrowUp' || (event.ctrlKey && (key === 'p' || key === 'k'));
        if (!(down || up || key === 'Home' || key === 'End')) {
            return;
        }
        event.preventDefault();
        const step = down || key === 'Home' ? 1 : -1;
        let next = key === 'Home' ? -1 : key === 'End' ? 0 : active;
        do {
            next = (next + step + matches.length) % matches.length;
        } while (matches[next].disabled);
        reveal.current = true;
        setHighlight(matches[next].value);
        if (next === active) {
            current.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }
    }

    /** Expose full-set positions while keeping the selected descendant mounted. */
    function renderRow(i: number) {
        const option = matches[i];
        return (
            <div className="pb-0.5">
                <div
                    role="option"
                    id={listId + '-' + i}
                    ref={i === active ? current : undefined}
                    aria-selected={i === active}
                    aria-disabled={option.disabled}
                    aria-posinset={i + 1}
                    aria-setsize={matches.length}
                    className={optionClass(option)}
                    onPointerMove={() => {
                        if (!option.disabled && i !== active) {
                            reveal.current = false;
                            setHighlight(option.value);
                        }
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                        if (!option.disabled) {
                            onSelect(option);
                        }
                    }}
                >
                    {renderContent(option)}
                </div>
            </div>
        );
    }

    return (
        <div
            onKeyDown={handleKey}
            className="flex flex-col w-full bg-transparent"
        >
            {showSearch && (
                <div className="flex items-center border-b border-app-border px-3">
                    <Search
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-app-muted"
                    />
                    <input
                        autoFocus
                        role="combobox"
                        aria-expanded="true"
                        aria-controls={listId}
                        aria-activedescendant={activeId}
                        aria-autocomplete="list"
                        aria-label={'Filter ' + label}
                        placeholder="Filter..."
                        value={query}
                        onChange={(event) => {
                            reveal.current = true;
                            setHighlight(undefined);
                            setQuery(event.currentTarget.value);
                            if (commandRef.current) {
                                commandRef.current.scrollTop = 0;
                            }
                        }}
                        className="w-full h-10 bg-transparent text-[length:var(--zync-control-font-size)] text-app-text outline-none px-2.5 placeholder:text-app-muted"
                    />
                </div>
            )}
            <div
                ref={commandRef}
                id={listId}
                role="listbox"
                aria-label={label}
                aria-activedescendant={showSearch ? undefined : activeId}
                tabIndex={showSearch ? -1 : 0}
                className="max-h-40 overflow-y-auto custom-scrollbar p-1 outline-none"
                style={{ maxHeight }}
            >
                {matches.length ? (
                    <WindowedRows
                        keys={keys}
                        estimate={38}
                        active={active}
                        renderRow={renderRow}
                    />
                ) : (
                    <div
                        role="status"
                        className="py-4 text-center text-xs text-app-muted"
                    >
                        No matches
                    </div>
                )}
            </div>
        </div>
    );
}
