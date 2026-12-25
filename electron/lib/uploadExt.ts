/**
 * Upload extension whitelist guard (pure, no Electron imports) so the format
 * check can be unit tested without loading the Electron main process.
 *
 * `Files.ext()` keeps the original case of the file name, while the whitelists
 * passed by the cloud server functions are written in lower case.
 */

/**
 * Normalize an extension for whitelist comparison: drop a leading dot and
 * surrounding spaces, then compare in lower case.
 */
export const normalizeUploadExt = (ext: string): string => {
    return String(ext ?? "")
        .trim()
        .replace(/^\.+/, "")
        .toLowerCase();
};

/**
 * Compare a file extension against the whitelist, case-insensitively.
 */
export const isAllowedUploadExt = (
    ext: string,
    allowExtensions: string[],
): boolean => {
    const normalized = normalizeUploadExt(ext);
    return allowExtensions.some(
        (allow) => normalizeUploadExt(allow) === normalized,
    );
};
