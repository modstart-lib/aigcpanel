import { TimeUtil } from "../lib/util";
import { mapError } from "../lib/error";
import {
    QuitTaskCount,
    normalizeQuitTaskCount,
    quitTaskCountQuery,
} from "../lib/quitGuard";
import { TaskChangeType, useTaskStore } from "../store/modules/task";
import { groupThrottle } from "../lib/groupThrottle";
import { t } from "../lang";

const taskStore = useTaskStore();

export type TaskBiz =
    | never
    | "SoundGenerate"
    | "SoundAsr"
    | "VideoGen"
    // sound apps
    | "LongTextTts"
    | "SubtitleTts"
    | "SoundReplace"
    | "AudioNormal"
    // video apps
    | "TextToImage"
    | "ImageToImage"
    | "TextToVideo"
    | "ImageToVideo"
    | "VideoGenFlow"
    // video processing apps
    | "VideoBackground"
    | "VideoBackgroundReplace"
    | "VideoQuickCut"
    | "VideoZoom"
    | "VideoMark"
    | "VideoSubtitle"
    | "VideoSpeed"
    | "VideoSizeConvert"
    | "VideoCompress"
    | "VideoSpeedPart"
    | "VideoKeepPart"
    | "VideoMergeImage"
    | "VideoMergeAudio"
    | "VideoMerge"
    | "MediaFormatConvert"
    | "Ffmpeg"
    // general apps
    | "GeneralModel"
    | "GeneralComfyUI"
    // workflow
    | "Workflow";

export type TaskJobResultStepStatus =
    undefined | "queue" | "pending" | "running" | "success" | "fail";

export enum TaskType {
    User = 1,
    System = 2,
}

export type TaskRecord<
    MODEL_CONFIG extends any = any,
    JOB_RESULT extends any = any,
> = {
    id?: number;

    biz: TaskBiz;
    type?: TaskType;

    title: string;

    /** 批量提交时同一组任务共用的标识（单条任务为空） */
    groupId?: string;

    status?: "queue" | "wait" | "running" | "success" | "fail" | "pause";
    statusMsg?: string;
    startTime?: number;
    endTime?: number | undefined;

    serverName: string;
    serverTitle: string;
    serverVersion: string;

    param?: any;
    jobResult?: JOB_RESULT;
    modelConfig?: MODEL_CONFIG;
    result?: {
        percent: number;
    } & any;

    runtime?: TaskRuntime;
};

export type TaskRuntime = {
    [key: string]: any;
};

// deep merge two object, newData has higher priority
// if value is array, replace it directly
const mergeData = (oldData: any, newData: any) => {
    if (typeof oldData !== "object" || oldData === null) {
        return newData;
    }
    if (typeof newData !== "object" || newData === null) {
        return newData;
    }
    const result = {};
    for (const key in oldData) {
        if (key in newData) {
            if (Array.isArray(newData[key])) {
                result[key] = newData[key];
            } else if (
                typeof newData[key] === "object" &&
                newData[key] !== null
            ) {
                result[key] = mergeData(oldData[key], newData[key]);
            } else {
                result[key] = newData[key];
            }
        } else {
            result[key] = oldData[key];
        }
    }
    for (const key in newData) {
        if (!(key in oldData)) {
            result[key] = newData[key];
        }
    }
    return result;
};

export type TaskPageQuery = {
    page?: number;
    pageSize?: number;
    serverName?: string;
    statusList?: Exclude<TaskRecord["status"], "pause">[];
    /** 只看某次批量提交的一组任务 */
    groupId?: string;
    /** 不看批量提交的任务，只留单条提交的任务（一键成片等列表用） */
    onlyUngrouped?: boolean;
};

const normalizePageQuery = (query: TaskPageQuery) => ({
    page: Math.max(1, Math.floor(Number(query.page) || 1)),
    pageSize: Math.max(1, Math.floor(Number(query.pageSize) || 10)),
});

