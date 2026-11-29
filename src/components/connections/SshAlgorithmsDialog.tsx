import { useState } from 'react';

import {
    LEGACY_SSH_ALGORITHMS,
    type LegacyAlgorithm,
} from '../../features/connections/domain/types';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

const CATEGORIES = [
    { id: 'key exchange', label: 'Key exchange' },
    { id: 'server host key', label: 'Server host keys' },
    { id: 'cipher', label: 'Ciphers' },
    { id: 'MAC', label: 'MACs' },
    { id: 'compression', label: 'Compression' },
] as const;
const ALGORITHMS = Object.keys(LEGACY_SSH_ALGORITHMS) as LegacyAlgorithm[];

interface SshAlgorithmsDialogProps {
    value?: LegacyAlgorithm[];
    onApply: (algorithms: LegacyAlgorithm[]) => void;
    onClose: () => void;
}

/** Stage optional algorithms for the host editor without writing device settings. */
export function SshAlgorithmsDialog({ value, onApply, onClose }: SshAlgorithmsDialogProps) {
    const [selected, setSelected] = useState<LegacyAlgorithm[]>(value ?? []);
    const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('key exchange');
    const [query, setQuery] = useState('');
    const filter = query.trim().toLowerCase();
    const matches = ALGORITHMS.filter((algorithm) =>
        filter ? algorithm.includes(filter) : LEGACY_SSH_ALGORITHMS[algorithm] === category,
    );
    const changed =
        selected.length !== (value?.length ?? 0) ||
        selected.some((algorithm) => !value?.includes(algorithm));

    return (
        <Modal
            isOpen
            onClose={onClose}
            title="SSH algorithms"
            subtitle="For this host on this device"
            width="max-w-lg"
            contentClassName="space-y-4"
        >
            <p className="text-xs text-app-muted">
                Zync prefers its defaults. Legacy options weaken SSH security. Enable only the
                algorithms this host requires.
            </p>
            <Input
                label="Find a legacy algorithm"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
            />
            <div
                role="group"
                aria-label="Algorithm category"
                className="flex flex-wrap gap-1"
            >
                {CATEGORIES.map(({ id, label }) => (
                    <Button
                        key={id}
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-pressed={category === id && !filter}
                        className={cn(category === id && !filter && 'bg-app-surface text-app-text')}
                        onClick={() => {
                            setQuery('');
                            setCategory(id);
                        }}
                    >
                        {label}
                    </Button>
                ))}
            </div>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-app-border">
                {matches.map((algorithm) => (
                    <label
                        key={algorithm}
                        className="flex items-center gap-2 border-b border-app-border px-3 py-2.5 last:border-b-0 hover:bg-app-surface/50"
                    >
                        <input
                            type="checkbox"
                            checked={selected.includes(algorithm)}
                            onChange={(event) => {
                                const checked = event.target.checked;
                                setSelected((current) =>
                                    checked
                                        ? [...current, algorithm]
                                        : current.filter((item) => item !== algorithm),
                                );
                            }}
                            className="accent-app-accent"
                        />
                        <span className="min-w-0 flex-1 break-all font-mono text-xs">
                            {algorithm}
                        </span>
                        <span
                            aria-hidden="true"
                            className="text-xs text-app-muted"
                        >
                            Legacy
                        </span>
                    </label>
                ))}
                {matches.length === 0 && (
                    <p className="px-3 py-3 text-xs text-app-muted">
                        {filter
                            ? 'No matching legacy algorithms.'
                            : 'Compression uses Zync’s defaults.'}
                    </p>
                )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={selected.length === 0}
                    onClick={() => setSelected([])}
                >
                    Use defaults
                </Button>
                <div className="flex gap-2">
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={onClose}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        disabled={!changed}
                        onClick={() => onApply(selected)}
                    >
                        Apply
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
