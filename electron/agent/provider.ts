/**
 * Model injection for the OpenCode copywriting agent.
 * The app owns the model list, so the agent host is handed one
 * OpenAI-compatible provider per run instead of reading a global config.
 */
import { appHeaders } from "../../src/module/Model/provider/headers";
import { providerCompatibility } from "./provider-compat";

export type AgentProvider = {
    type: string;
    apiUrl: string;
    apiHost: string;
    apiPath: string;
    apiKey: string;
    modelId: string;
};

export const PROVIDER_ID = "aigcpanel";
export const MODEL_ID = "default";

export type SdkModules = {
    OpenCode: any;
    Plugin: any;
    Provider: any;
    Model: any;
};

/**
 * Load the SDK through a variable specifier so the CJS worker bundle keeps a
 * real dynamic import; rolling it into require() would fail on ESM-only packages.
 */
export const loadSdk = async (): Promise<SdkModules> => {
    const sdkPackage = "@opencode/sdk";
    const pluginPackage = "@opencode/plugin";
    try {
        const { OpenCode }: any = await import(sdkPackage);
        const { Plugin, Provider, Model }: any = await import(pluginPackage);
        return { OpenCode, Plugin, Provider, Model };
    } catch (error: any) {
        const message = String(error?.message || error);
        if (message.includes("@opencode")) {
            throw new Error(
                "OpenCode SDK 未安装：当前应用缺少 node_modules/@opencode。请在源码目录运行 npm install 后重新打包并安装。",
            );
        }
        throw error;
    }
};

export const resolveBaseUrl = (provider: AgentProvider) => {
    let url = (provider.apiHost || "").trim() || (provider.apiUrl || "").trim();
    url = url.replace(/\/+$/, "").replace(/\/chat\/completions(\?.*)?$/i, "");
    if (!url) return "";
    const apiPath = provider.apiPath ?? "/v1";
    if (!/\/v\d+[a-z0-9]*(\/|$)/i.test(url)) {
        url += apiPath;
    }
    return url;
};

export const createProviderPlugin = async (
    provider: AgentProvider,
    hint: string,
) => {
    const { Plugin, Provider, Model } = await loadSdk();
    const modelId = provider.modelId || MODEL_ID;
    const baseURL = resolveBaseUrl(provider);
    if (!baseURL) {
        throw new Error(hint || "Model API host is empty");
    }
    const compatibility = providerCompatibility(baseURL);
    return Plugin.define({
        id: "aigcpanel-provider",
        async setup(ctx: any) {
            await ctx.provider.transform((editor: any) => {
                editor.add({
                    info: {
                        ...Provider.Info.empty(Provider.ID.make(PROVIDER_ID)),
                        name: "AIGCPanel",
                        activation: "enabled",
                        package: "@opencode/ai/providers/openai-compatible",
                        ...(compatibility ? { compatibility } : {}),
                        settings: {
                            baseURL,
                            apiKey: provider.apiKey,
                            timeout: 120000,
                        },
                        request: {
                            settings: {},
                            headers: {
                                ...(provider.apiKey
                                    ? {
                                          Authorization: `Bearer ${provider.apiKey}`,
                                      }
                                    : {}),
                                ...appHeaders(baseURL),
                            },
                            body: {},
                        },
                    },
                    models: [
                        {
                            ...Model.Info.default(
                                Provider.ID.make(PROVIDER_ID),
                                Model.ID.make(modelId),
                            ),
                            name: modelId,
                        },
                    ],
                });
            });
        },
    });
};
