/**
 * Progress helpers.
 *
 * Arco Design Vue's `a-progress` expects its `percent` prop as a fraction
 * (0..1), not a 0..100 number: `ProgressLine`/`ProgressCircle` multiply it by
 * 100 themselves for the bar width and the displayed text, and treat any
 * `percent >= 1` as a finished "success" state. Passing a 0..100 value makes
 * the bar overflow to a full, green state as soon as the first item completes.
 */

/** Convert a done/total counter into the 0..1 fraction `a-progress` wants. */
export function progressFraction(done: number, total: number): number {
    if (!total || total <= 0) {
        return 0;
    }
    const value = done / total;
    if (!Number.isFinite(value)) {
        return 0;
    }
    return Math.max(0, Math.min(1, value));
}
