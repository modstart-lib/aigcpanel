/**
 * AI 模型被「音色」占用检查。
 *
 * 音色记录把所用模型存在 `content.serverKey`（格式 `name|version`），
 * 直播音色（LiveVoice）与语音音色（SoundVoice）共用这一结构。
 * 删除模型前先查这两张表，被占用就给出具体是哪几个音色，拒绝删除。
 *
 * 这里只依赖 StorageService，不依赖 VoiceService，避免
 * server store ↔ VoiceService 的循环引用。
 */
import { t } from "../lang";
import { StorageRecord, StorageService } from "./StorageService";

export type VoiceUsageItem = {
    /** 音色所属类型 */
    biz: "LiveVoice" | "SoundVoice";
    id?: number;
    title: string;
};

export type ModelVoiceUsage = {
    items: VoiceUsageItem[];
    total: number;
};

/** 单次提示最多列出的音色数量，超出部分只给数量 */
const MAX_LISTED_VOICES = 8;

const serverMatch = (
    content: any,
    server: { key: string; name: string; version: string },
) => {
    if (!content) {
        return false;
    }
    if (content.serverKey) {
        return content.serverKey === server.key;
    }
    // 兼容早期没有 serverKey 的音色记录
    return (
        content.serverName === server.name &&
        content.serverVersion === server.version
    );
};

const collect = (
    items: VoiceUsageItem[],
    biz: VoiceUsageItem["biz"],
    records: StorageRecord[],
    server: { key: string; name: string; version: string },
) => {
    for (const record of records) {
        if (!serverMatch(record.content, server)) {
            continue;
        }
        const title = (record.title || "").trim();
        items.push({
            biz,
            id: record.id,
            title: title || t("error.voiceUnnamed"),
        });
    }
};

/** 查询某个 AI 模型被哪些音色占用 */
export const findModelVoiceUsage = async (server: {
    key: string;
    name: string;
    version: string;
}): Promise<ModelVoiceUsage> => {
    const [live, sound] = await Promise.all([
        StorageService.list("LiveVoice"),
        StorageService.list("SoundVoice"),
    ]);
    const items: VoiceUsageItem[] = [];
    collect(items, "LiveVoice", live, server);
    collect(items, "SoundVoice", sound, server);
    return { items, total: items.length };
};

/** 把占用结果拼成给用户看的一句话（含具体音色名称） */
export const formatModelVoiceUsage = (usage: ModelVoiceUsage): string => {
    const shown = usage.items.slice(0, MAX_LISTED_VOICES).map((item) => {
        const label =
            item.biz === "LiveVoice"
                ? t("error.serverVoiceInUseLive")
                : t("error.serverVoiceInUseSound");
        return `${label}「${item.title}」`;
    });
    let voices = shown.join("、");
    if (usage.total > shown.length) {
        voices += t("error.serverVoiceInUseMore", {
            count: usage.total - shown.length,
        });
    }
    return t("error.serverVoiceInUse", {
        count: usage.total,
        voices,
    });
};
