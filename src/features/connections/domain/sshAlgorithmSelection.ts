export type SshAlgorithmCategory = 'kex' | 'key' | 'cipher' | 'mac' | 'compression';
export type SshAlgorithmSelection = Partial<Record<SshAlgorithmCategory, string[]>>;
export interface SshAlgorithmCatalogCategory {
    id: SshAlgorithmCategory;
    label: string;
    algorithms: string[];
    defaults: string[];
}

/** Validate device settings before native code validates individual algorithm names. */
export function isSshAlgorithmSelection(value: unknown): value is SshAlgorithmSelection {
    return Boolean(
        value &&
            typeof value === 'object' &&
            !Array.isArray(value) &&
            Object.entries(value).every(
                ([key, names]) =>
                    ['kex', 'key', 'cipher', 'mac', 'compression'].includes(key) &&
                    Array.isArray(names) &&
                    names.length > 0 &&
                    names.every((name) => typeof name === 'string'),
            ),
    );
}
