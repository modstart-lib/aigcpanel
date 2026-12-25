/**
 * Main-process side of the agent worker fetch bridge.
 * `net.fetch` runs in Chromium's network stack, so model requests follow the
 * same system proxy / PAC / DNS rules as the renderer connection test.
 */
import { net } from "electron";
import { Log } from "../log/main";

type Send = (message: Record<string, any>) => void;

const active = new Map<string, AbortController>();

const safeUrl = (value: any) => {
    try {
        const url = new URL(String(value));
        return `${url.origin}${url.pathname}`;
    } catch {
        return "";
    }
};

const reply = (send: Send, message: Record<string, any>) => {
    try {
        send({ __agentFetch: true, ...message });
    } catch {}
};

const forwardHeaders = (headers: Headers) => {
    const pairs: Array<[string, string]> = [];
    headers.forEach((value, key) => pairs.push([key, value]));
    return pairs;
};

/** Map Chromium net errors to the Node-style codes OpenCode's retry classifier expects. */
const netErrorCode = (message: string) => {
    if (/ERR_NAME_NOT_RESOLVED|ERR_DNS_/.test(message)) return "ENOTFOUND";
    if (/ERR_CONNECTION_REFUSED|ERR_PROXY_CONNECTION_FAILED/.test(message)) {
        return "ECONNREFUSED";
    }
    if (/ERR_CONNECTION_TIMED_OUT|ERR_TIMED_OUT/.test(message)) {
        return "ETIMEDOUT";
    }
    if (
        /ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_ADDRESS_UNREACHABLE/.test(
            message,
        )
    ) {
        return "ENETUNREACH";
    }
    return "";
};

export const handleAgentFetchMessage = (message: any, send: Send) => {
    if (!message?.__agentFetch) return false;
    if (message.type === "abort") {
        active.get(String(message.id))?.abort();
        active.delete(String(message.id));
        return true;
    }
    if (message.type !== "request") return true;
    const id = String(message.id);
    const url = safeUrl(message.url);
    const method = message.method || "GET";
    const startedAt = Date.now();
    const controller = new AbortController();
    active.set(id, controller);
    void (async () => {
        try {
            const response = await net.fetch(String(message.url), {
                method,
                headers: message.headers || {},
                body: message.body,
                redirect: message.redirect || "follow",
                signal: controller.signal,
            });
            if (method === "POST") {
                Log.info("OpenCodeAgent.Fetch", {
                    url,
                    method,
                    status: response.status,
                    duration: Date.now() - startedAt,
                });
            }
            reply(send, {
                type: "headers",
                id,
                status: response.status,
                statusText: response.statusText,
                headers: forwardHeaders(response.headers),
            });
            const reader = response.body?.getReader();
            if (reader) {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (value?.byteLength) {
                        reply(send, { type: "chunk", id, chunk: value });
                    }
                }
            }
            reply(send, { type: "end", id });
        } catch (error: any) {
            const text = String(error?.message || error);
            if (!controller.signal.aborted && method !== "GET") {
                Log.error("OpenCodeAgent.FetchFailed", {
                    url,
                    method,
                    duration: Date.now() - startedAt,
                    message: text,
                });
            }
            reply(send, {
                type: "error",
                id,
                message: text,
                code: netErrorCode(text),
            });
        } finally {
            if (active.get(id) === controller) active.delete(id);
        }
    })();
    return true;
};

export const abortAgentFetches = () => {
    active.forEach((controller) => {
        try {
            controller.abort();
        } catch {}
    });
    active.clear();
};
