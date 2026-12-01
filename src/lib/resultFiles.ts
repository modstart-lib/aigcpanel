/**
 * Result file helpers shared by the general model / ComfyUI result pipeline
 * (archiving into hub) and the result view.
 *
 * Pure module: no Electron, store or i18n access, so the de-duplication rules
 * stay unit-testable. `saveResultFiles` receives the actual file saver from the
 * caller (`hubSaveResultFiles` in `pages/Apps/common/lib.ts`).
 */

/**
 * Remove duplicate values while keeping the first occurrence.
 */
export const uniqueValues = <T>(values: T[]): T[] => {
    const seen = new Set<T>();
    const result: T[] = [];
    for (const value of values) {
        if (seen.has(value)) {
            continue;
        }
        seen.add(value);
        result.push(value);
    }
    return result;
};

/**
 * Files to show for a result without resultDef.
 *
 * The ComfyUI framework returns the main output as `url` and the full output
 * list as `files` (the main output is also `files[0]`), so the two fields
 * overlap by design. Merge them instead of concatenating, otherwise the same
 * file is rendered twice.
 */
export const resultDisplayFiles = (result: any): string[] => {
    const value = result || {};
    const toList = (v: any): string[] =>
        v == null ? [] : Array.isArray(v) ? v.filter(Boolean) : [v];
    return uniqueValues([...toList(value.url), ...toList(value.files)]);
};

// Known text-only fields (never treated as files while archiving).
export const SKIP_TEXT_FIELDS = new Set([
    "text",
    "records",
    "msg",
    "error",
    "prompt",
    "title",
    "description",
    "name",
]);

export type ResultFileSaver = (file: string) => Promise<string>;

/**
 * Archive the file values of a general-model / ComfyUI result.
 *
 * - With resultDef (config.json general[].result): only fields declared as
 *   file / files are processed; every other field is kept as-is.
 * - Without resultDef: deep scan, every string value is offered to `save`
 *   (text-only fields are skipped).
 *
 * A given source value is saved once, even when it appears in several fields:
 * `url` and `files[0]` are the same output, and saving both independently
 * created two hub copies of one file (and two rows when the result task was
 * deleted). Arrays are de-duplicated after saving for the same reason.
 *
 * Returns a new result object; the input is not modified.
 */
export const saveResultFiles = async (
    result: any,
    resultDef: any[] | undefined,
    save: ResultFileSaver,
): Promise<any> => {
    if (!result || typeof result !== "object" || Array.isArray(result)) {
        return result;
    }
    // One archive per source value, shared by every field of this result.
    const savedBySource = new Map<string, string>();
    const saveOnce = async (value: any): Promise<any> => {
        if (typeof value !== "string" || !value) {
            return value;
        }
        const cached = savedBySource.get(value);
        if (cached !== undefined) {
            return cached;
        }
        const saved = await save(value);
        savedBySource.set(value, saved);
        return saved;
    };
    const saveList = async (values: any[]): Promise<any[]> => {
        const savedValues: any[] = [];
        for (const value of values) {
            savedValues.push(await saveOnce(value));
        }
        return uniqueValues(savedValues);
    };

    // With resultDef: only handle file / files fields
    if (Array.isArray(resultDef) && resultDef.length > 0) {
        const fileFieldNames = new Set<string>();
        for (const def of resultDef) {
            if (
                def &&
                (def.type === "file" || def.type === "files") &&
                def.name
            ) {
                fileFieldNames.add(def.name);
            }
        }
        const newResult: any = { ...result };
        for (const name of fileFieldNames) {
            const value = newResult[name];
            if (value == null) {
                continue;
            }
            if (Array.isArray(value)) {
                newResult[name] = await saveList(value);
            } else if (typeof value === "string") {
                newResult[name] = await saveOnce(value);
            }
        }
        return newResult;
    }

    // Without resultDef: deep scan, archive file-like values, keep text fields
    const saveValue = async (value: any): Promise<any> => {
        if (typeof value === "string") {
            return await saveOnce(value);
        }
        if (Array.isArray(value)) {
            return await saveList(value);
        }
        if (value && typeof value === "object") {
            return await saveObject(value);
        }
        return value;
    };
    const saveObject = async (obj: any): Promise<any> => {
        const newResult: any = {};
        for (const key in obj) {
            if (SKIP_TEXT_FIELDS.has(key)) {
                newResult[key] = obj[key];
                continue;
            }
            newResult[key] = await saveValue(obj[key]);
        }
        return newResult;
    };
    return await saveObject(result);
};
