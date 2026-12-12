import { StorageUtil } from "../../lib/storage";
import { useModelStore } from "../Model/store/model";

/** Model shared by every Agent generation panel. */
export const AGENT_MODEL_KEY = "ModelGenerator.agent";

export type AgentProviderPayload = {
    type: string;
    apiUrl: string;
    apiHost: string;
    apiPath: string;
    apiKey: string;
    modelId: string;
};

export const buildAgentProvider = (providerId: string, modelId: string) => {
    const modelStore = useModelStore();
    const provider = modelStore.providers.find(
        (item) => item.id === providerId,
    );
    const model = provider?.data.models.find((item) => item.id === modelId);
    return {
        provider: {
            type: provider?.type || "openai",
            apiUrl: provider?.apiUrl || "",
            apiHost: provider?.data.apiHost || "",
            apiPath: provider?.apiPath ?? "/v1",
            apiKey: provider?.data.apiKey || "",
            modelId: model?.id || modelId,
        } as AgentProviderPayload,
        providerRecord: provider,
        modelRecord: model,
    };
};

/** True when a provider|model pair is enabled and can call tools. */
export const isUsableAgentModel = (value: string) => {
    const [providerId, modelId] = String(value || "").split("|");
    if (!providerId || !modelId) return false;
    const modelStore = useModelStore();
    const provider = modelStore.providers.find(
        (item) => item.id === providerId,
    );
    if (!provider?.data?.enabled) return false;
    if (!(provider.data.apiHost || provider.apiUrl)) return false;
    const model = provider.data.models.find((item) => item.id === modelId);
    return Boolean(model?.enabled && model.caps?.tools !== false);
};

/** First enabled text model with a usable API address and optional filter. */
export const firstEnabledModel = (filter?: (model: any) => boolean) => {
    const modelStore = useModelStore();
    for (const provider of modelStore.providers) {
        if (!provider.data?.enabled) continue;
        if (!(provider.data.apiHost || provider.apiUrl)) continue;
        for (const model of provider.data.models || []) {
            if (!model.enabled) continue;
            if (filter && !filter(model)) continue;
            return `${provider.id}|${model.id}`;
        }
    }
    return "";
};

export const savedAgentModel = () =>
    String(StorageUtil.get(AGENT_MODEL_KEY, "") || "");
