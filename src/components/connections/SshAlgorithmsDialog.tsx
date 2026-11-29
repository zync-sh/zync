import { useEffect, useState } from 'react';

import { legacySelectionCategory } from '../../features/connections/application/legacySshAlgorithms';
import type {
    SshAlgorithmCatalogCategory,
    SshAlgorithmSelection,
} from '../../features/connections/domain/sshAlgorithmSelection';
import {
    LEGACY_SSH_ALGORITHMS,
    type LegacyAlgorithm,
} from '../../features/connections/domain/types';
import { getSshAlgorithmCatalogIpc } from '../../features/connections/infrastructure/connectionIpc';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface SshAlgorithmsDialogProps {
    value?: LegacyAlgorithm[];
    selection?: SshAlgorithmSelection;
    onApply: (algorithms: LegacyAlgorithm[], selection: SshAlgorithmSelection) => void;
    onClose: () => void;
}

/** Stage optional algorithms for the host editor without writing device settings. */
export function SshAlgorithmsDialog({
    value,
    selection,
    onApply,
    onClose,
}: SshAlgorithmsDialogProps) {
    const [catalog, setCatalog] = useState<SshAlgorithmCatalogCategory[]>([]);
    const [selected, setSelected] = useState<SshAlgorithmSelection>(selection ?? {});
    const [category, setCategory] = useState<SshAlgorithmCatalogCategory['id']>('kex');
    const [query, setQuery] = useState('');
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let active = true;
        setError('');
        getSshAlgorithmCatalogIpc()
            .then((categories) => {
                if (!active) {
                    return;
                }
                const initial: SshAlgorithmSelection = { ...selection };
                for (const algorithm of value ?? []) {
                    const id = legacySelectionCategory(algorithm);
                    const baseline =
                        initial[id] ?? categories.find((item) => item.id === id)?.defaults ?? [];
                    if (!baseline.includes(algorithm)) {
                        initial[id] = [...baseline, algorithm];
                    }
                }
                setCatalog(categories);
                setSelected(initial);
            })
            .catch((failure) => {
                if (active) {
                    setError(String(failure));
                }
            });
        return () => {
            active = false;
        };
    }, [revision]);
    const filter = query.trim().toLowerCase();
    const current = catalog.find((item) => item.id === category);
    const matches = catalog.flatMap((group) =>
        group.algorithms
            .filter((name) => (filter ? name.includes(filter) : group.id === category))
            .map((name) => ({ name, group })),
    );
    const empty = Object.values(selected).some((names) => names?.length === 0);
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
                Use defaults or choose algorithms for each category. Legacy options weaken SSH
                security.
            </p>
            <Input
                label="Find an algorithm"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
            />
            <div
                role="group"
                aria-label="Algorithm category"
                className="flex flex-wrap gap-1"
            >
                {catalog.map(({ id, label }) => (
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
            {error && (
                <div
                    role="alert"
                    className="text-xs text-control-danger"
                >
                    {error}
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setRevision((value) => value + 1)}
                    >
                        Retry
                    </Button>
                </div>
            )}
            {!catalog.length && !error && <p role="status">Loading algorithms…</p>}
            {current && !filter && (
                <label className="flex gap-2 text-xs">
                    <input
                        type="checkbox"
                        checked={selected[category] === undefined}
                        onChange={(event) =>
                            setSelected((previous) => ({
                                ...previous,
                                [category]: event.target.checked
                                    ? undefined
                                    : [...current.defaults],
                            }))
                        }
                    />
                    Use defaults for {current.label.toLowerCase()}
                </label>
            )}
            <div className="max-h-48 overflow-y-auto rounded-lg border border-app-border">
                {matches.map(({ name: algorithm, group }) => (
                    <label
                        key={group.id + algorithm}
                        className="flex items-center gap-2 border-b border-app-border px-3 py-2.5 last:border-b-0 hover:bg-app-surface/50"
                    >
                        <input
                            type="checkbox"
                            checked={(selected[group.id] ?? group.defaults).includes(algorithm)}
                            onChange={(event) => {
                                const checked = event.target.checked;
                                setSelected((previous) => {
                                    const baseline = previous[group.id] ?? group.defaults;
                                    const names = checked
                                        ? [...baseline, algorithm]
                                        : baseline.filter((item) => item !== algorithm);
                                    return {
                                        ...previous,
                                        [group.id]: group.algorithms.filter((item) =>
                                            names.includes(item),
                                        ),
                                    };
                                });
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
                            {Object.prototype.hasOwnProperty.call(LEGACY_SSH_ALGORITHMS, algorithm)
                                ? 'Legacy'
                                : ''}
                        </span>
                    </label>
                ))}
                {matches.length === 0 && (
                    <p className="px-3 py-3 text-xs text-app-muted">
                        {filter ? 'No matching algorithms.' : 'Choose an algorithm category.'}
                    </p>
                )}
            </div>
            {empty && (
                <p
                    role="alert"
                    className="text-xs text-control-danger"
                >
                    Select at least one algorithm in each custom category.
                </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!catalog.length}
                    onClick={() => setSelected({})}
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
                        disabled={!catalog.length || empty || Boolean(error)}
                        onClick={() => {
                            const clean = Object.fromEntries(
                                Object.entries(selected).filter(([, names]) => names !== undefined),
                            );
                            const legacy = (
                                Object.keys(LEGACY_SSH_ALGORITHMS) as LegacyAlgorithm[]
                            ).filter((name) =>
                                clean[legacySelectionCategory(name)]?.includes(name),
                            );
                            onApply(legacy, clean);
                        }}
                    >
                        Apply
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
