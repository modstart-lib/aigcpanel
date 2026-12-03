/**
 * 音色内容指纹
 *
 * 直播端音频缓存（wav）原来只按 voiceId 区分，用户把同一个音色改绑到别的模型、
 * 参数或参考音频后，仍会命中旧缓存播出旧声音。把音色内容折算成短指纹随场景配置
 * 下发，直播端把它拼进缓存 key，音色内容一变缓存就失效。
 *
 * 只包含会影响合成结果的字段；试听音频/文本与合成无关，不参与指纹。
 * 返回短 hash 而不是原始内容，避免把本地音频路径带进场景配置与日志。
 */

export type VoiceFingerprintContent = {
    type?: string;
    serverKey?: string;
    serverName?: string;
    serverVersion?: string;
    param?: Record<string, any>;
    promptUrl?: string;
    promptText?: string;
};

/** 键排序后的 JSON，保证同一份内容每次得到相同字符串 */
const stableStringify = (value: any): string => {
    if (value === null || typeof value !== "object") {
        return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(",")}]`;
    }
    const keys = Object.keys(value).sort();
    return `{${keys
        .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
        .join(",")}}`;
};

export const voiceContentFingerprint = (
    content: VoiceFingerprintContent | null | undefined,
): string => {
    const c = content || {};
    const payload = {
        type: c.type || "",
        serverKey: c.serverKey || "",
        serverName: c.serverName || "",
        serverVersion: c.serverVersion || "",
        param: c.param || {},
        promptUrl: c.promptUrl || "",
        promptText: c.promptText || "",
    };
    const text = stableStringify(payload);
    // FNV-1a 32-bit：够区分音色配置，碰撞概率可忽略
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
};
