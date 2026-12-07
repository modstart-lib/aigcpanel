export type AsrRecord = {
    start: number;
    end: number;
    text: string;
    [key: string]: any;
};

/**
 * Marker written next to a converted record list. It keeps the one-off history
 * migration from converting the same rows twice if it ever runs again (for
 * example when the process dies between the data commit and the version row).
 */
const UNIT_MARKER = "asrUnit";
const UNIT_MS = "ms";

/**
 * ASR model services return record times in seconds (see the model integration
 * docs and the example server), while the app stores, edits and renders them in
 * milliseconds. Call this once where the model result enters the app.
 */
export const asrRecordsFromSeconds = (records: AsrRecord[]): AsrRecord[] => {
    return (records || [])
        .filter((record) => record && typeof record === "object")
        .map((record) => ({
            ...record,
            start: Math.round((Number(record.start) || 0) * 1000),
            end: Math.round((Number(record.end) || 0) * 1000),
        }));
};

/**
 * Recognition caches written before the unit was normalized hold the raw model
 * output (seconds) as a plain array; newer entries are wrapped and are already
 * in milliseconds.
 */
export const asrRecordsFromCache = (cached: any): AsrRecord[] => {
    if (Array.isArray(cached)) {
        return asrRecordsFromSeconds(cached);
    }
    return (cached && Array.isArray(cached.records) && cached.records) || [];
};

/**
 * Whether two record lists carry the same timing. Used to tell an untouched
 * copy of the model output (still in seconds) from one the user edited through
 * the editor, which stores milliseconds.
 */
export const asrRecordsMatchTimes = (
    a: AsrRecord[] | null | undefined,
    b: AsrRecord[] | null | undefined,
): boolean => {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; i++) {
        if (
            Number(a[i]?.start) !== Number(b[i]?.start) ||
            Number(a[i]?.end) !== Number(b[i]?.end)
        ) {
            return false;
        }
    }
    return true;
};

export type AsrTaskUnitMigration = {
    jobResult: any;
    result: any;
    changed: boolean;
};

const isMarkedMs = (holder: any): boolean => {
    return !!holder && holder[UNIT_MARKER] === UNIT_MS;
};

const convertHolder = (holder: any, key: string): boolean => {
    if (!holder || isMarkedMs(holder)) {
        return false;
    }
    const records = holder[key];
    if (!Array.isArray(records) || !records.length) {
        return false;
    }
    holder[key] = asrRecordsFromSeconds(records);
    holder[UNIT_MARKER] = UNIT_MS;
    return true;
};

/**
 * One-off history migration: recognition results used to be stored in the unit
 * the model reports (seconds) while every reader treats them as milliseconds.
 * Only the raw model output and copies that still match it are converted; a
 * copy the user edited already holds milliseconds and is left untouched.
 */
export const migrateAsrTaskUnits = (
    biz: string,
    jobResult: any,
    result: any,
): AsrTaskUnitMigration => {
    let changed = false;
    if (biz === "SoundAsr") {
        // data_task.jobResult.data.data.records is the model reply; the task
        // result is an untouched copy of it unless the user edited the text.
        const dataHolder = jobResult?.data?.data;
        const raw = dataHolder?.records;
        if (Array.isArray(raw) && raw.length && !isMarkedMs(dataHolder)) {
            if (
                result &&
                !isMarkedMs(result) &&
                asrRecordsMatchTimes(result.records, raw) &&
                convertHolder(result, "records")
            ) {
                changed = true;
            }
            if (convertHolder(dataHolder, "records")) {
                changed = true;
            }
        }
    } else if (biz === "SoundReplace") {
        const asrHolder = jobResult?.SoundAsr;
        const raw = asrHolder?.records;
        if (Array.isArray(raw) && raw.length && !isMarkedMs(asrHolder)) {
            if (
                jobResult.Confirm &&
                asrRecordsMatchTimes(jobResult.Confirm.records, raw)
            ) {
                if (convertHolder(jobResult.Confirm, "records")) {
                    changed = true;
                }
            }
            const synthesized = jobResult?.SoundGenerate?.records;
            if (asrRecordsMatchTimes(synthesized, raw)) {
                if (convertHolder(jobResult.SoundGenerate, "records")) {
                    changed = true;
                }
            }
            if (convertHolder(asrHolder, "records")) {
                changed = true;
            }
        }
    } else if (biz === "VideoQuickCut") {
        const asrHolder = jobResult?.Asr;
        const raw = asrHolder?.records;
        if (Array.isArray(raw) && raw.length && !isMarkedMs(asrHolder)) {
            if (
                jobResult.Confirm &&
                asrRecordsMatchTimes(jobResult.Confirm.records, raw)
            ) {
                if (convertHolder(jobResult.Confirm, "records")) {
                    changed = true;
                }
            }
            if (convertHolder(asrHolder, "records")) {
                changed = true;
            }
        }
    }
    return { jobResult, result, changed };
};

/** The subset of the database wrapper the history migration needs. */
export type AsrMigrationDb = {
    select: (sql: string) => Promise<any[]>;
    update: (sql: string, params?: any[]) => Promise<number>;
    execute: (sql: string) => Promise<void>;
};

const TASKS_WITH_ASR_RECORDS = `SELECT id, biz, jobResult, result
     FROM data_task
     WHERE biz IN ('SoundAsr', 'SoundReplace', 'VideoQuickCut')`;

const parseJsonText = (text: any): any => {
    if (!text) {
        return null;
    }
    try {
        return JSON.parse(text);
    } catch (e) {
        return null;
    }
};

/**
 * Applies {@link migrateAsrTaskUnits} to every stored task.
 *
 * Writes happen in one transaction: the conversion is not idempotent on its
 * own, so a half-finished run would leave part of the rows scaled twice. A
 * failure rolls everything back and the migration is retried on the next
 * launch (the version row is only written after this resolves).
 *
 * @returns how many rows were updated
 */
export const migrateAsrTaskStorage = async (
    db: AsrMigrationDb,
): Promise<number> => {
    const rows = await db.select(TASKS_WITH_ASR_RECORDS);
    const updates: { id: any; jobResult: any; result: any }[] = [];
    for (const row of rows) {
        const jobResult = parseJsonText(row.jobResult);
        const result = parseJsonText(row.result);
        const migrated = migrateAsrTaskUnits(row.biz, jobResult, result);
        if (!migrated.changed) {
            continue;
        }
        updates.push({
            id: row.id,
            // Serialize first, so a serialization problem cannot abort the
            // transaction halfway through.
            jobResult: migrated.jobResult
                ? JSON.stringify(migrated.jobResult)
                : row.jobResult,
            result: migrated.result
                ? JSON.stringify(migrated.result)
                : row.result,
        });
    }
    if (!updates.length) {
        return 0;
    }
    await db.execute("BEGIN");
    try {
        for (const update of updates) {
            await db.update(
                `UPDATE data_task SET jobResult = ?, result = ? WHERE id = ?`,
                [update.jobResult, update.result, update.id],
            );
        }
        await db.execute("COMMIT");
    } catch (e) {
        await db.execute("ROLLBACK");
        throw e;
    }
    return updates.length;
};