// Shared "which user tasks belong to this list" condition, so a page query and
// its total never disagree. Mirrors the where clause of list().
const buildTaskWhere = (biz: TaskBiz | null, query: TaskPageQuery) => {
    const wheres: string[] = [];
    const params: any[] = [];
    if (biz) {
        wheres.push("biz = ?");
        params.push(biz);
    }
    wheres.push("type = ?");
    params.push(TaskType.User);
    if (query.serverName) {
        wheres.push("serverName = ?");
        params.push(query.serverName);
    }
    if (query.groupId) {
        wheres.push("groupId = ?");
        params.push(query.groupId);
    }
    if (query.onlyUngrouped) {
        // Batch submissions always carry a groupId: hiding grouped rows keeps
        // them out of the single-task lists (e.g. the one-click video page).
        wheres.push("(groupId IS NULL OR groupId = '')");
    }
    const statusList = query.statusList || [];
    if (statusList.length > 0) {
        wheres.push(`status IN (${statusList.map(() => "?").join(",")})`);
        params.push(...statusList);
    }
    return {
        where: wheres.join(" AND "),
        params,
    };
};

type CleanerFunctionType = (record: TaskRecord) => Promise<{
    files: string[];
}>;

const cleanersMap = new Map<TaskBiz, CleanerFunctionType>();

