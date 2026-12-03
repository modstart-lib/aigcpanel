import { Router } from "express";
import type { Request, Response } from "express";
import { DBMain } from "../../db/main";
import { Files } from "../../file/main";
import { Log } from "../../log/main";
import { ServerMain } from "../../server/main";
import type { ServerInfo } from "../../server/type";
import { StorageMain } from "../../storage/main";

import { sendJson, asyncHandler } from "../utils";

const router = Router();

// data_storage 中直播音色的 biz 标识（与 src/service/StorageService.ts 保持一致）
const LIVE_VOICE_BIZ = "LiveVoice";



/**
 * 构建模型调用所需的 ServerInfo。
 * 与渲染层 serverStore.serverInfo 保持一致：LOCAL/REMOTE 使用数据目录的绝对路径。
 */
const buildServerInfo = async (server: any): Promise<ServerInfo> => {
    const type = server.type || "localDir";
    let localPath = server.localPath || "";
    if (type === "local" || type === "remote") {
        localPath = await Files.fullPath(localPath);
    }
    return {
        localPath,
        name: server.name,
        version: server.version,
        type,
        setting: server.setting || {},
        logFile: `logs/live_voice_${server.name}_${Date.now()}.log`,
        eventChannelName: "",
        config: server,
    } as ServerInfo;
};

/**
 * 使用指定音色合成文本，返回音频的本地绝对路径。
 * 直接在主进程调用模型（与 IPC server:callFunction 复用同一套模块缓存），
 * 无需经过渲染进程，直播服务离线也能合成。
 */
