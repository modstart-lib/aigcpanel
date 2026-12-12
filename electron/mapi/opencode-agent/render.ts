import { ipcRenderer } from "electron";

export type OpenCodeAgentProvider = {
    type: string;
    apiUrl: string;
    apiHost: string;
    apiPath: string;
    apiKey: string;
    modelId: string;
};

export type OpenCodeAgentFormItem = {
    name: string;
    label: string;
    type?: string;
};

export type OpenCodeAgentGenerateInput = {
    provider: OpenCodeAgentProvider;
    text: string;
    /** Inline data URLs attached to this turn. */
    images?: string[];
    businessId?: string;
    sceneTitle?: string;
    promptDefault?: string;
    systemPrompt?: string;
    currentValue?: string;
    formItems?: OpenCodeAgentFormItem[];
    opencodeSessionId?: string;
    directory?: string;
    title?: string;
    timeoutMs?: number;
    clientId?: string;
};

export type OpenCodeAgentSession = {
    id: string;
    title: string;
    metadata?: Record<string, any>;
    created?: number;
    updated?: number;
};

export type OpenCodeAgentProgressMessage = {
    id?: string;
    type?: string;
    content?: Array<{
        type: string;
        text?: string;
        name?: string;
        id?: string;
        durationMs?: number;
        state?: any;
    }>;
};

export type OpenCodeAgentGenerateResult = {
    ok: boolean;
    message: string;
    opencodeSessionId: string;
    appliedText?: string;
    error?: string;
};

export const generate = async (
    input: OpenCodeAgentGenerateInput,
): Promise<OpenCodeAgentGenerateResult> => {
    return ipcRenderer.invoke("opencodeAgent:generate", input);
};

export const sessionList = async (input: {
    businessId?: string;
}): Promise<{ sessions: OpenCodeAgentSession[] }> => {
    return ipcRenderer.invoke("opencodeAgent:sessionList", input);
};

export const sessionContext = async (input: {
    opencodeSessionId?: string;
}): Promise<{ messages: any[] }> => {
    return ipcRenderer.invoke("opencodeAgent:sessionContext", input);
};

export const sessionRemove = async (input: {
    opencodeSessionId?: string;
}): Promise<{ removed: boolean }> => {
    return ipcRenderer.invoke("opencodeAgent:sessionRemove", input);
};

export const interrupt = async (
    input: { clientId?: string } = {},
): Promise<{ ok: boolean }> => {
    return ipcRenderer.invoke("opencodeAgent:interrupt", input);
};

/** Live session parts while the agent works; returns an unsubscribe function. */
export const onProgress = (
    callback: (data: {
        clientId?: string;
        messages: OpenCodeAgentProgressMessage[];
    }) => void,
) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on("opencodeAgent:progress", listener);
    return () => {
        ipcRenderer.removeListener("opencodeAgent:progress", listener);
    };
};

export default {
    generate,
    sessionList,
    sessionContext,
    sessionRemove,
    interrupt,
    onProgress,
};