export const TaskService = {
    tableName() {
        return "data_task";
    },
    registerCleaner(biz: TaskBiz, cleaner: CleanerFunctionType) {
        cleanersMap.set(biz, cleaner);
    },
    decodeRecord(record: TaskRecord): TaskRecord | null {
        if (!record) {
            return null;
        }
        return {
            ...record,
            param: JSON.parse(record.param ? record.param : "{}"),
            jobResult: JSON.parse(record.jobResult ? record.jobResult : "{}"),
            modelConfig: JSON.parse(
                record.modelConfig ? record.modelConfig : "{}",
            ),
            result: JSON.parse(record.result ? record.result : "{}"),
        } as TaskRecord;
    },
    encodeRecord(record: TaskRecord): TaskRecord {
        if ("param" in record) {
            record.param = JSON.stringify(record.param || {});
        }
        if ("jobResult" in record) {
            record.jobResult = JSON.stringify(record.jobResult || {});
        }
        if ("modelConfig" in record) {
            record.modelConfig = JSON.stringify(record.modelConfig || {});
        }
        if ("result" in record) {
            record.result = JSON.stringify(record.result || {});
        }
        return record;
    },
    async get(id: number | string): Promise<TaskRecord | null> {
        const record: any = await window.$mapi.db.first(
            `SELECT *
             FROM ${this.tableName()}
             WHERE id = ?`,
            [id],
        );
        return this.decodeRecord(record);
    },
    async list(
        biz: TaskBiz,
        type: TaskType = TaskType.User,
    ): Promise<TaskRecord[]> {
        const records: TaskRecord[] = await window.$mapi.db.select(
            `SELECT *
             FROM ${this.tableName()}
             WHERE biz = ?
               AND type = ?
             ORDER BY id DESC`,
            [biz, type],
        );
        return records.map(this.decodeRecord) as TaskRecord[];
    },
    /**
     * 任务列表的一页。只回传当前页的行（含四个 JSON 字段），进度更新走单行读取。
     * where 口径与 countPage 共用 buildTaskWhere，保证总数与列表一致。
     */
    async listPage(
        biz: TaskBiz,
        query: TaskPageQuery = {},
    ): Promise<TaskRecord[]> {
        const { page, pageSize } = normalizePageQuery(query);
        const { where, params } = buildTaskWhere(biz, query);
        const records: TaskRecord[] = await window.$mapi.db.select(
            `SELECT *
             FROM ${this.tableName()}
             WHERE ${where}
             ORDER BY id DESC
             LIMIT ? OFFSET ?`,
            [...params, pageSize, (page - 1) * pageSize],
        );
        return records.map(this.decodeRecord) as TaskRecord[];
    },
    /**
     * 批量任务分组概览：每组一行统计，供批量页折叠展示。
     */
    async listGroups(
        biz: TaskBiz,
        limit = 20,
    ): Promise<
        {
            groupId: string;
            total: number;
            success: number;
            fail: number;
            running: number;
            createdAt: number;
        }[]
    > {
        return await window.$mapi.db.select(
            `SELECT groupId,
                    COUNT(*) AS total,
                    SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS success,
                    SUM(CASE WHEN status = 'fail' THEN 1 ELSE 0 END) AS fail,
                    SUM(CASE WHEN status IN ('queue','running','wait') THEN 1 ELSE 0 END) AS running,
                    MAX(createdAt) AS createdAt
             FROM ${this.tableName()}
             WHERE biz = ? AND type = ? AND groupId IS NOT NULL AND groupId != ''
             GROUP BY groupId
             ORDER BY MAX(id) DESC
             LIMIT ?`,
            [biz, TaskType.User, limit],
        );
    },
    async countPage(biz: TaskBiz, query: TaskPageQuery = {}): Promise<number> {
        const { where, params } = buildTaskWhere(biz, query);
        const result = await window.$mapi.db.first(
            `SELECT COUNT(*) as cnt
             FROM ${this.tableName()}
             WHERE ${where}`,
            params,
        );
        return result.cnt;
    },
    /**
     * 历史任务里出现过的服务/模型，供任务列表的筛选项使用。
     * 空 serverName（HTTP 接口提交的任务）不参与筛选。
     */
    async serverNames(
        biz: TaskBiz,
    ): Promise<{ name: string; title: string }[]> {
        const rows: { name: string; title: string }[] =
            await window.$mapi.db.select(
                `SELECT serverName AS name, serverTitle AS title
                 FROM ${this.tableName()}
                 WHERE biz = ?
                   AND type = ?
                   AND serverName IS NOT NULL
                   AND serverName <> ''
                 GROUP BY serverName
                 ORDER BY MAX(id) DESC`,
                [biz, TaskType.User],
            );
        return rows.map((r) => ({
            name: r.name,
            title: r.title || r.name,
        }));
    },
    async listByStatus(
        biz: TaskBiz,
        statusList: ("queue" | "wait" | "running" | "success" | "fail")[],
    ): Promise<TaskRecord[]> {
        if (!statusList || statusList.length === 0) {
            return [];
        }
        const records: TaskRecord[] = await window.$mapi.db.select(
            `SELECT *
             FROM ${this.tableName()}
             WHERE biz = ?
               AND status IN (${statusList.map(() => "?").join(",")})
             ORDER BY id DESC`,
            [biz, ...statusList],
        );
        return records.map(this.decodeRecord) as TaskRecord[];
    },
    async restoreForTask(biz: TaskBiz) {
        const records: TaskRecord[] = await window.$mapi.db.select(
            `SELECT *
             FROM ${this.tableName()}
             WHERE biz = ?
               AND (status = 'running' OR status = 'wait' OR status = 'queue')
             ORDER BY id DESC`,
            [biz],
        );
        // console.log('TaskService.restoreForTask', records.length)
        for (let record of records) {
            await taskStore.dispatch(
                record.biz,
                record.id as any,
                {},
                {
                    status: "queue",
                    runStart: record.startTime,
                    queryInterval: 5 * 1000,
                },
            );
        }
    },
    async submit(record: TaskRecord) {
        record.status = "queue";
        record.startTime = TimeUtil.timestampMS();
        const fields = [
            "biz",
            "type",
            "title",
            "status",
            "statusMsg",
            "startTime",
            "endTime",
            "serverName",
            "serverTitle",
            "serverVersion",
            "param",
            "modelConfig",
            "groupId",
        ];
        if (!("type" in record)) {
            record.type = TaskType.User;
        }
        record = this.encodeRecord(record);
        const values = fields.map((f) => record[f]);
        const valuesPlaceholder = fields.map((f) => "?");
        const id = await window.$mapi.db.insert(
            `INSERT INTO ${this.tableName()} (${fields.join(",")})
             VALUES (${valuesPlaceholder.join(",")})`,
            values,
        );
        try {
            await taskStore.dispatch(
                record.biz,
                id,
                {},
                {
                    queryInterval: 5 * 1000,
                },
            );
        } catch (e) {
            // The row is already inserted: if it can never be dispatched (e.g.
            // TaskBizNotFound) it would stay in "queue" forever and the list
            // would show a task that never runs. Mark it failed instead.
            await this.update(id, {
                status: "fail",
                statusMsg: mapError(e),
                endTime: TimeUtil.timestampMS(),
            }).catch(() => {});
            throw e;
        }
        return id;
    },
    updatePercent: groupThrottle(
        async (id: string, percent: number) => {
            // console.log('TaskService.updatePercent', {id, percent});
            const { updates, biz } = await TaskService.update(id, {
                result: { percent },
            });
            taskStore.fireChange(
                {
                    biz: biz!,
                    bizId: id,
                },
                "change",
            );
        },
        3000,
        {
            trailing: true,
        },
    ),
    cancelCheck: (biz: TaskBiz, bizId: string) => {
        if (taskStore.shouldCancel(biz, bizId)) {
            throw t("task.cancelled");
        }
    },
    updateDelayAndFireChange: groupThrottle(
        async (
            id: string,
            record: Partial<TaskRecord>,
            fireChangeType: TaskChangeType = "running",
            option?: {
                mergeResult?: boolean;
            },
        ) => {
            const { updates, biz } = await TaskService.update(
                id,
                record,
                option,
            );
            taskStore.fireChange({ biz: biz!, bizId: id }, fireChangeType);
        },
        1000,
        {
            trailing: true,
        },
    ),
    async update(
        id: number | string,
        record: Partial<TaskRecord>,
        option?: {
            mergeResult?: boolean;
        },
    ): Promise<{
        updates: number;
        biz: string | null;
    }> {
        option = Object.assign(
            {
                mergeResult: true,
            },
            option,
        );
        let recordOld: TaskRecord | null = null;
        if (
            "result" in record ||
            "jobResult" in record ||
            "startTime" in record
        ) {
            recordOld = await this.get(id);
            if (option.mergeResult) {
                if ("result" in record) {
                    record.result = mergeData(recordOld?.result, record.result);
                }
                if ("jobResult" in record) {
                    record.jobResult = mergeData(
                        recordOld?.jobResult,
                        record.jobResult,
                    );
                }
            }
        }
        // A finished task must not keep the error message of an earlier failed
        // attempt: the message is displayed in the task list, so a stale one
        // makes a successful task look broken.
        if (record.status === "success" && !("statusMsg" in record)) {
            record.statusMsg = "";
        }
        record = this.encodeRecord(record as TaskRecord);
        const fields = Object.keys(record);
        const values = fields.map((f) => record[f]);
        const set = fields.map((f) => `${f} = ?`).join(",");
        const updates = await window.$mapi.db.execute(
            `UPDATE ${this.tableName()}
             SET ${set}
             WHERE id = ?`,
            [...values, id],
        );
        return {
            updates,
            biz: recordOld ? recordOld.biz : null,
        };
    },
    async delete(record: TaskRecord) {
        const filesForClean: string[] = [];
        if (record.result) {
            // collection files from result
            for (const k in record.result) {
                if (record.result[k] && typeof record.result[k] === "string") {
                    if (await window.$mapi.file.isHubFile(record.result[k])) {
                        filesForClean.push(record.result[k]);
                    }
                }
            }
        }
        const cleaner = cleanersMap.get(record.biz);
        if (cleaner) {
            const { files } = await cleaner(record);
            if (files && files.length > 0) {
                filesForClean.push(...files);
            }
        }
        await window.$mapi.db.delete(
            `DELETE
             FROM ${this.tableName()}
             WHERE id = ?`,
            [record.id],
        );
        // Lists patch a single row on change events, so a deletion has to be
        // announced too (the row is removed instead of waiting for a reload).
        taskStore.fireChange(
            {
                biz: record.biz,
                bizId: String(record.id),
            },
            "change",
        );
        for (const file of filesForClean) {
            const normalFile = file.replace(/\\/g, "/");
            const referenced = await window.$mapi.db.isFileReferenced(
                normalFile,
                this.tableName(),
                0,
            );
            if (!referenced) {
                await window.$mapi.file.deletes(normalFile);
            }
        }
    },
    async count(
        biz: TaskBiz | null,
        startTime: number = 0,
        endTime: number = 0,
        type: TaskType = TaskType.User,
    ): Promise<number> {
        let sql = `SELECT COUNT(*) as cnt
                   FROM ${this.tableName()}`;
        const params: any[] = [];
        const wheres: string[] = [];
        if (biz) {
            wheres.push("biz = ?");
            params.push(biz);
        }
        if (startTime > 0) {
            wheres.push("createdAt >= ?");
            params.push(startTime);
        }
        if (endTime > 0) {
            wheres.push("createdAt <= ?");
            params.push(endTime);
        }
        wheres.push("type = ?");
        params.push(type);
        if (wheres.length > 0) {
            sql += " WHERE " + wheres.join(" AND ");
        }
        const result = await window.$mapi.db.first(sql, params);
        return result.cnt;
    },
    /**
     * 未完成任务数（退出确认用）：运行中与排队中的用户任务。
     * 口径与主进程 before-quit 共用，见 src/lib/quitGuard.ts。
     */
    async countUnfinished(): Promise<QuitTaskCount> {
        const query = quitTaskCountQuery();
        const row = await window.$mapi.db.first(query.sql, query.params);
        return normalizeQuitTaskCount(row);
    },
};