const synthesize = async (
    voice: any,
    text: string,
    // 回填本次使用的模型日志文件（数据目录相对路径），失败时便于定位
    meta?: { logFile?: string },
): Promise<string> => {
    const content = voice.content || {};
    if (!content.serverName || !content.serverVersion) {
        throw new Error("VoiceModelMissing");
    }
    const storageData = (await StorageMain.read("server", null)) || {};
    const records: any[] = Array.isArray(storageData.records)
        ? storageData.records
        : [];
    let server: any = records.find(
        (r: any) =>
            r.name === content.serverName &&
            r.version === content.serverVersion,
    );
    // 云模型记录（Free 版没有云目录，恒为 null）
    let cloudRecord: any = null;
    // 云模型未命中时的诊断信息（目录失败原因 / 云端目录版本）
    let cloudModelHint = "";
    
    if (!server) {
        const sameName = records.filter(
            (r: any) => r.name === content.serverName,
        );
        const versionHint = sameName.length
            ? ` (本地已安装版本: ${sameName
                  .map((r: any) => r.version)
                  .join(", ")})`
            : "";
        throw new Error(
            `VoiceServerNotFound: ${content.serverName}|${content.serverVersion}${versionHint}${cloudModelHint}`,
        );
    }
    const serverInfo: ServerInfo = cloudRecord
        ? {
              // 云模型无本地目录，用模型标识作为模块缓存 key（避免多个云模型共用同一实例）
              localPath: `${cloudRecord.name}|${cloudRecord.version}`,
              name: cloudRecord.name,
              version: cloudRecord.version,
              type: "cloud" as ServerInfo["type"],
              setting: {},
              logFile: `logs/live_voice_${cloudRecord.name}_${Date.now()}.log`,
              eventChannelName: "",
              // 与渲染层 serverStore.serverInfo 一致：config 即云目录记录本身
              config: cloudRecord,
          }
        : await buildServerInfo(server);
    if (meta) {
        meta.logFile = serverInfo.logFile;
    }
    const method = content.type === "clone" ? "soundClone" : "soundTts";
    const id = `live_voice_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const data: any =
        content.type === "clone"
            ? {
                  id,
                  result: {},
                  param: content.param || {},
                  text,
                  promptAudio: content.promptUrl || "",
                  promptText: content.promptText || "",
              }
            : {
                  id,
                  result: {},
                  param: content.param || {},
                  text,
              };
    let res: any = null;
    for (let i = 0; i < 60; i++) {
        try {
            res = await ServerMain.callFunction(serverInfo, method, data);
        } catch (e) {
            // 模型内部抛错（如云端任务接口失败）时补上调用阶段，便于区分
            const message = String((e as any)?.message || e);
            throw new Error(
                cloudRecord
                    ? `云端模型调用失败: ${message}`
                    : `模型调用失败: ${message}`,
            );
        }
        if (res && res.code === 0 && res.data && res.data.type === "retry") {
            // 模型正忙，稍后重试
            await new Promise((r) => setTimeout(r, 1000));
            continue;
        }
        break;
    }
    if (!res || res.code) {
        const msg = (res && res.msg) || "SynthesizeFailed";
        throw new Error(cloudRecord ? `云端模型调用失败: ${msg}` : msg);
    }
    if (res.data && res.data.type === "retry") {
        throw new Error("SynthesizeBusy");
    }
    const rawUrl = res.data && res.data.data && res.data.data.url;
    if (!rawUrl) {
        throw new Error("SynthesizeEmptyResult");
    }
    // 结果复制到 hub，返回稳定可读的本地绝对路径
    try {
        return await Files.hubSave(rawUrl);
    } catch (e) {
        throw new Error(`合成结果保存失败: ${e}`);
    }
};

// ── POST /api/live/tts ─────────────────────────────────────────────────────
// 直播音色统一合成接口：直播服务只传音色 id 与文本，客户端负责解析音色
// （合成模型/参数或复刻参考音频）并完成合成，返回音频的本地绝对路径。
// 新增音色只需在客户端「音色管理」中添加，直播端无需任何改动。
//
// 请求：{ voiceId: number, text: string }
// 响应：{ code: 0, data: { url: string } }
router.post(
    "/tts",
    asyncHandler(async (req: Request, res: Response) => {
        const { voiceId, text } = req.body || {};
        if (!voiceId) {
            sendJson(res, 400, { code: -1, msg: "Missing voiceId" });
            return;
        }
        if (!text) {
            sendJson(res, 400, { code: -1, msg: "Missing text" });
            return;
        }
        const record = await DBMain.first(
            `SELECT * FROM data_storage WHERE biz = ? AND id = ?`,
            [LIVE_VOICE_BIZ, Number(voiceId)],
        );
        if (!record) {
            sendJson(res, 404, { code: -1, msg: "VoiceNotFound" });
            return;
        }
        let voice: any = record;
        try {
            voice.content = record.content ? JSON.parse(record.content) : {};
        } catch (e) {
            voice.content = {};
        }
        const textContent = String(text);
        const startTime = Date.now();
        const model = `${voice.content.serverName || ""}|${
            voice.content.serverVersion || ""
        }`;
        const synthesizeMeta: { logFile?: string } = {};
        try {
            const url = await synthesize(voice, textContent, synthesizeMeta);
            Log.info("httpserver.liveTts.done", {
                voiceId,
                title: record.title,
                type: voice.content.type,
                model,
                chars: textContent.length,
                cost: Date.now() - startTime,
            });
            sendJson(res, 200, { code: 0, data: { url } });
        } catch (e: any) {
            // 错误日志带上音色、模型与文本片段，直播端只打印 msg 时也能定位
            Log.error("httpserver.liveTts.error", {
                voiceId,
                title: record.title,
                type: voice.content.type,
                model,
                chars: textContent.length,
                text: textContent.slice(0, 200),
                cost: Date.now() - startTime,
                error: String((e && e.message) || e),
                // 模型日志（数据目录下），失败时按这个路径找模型输出
                logFile: synthesizeMeta.logFile || "",
            });
            sendJson(res, 500, {
                code: -1,
                msg: String((e && e.message) || e),
            });
        }
    }),
);

export default router;
