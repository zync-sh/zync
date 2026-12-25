import type { FileEntry } from './types';

export type FileSearchTypeFilter =
    | 'all'
    | 'folders'
    | 'images'
    | 'text'
    | 'videos'
    | 'audio'
    | 'documents'
    | 'pdf';

const IMAGE_EXT = new Set([
    'png',
    'jpg',
    'jpeg',
    'gif',
    'webp',
    'svg',
    'bmp',
    'ico',
    'tif',
    'tiff',
    'heic',
]);
const VIDEO_EXT = new Set(['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac']);
const TEXT_EXT = new Set([
    'txt',
    'md',
    'log',
    'json',
    'xml',
    'yml',
    'yaml',
    'toml',
    'ini',
    'cfg',
    'csv',
]);
const DOC_EXT = new Set(['doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'ppt', 'pptx']);

/** Ignore leading dots on extensionless hidden files. */
function extOf(name: string): string {
    const i = name.lastIndexOf('.');
    if (i <= 0) {
        return '';
    }
    return name.slice(i + 1).toLowerCase();
}

/** Match the type selected in the quick filter independently of the name query. */
export function fileMatchesSearchType(file: FileEntry, filter: FileSearchTypeFilter): boolean {
    if (filter === 'all') {
        return true;
    }
    if (filter === 'folders') {
        return file.type === 'd';
    }
    if (file.type === 'd') {
        return false;
    }
    const ext = extOf(file.name);
    if (filter === 'images') {
        return IMAGE_EXT.has(ext);
    }
    if (filter === 'videos') {
        return VIDEO_EXT.has(ext);
    }
    if (filter === 'audio') {
        return AUDIO_EXT.has(ext);
    }
    if (filter === 'text') {
        return TEXT_EXT.has(ext);
    }
    if (filter === 'pdf') {
        return ext === 'pdf';
    }
    if (filter === 'documents') {
        return DOC_EXT.has(ext) || ext === 'pdf';
    }
    return true;
}

/** Match one filename without changing the user's whitespace or case preferences. */
export function fileMatchesQuery(file: FileEntry, term: string): boolean {
    if (!term) {
        return true;
    }
    return file.name.toLowerCase().includes(term.toLowerCase());
}

/** Reuse the sorted listing and lazily index names only for directories that are searched. */
export function createFileFilter(sorted: FileEntry[]) {
    let names: string[] | undefined;

    /** Preserve the original array when every entry matches, including on search clear. */
    return (term: string, type: FileSearchTypeFilter): FileEntry[] => {
        if (!term && type === 'all') {
            return sorted;
        }
        const query = term.toLowerCase();
        if (query) {
            names ??= sorted.map((file) => file.name.toLowerCase());
        }
        let matches: FileEntry[] | undefined;
        for (let index = 0; index < sorted.length; index++) {
            const file = sorted[index];
            if ((!query || names![index].includes(query)) && fileMatchesSearchType(file, type)) {
                matches?.push(file);
            } else {
                matches ??= sorted.slice(0, index);
            }
        }
        return matches ?? sorted;
    };
}
