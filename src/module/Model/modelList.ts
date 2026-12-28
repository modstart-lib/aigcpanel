import { ModelCaps } from "./types";

export type LiveModel = {
    id: string;
    name: string;
    group: string;
    caps: ModelCaps;
};

/** 解析服务商公开的模型列表，缺少 id 的条目会被忽略 */
export const parseModelList = (body: any): LiveModel[] => {
    const rows = Array.isArray(body?.data) ? body.data : [];
    return rows
        .filter((m: any) => m && typeof m.id === "string" && m.id)
        .map((m: any) => {
            const inputs = m.architecture?.input_modalities;
            const params = m.supported_parameters;
            return {
                id: m.id,
                name: typeof m.name === "string" && m.name ? m.name : m.id,
                group: m.id.split("/")[0],
                caps: {
                    vision: Array.isArray(inputs) && inputs.includes("image"),
                    tools: Array.isArray(params) && params.includes("tools"),
                },
            };
        });
};

const loaded: Record<string, LiveModel[]> = {};

/** 读取公开的模型列表（不发送 API Key），读取失败时返回空列表，下次打开会重试 */
export const fetchModelList = async (url: string): Promise<LiveModel[]> => {
    if (!loaded[url]) {
        try {
            const response = await fetch(url);
            if (!response.ok) return [];
            const models = parseModelList(await response.json());
            if (!models.length) return [];
            loaded[url] = models;
        } catch {
            return [];
        }
    }
    return loaded[url];
};
