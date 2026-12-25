/** Locate a viewport edge in cumulative row offsets without scanning the inventory on scroll. */
function rowAt(offsets: number[], pixel: number) {
    let low = 0;
    let high = offsets.length - 1;
    while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (offsets[mid + 1] <= pixel) {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    return low;
}

/** Keep focused neighbors for Tab traversal and pin a drag source or active listbox option. */
export function mountedRows(
    offsets: number[],
    top: number,
    height: number,
    focused: number,
    pinned: number,
) {
    const count = offsets.length - 1;
    const start = Math.min(top, Math.max(0, offsets[count] - height));
    const first = Math.max(0, rowAt(offsets, start) - 4);
    const end = Math.min(count, rowAt(offsets, start + height) + 5);
    const indices = new Set<number>();
    for (let i = first; i < end; i++) {
        indices.add(i);
    }
    if (focused >= 0) {
        for (let i = Math.max(0, focused - 1); i <= Math.min(count - 1, focused + 1); i++) {
            indices.add(i);
        }
    }
    if (pinned >= 0) {
        indices.add(pinned);
    }
    return Array.from(indices).sort((a, b) => a - b);
}
