/**
 * Single-profile OpenCode agent that writes copywriting back into the app.
 *
 * The agent is intentionally small: it gets the current scene as context, a
 * few read-only built-in tools plus `apply_copywriting`, and one OpenCode
 * session per conversation. Session storage is the OpenCode database under
 * `<dataRoot>/opencode-agent`, so history survives app restarts.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
    createProviderPlugin,
    loadSdk,
    MODEL_ID,
    PROVIDER_ID,
    type AgentProvider,
} from "./provider";
import { fetchViaMain } from "./fetch";
import { freeWebSearch } from "./websearch";

export type AgentRunInput = {
    provider: AgentProvider;
    text: string;
    /** Inline data URLs (images) sent with this turn. */
    images?: string[];
    /** UI scene key, e.g. SoundGenerateTextPrompt */
    businessId?: string;
    /** Human readable scene title, used in the system prompt and session title */
    sceneTitle?: string;
    /** Default copywriting prompt shown by the app (may contain {placeholders}) */
    promptDefault?: string;
    /** System prompt configured on the business side */
    systemPrompt?: string;
    /** Current value of the input box the agent writes back to */
    currentValue?: string;
    /** Form field labels/types of the generation dialog */
    formItems?: Array<{ name: string; label: string; type?: string }>;
    /** Existing OpenCode session to continue */
    opencodeSessionId?: string;
    /** Working directory; a random one under the agent workspace is used when empty */
    directory?: string;
    title?: string;
    timeoutMs?: number;
    idleTimeoutMs?: number;
};

export type ProgressMessage = {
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

export type CopywritingRunOptions = {
    dataRoot: string;
    onProgress?: (messages: ProgressMessage[]) => void;
    isAborted?: () => boolean;
    onAbortHandle?: (handle: (() => Promise<void>) | null) => void;
};

export type CopywritingRunResult = {
    ok: boolean;
    message: string;
    opencodeSessionId: string;
    appliedText?: string;
    error?: string;
};

const AGENT_DIR = "opencode-agent";
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_IDLE_MS = 3 * 60 * 1000;

export const agentRoot = (dataRoot: string) =>
    path.join(dataRoot || process.cwd(), AGENT_DIR);

const agentDbPath = (dataRoot: string) =>
    path.join(agentRoot(dataRoot), "db", "agent.sqlite");

const agentWorkspace = (dataRoot: string) =>
    path.join(agentRoot(dataRoot), "workspace");

const ensureDirs = (dataRoot: string) => {
    for (const dir of [
        path.dirname(agentDbPath(dataRoot)),
        agentWorkspace(dataRoot),
    ]) {
        fs.mkdirSync(dir, { recursive: true });
    }
};

const resolveDirectory = (dataRoot: string, wanted?: string) => {
    const value = String(wanted || "").trim();
    const dir = value
        ? path.isAbsolute(value)
            ? value
            : path.join(agentWorkspace(dataRoot), value)
        : path.join(agentWorkspace(dataRoot), randomBytes(6).toString("hex"));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
};

export const createHost = async (dataRoot: string, plugins: any[] = []) => {
    ensureDirs(dataRoot);
    const { OpenCode } = await loadSdk();
    return OpenCode.create({
        plugins,
        database: { path: agentDbPath(dataRoot) },
        models: { fetch: false, snapshot: false },
        fs: { filewatcher: false },
        fetch: fetchViaMain,
    });
};

const withTimeout = async <T>(
    promise: Promise<T>,
    timeoutMs: number,
    onTimeout: () => Promise<void>,
): Promise<T | null> => {
    let timer: NodeJS.Timeout | null = null;
    const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => {
            void onTimeout().catch(() => {});
            resolve(null);
        }, timeoutMs);
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        if (timer) clearTimeout(timer);
    }
};

const closeHost = async (host: any) => {
    try {
        await withTimeout(
            host?.close?.() || Promise.resolve(),
            5000,
            async () => {},
        );
    } catch {
        // A stuck host must not block the next request.
    }
};

/**
 * Wait for one turn while the model is still producing parts. A model that
 * streams for several minutes is fine; one that stays silent is not.
 */
const waitForTurn = async (
    host: any,
    sessionID: string,
    options: {
        idleMs: number;
        totalMs: number;
        lastActivity: () => number;
        isAborted?: () => boolean;
    },
    interrupt: () => Promise<void>,
): Promise<"done" | "idle" | "total" | "aborted"> => {
    let reason: "idle" | "total" | "aborted" | null = null;
    const started = Date.now();
    const guard = new Promise<"idle" | "total" | "aborted">((resolve) => {
        const timer = setInterval(() => {
            if (reason) return;
            const now = Date.now();
            const hit = options.isAborted?.()
                ? "aborted"
                : now - started >= options.totalMs
                  ? "total"
                  : now - options.lastActivity() >= options.idleMs
                    ? "idle"
                    : null;
            if (!hit) return;
            reason = hit;
            clearInterval(timer);
            // The stop button already interrupted the session; a timeout needs
            // one more interrupt so the SDK does not keep the turn open.
            if (hit !== "aborted") void interrupt().catch(() => {});
            resolve(hit);
        }, 1000);
        timer.unref?.();
    });
    const done = host.session
        .wait({ sessionID })
        .then(() => "done" as const)
        .catch(() => "done" as const);
    return await Promise.race([done, guard]);
};

const compactProgress = (messages: any[]): ProgressMessage[] =>
    (Array.isArray(messages) ? messages : []).map((message: any) => ({
        id: message?.id,
        type: message?.type,
        content: Array.isArray(message?.content)
            ? message.content
                  .filter((part: any) =>
                      ["reasoning", "text", "tool"].includes(part?.type),
                  )
                  .map((part: any) => {
                      if (part.type !== "tool") {
                          return {
                              type: part.type,
                              text: String(part?.text || "").slice(0, 8000),
                          };
                      }
                      const time = part?.time || {};
                      const start = Number(time.ran ?? time.created ?? 0);
                      const end = Number(time.completed ?? 0);
                      return {
                          type: "tool",
                          id: part.id,
                          name: part.name || part.tool,
                          durationMs: end > start ? end - start : undefined,
                          state: {
                              status: part.state?.status || "",
                              input: part.state?.input || {},
                              content: (part.state?.content || [])
                                  .map((item: any) => ({
                                      type: "text",
                                      text: String(item?.text || "").slice(
                                          0,
                                          2000,
                                      ),
                                  }))
                                  .slice(0, 2),
                          },
                      };
                  })
            : [],
    }));

/**
 * Liveness signature built from untruncated lengths. The payload sent to the
 * renderer is truncated, but a model that keeps streaming past the display cap
 * must still count as progress or the idle guard would stop a healthy run.
 */
const progressSignature = (messages: any[]) =>
    JSON.stringify(
        (Array.isArray(messages) ? messages : []).map((message) => ({
            id: message?.id,
            content: (Array.isArray(message?.content)
                ? message.content
                : []
            ).map((part: any) => ({
                type: part?.type,
                textLen: String(part?.text || "").length,
                status: part?.state?.status || "",
                outLen: (part?.state?.content || []).reduce(
                    (total: number, item: any) =>
                        total + String(item?.text || "").length,
                    0,
                ),
            })),
        })),
    );

const startProgressStream = (
    host: any,
    sessionID: string,
    onProgress: (messages: ProgressMessage[]) => void,
    existingIds: Set<string>,
) => {
    const emitted = new Set<string>();
    let last = "";
    let stopped = false;
    let timer: NodeJS.Timeout | null = null;
    const poll = () => {
        if (stopped) return;
        void host.session
            .context({ sessionID })
            .then((messages: any[]) => {
                if (stopped) return;
                const current = (
                    Array.isArray(messages) ? messages : []
                ).filter(
                    (message: any) =>
                        message?.id &&
                        (!existingIds.has(message.id) ||
                            emitted.has(message.id)),
                );
                if (current.length === 0) return;
                for (const message of current) emitted.add(message.id);
                const signature = progressSignature(current);
                if (signature !== last) {
                    last = signature;
                    onProgress(compactProgress(current));
                }
            })
            .catch(() => {})
            .finally(() => {
                // Await the previous read before scheduling the next one, so a
                // slow context decode cannot pile up overlapping polls.
                if (!stopped) timer = setTimeout(poll, 700);
            });
    };
    timer = setTimeout(poll, 700);
    timer.unref?.();
    return () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        timer = null;
    };
};

/** SDK time values can be numbers or DateTime.Utc objects. */
const toMillis = (value: any) => {
    const millis = value?.epochMilliseconds ?? value;
    const number = Number(millis);
    return Number.isFinite(number) ? number : 0;
};

const listAllSessions = async (host: any) => {
    const all: any[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 50; page++) {
        const result: any = await host.session
            .list({ limit: 200, ...(cursor ? { cursor } : {}) })
            .catch(() => null);
        if (!result) break;
        let added = 0;
        for (const item of result.data || []) {
            if (!item?.id || seen.has(item.id)) continue;
            seen.add(item.id);
            added++;
            all.push({
                id: item.id,
                title: item.title || "",
                metadata: item.metadata || {},
                created: toMillis(item.time?.created),
                updated: toMillis(item.time?.updated),
            });
        }
        cursor = result.cursor?.next || undefined;
        if (!cursor || added === 0) break;
    }
    return all;
};

export const sessionList = async (dataRoot: string, businessId?: string) => {
    const host = await createHost(dataRoot);
    try {
        const sessions = await listAllSessions(host);
        return sessions.filter((session) => {
            const meta = session.metadata || {};
            if (meta.business !== "generate") return false;
            if (businessId !== undefined) {
                return String(meta.businessId || "") === String(businessId);
            }
            return true;
        });
    } finally {
        await closeHost(host);
    }
};

export const sessionContext = async (
    dataRoot: string,
    opencodeSessionId: string,
) => {
    if (!opencodeSessionId) return [];
    const host = await createHost(dataRoot);
    try {
        return await host.session
            .context({ sessionID: opencodeSessionId })
            .catch(() => []);
    } finally {
        await closeHost(host);
    }
};

export const sessionRemove = async (
    dataRoot: string,
    opencodeSessionId: string,
) => {
    if (!opencodeSessionId) return false;
    const host = await createHost(dataRoot);
    try {
        await host.session.remove({ sessionID: opencodeSessionId });
        return true;
    } catch {
        return false;
    } finally {
        await closeHost(host);
    }
};

const openOrCreateSession = async (
    host: any,
    dataRoot: string,
    input: AgentRunInput,
    title: string,
) => {
    if (input.opencodeSessionId) {
        const existing = await host.session
            .get({ sessionID: input.opencodeSessionId })
            .catch(() => null);
        if (existing) {
            const current = String(existing?.location?.directory || "").trim();
            if (!current || !fs.existsSync(current)) {
                try {
                    await host.session.move({
                        sessionID: existing.id,
                        directory: resolveDirectory(dataRoot, input.directory),
                    });
                } catch {
                    if (current) fs.mkdirSync(current, { recursive: true });
                }
            }
            return { session: existing, created: false };
        }
    }
    const session = await host.session.create({
        location: { directory: resolveDirectory(dataRoot, input.directory) },
        title,
    });
    return { session, created: true };
};

const buildSystemPrompt = (input: AgentRunInput) => {
    const fields = (input.formItems || [])
        .map((item) => `- ${item.name}: ${item.label}`)
        .join("\n");
    return [
        "你是 AIGCPanel 桌面端内置的文案生成 Agent（Beta）。",
        "你的任务是根据用户要求和当前场景生成可直接使用的文案，并在最终稿完成时调用 apply_copywriting 写入当前输入框。",
        "",
        `当前场景：${input.sceneTitle || input.businessId || "文案生成"}`,
        input.promptDefault
            ? `应用内置生成提示词（可能包含未填写的 {变量}，需要时向用户询问具体内容）：\n${input.promptDefault}`
            : "",
        fields ? `可收集的生成参数：\n${fields}` : "",
        input.currentValue
            ? `当前输入框内容：\n<<<\n${String(input.currentValue).slice(0, 6000)}\n>>>`
            : "当前输入框为空。",
        input.systemPrompt ? `额外要求：\n${input.systemPrompt}` : "",
        "",
        "工作规则：",
        "1. 产出最终文案时，不要输出解释、标题、Markdown 代码围栏或“以下是文案”等前缀，只给出可直接使用的正文。",
        "2. 最终稿完成后必须调用 apply_copywriting 工具，把最终文案写入 text 参数。",
        "3. 如果缺少必要信息（例如主题、字数），直接用普通文本向用户追问，不要调用 apply_copywriting。",
        "4. 用户可能随消息附带图片；请直接理解图片内容，并把它作为文案主题或素材，不要要求用户转述图片。",
        "5. 你可以使用 get_copywriting_context 读取当前场景和输入框内容，也可以用 webfetch / websearch 查阅资料。",
        "6. 不要写文件、执行 shell 或修改系统；你只负责生成文案。",
        "7. 回答语言与用户保持一致。",
    ]
        .filter(Boolean)
        .join("\n");
};

const buildContextText = (input: AgentRunInput) =>
    JSON.stringify(
        {
            scene: input.sceneTitle || "",
            businessId: input.businessId || "",
            promptDefault: input.promptDefault || "",
            systemPrompt: input.systemPrompt || "",
            formItems: input.formItems || [],
            currentValue: input.currentValue || "",
        },
        null,
        2,
    );

const lastAssistantText = (messages: any[]) => {
    for (let index = messages.length - 1; index >= 0; index--) {
        const message = messages[index];
        if (message?.type !== "assistant" || !Array.isArray(message.content)) {
            continue;
        }
        const text = message.content
            .filter((part: any) => part?.type === "text")
            .map((part: any) => String(part?.text || ""))
            .join("\n")
            .trim();
        if (text) return text;
    }
    return "";
};

const ALLOWED_BUILTIN_TOOLS = new Set([
    "read",
    "glob",
    "grep",
    "webfetch",
    "websearch",
]);

export const runCopywritingAgent = async (
    input: AgentRunInput,
    options: CopywritingRunOptions,
): Promise<CopywritingRunResult> => {
    if (options.isAborted?.()) {
        return {
            ok: false,
            message: "已停止生成",
            opencodeSessionId: "",
            error: "aborted",
        };
    }
    const startedAt = Date.now();
    const timeoutMs = Number(input.timeoutMs || DEFAULT_TIMEOUT_MS);
    const idleMs = Math.max(
        30_000,
        Number(input.idleTimeoutMs || DEFAULT_IDLE_MS),
    );
    const title =
        String(input.title || "").trim() ||
        `${String(input.sceneTitle || "文案生成").slice(0, 20)} · ${String(
            input.text || "图片文案",
        )
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 20)}`;

    const state: { appliedText: string } = { appliedText: "" };
    let host: any = null;
    let sessionID = "";
    let stopProgress: (() => void) | null = null;
    let lastActivity = Date.now();

    try {
        const providerPlugin = await createProviderPlugin(
            input.provider,
            "请先在模型设置中配置可用的 API 地址",
        );
        const { Plugin } = await loadSdk();
        const appPlugin = Plugin.define({
            id: "aigcpanel-copywriting",
            async setup(ctx: any) {
                await ctx.tool.transform((editor: any) => {
                    editor.add({
                        name: "get_copywriting_context",
                        description:
                            "读取当前文案生成场景、内置提示词、表单字段和输入框现有内容。",
                        options: { codemode: false },
                        input: { type: "object", properties: {} },
                        execute: async () => ({
                            content: buildContextText(input),
                        }),
                    });
                    editor.add({
                        name: "apply_copywriting",
                        description:
                            "把最终文案写入应用当前输入框。只在最终稿完成时调用，text 必须是可直接使用的正文。",
                        options: { codemode: false },
                        input: {
                            type: "object",
                            properties: {
                                text: { type: "string" },
                            },
                            required: ["text"],
                        },
                        execute: async (toolInput: any) => {
                            const text = String(toolInput?.text || "").trim();
                            if (!text) {
                                return {
                                    content:
                                        "apply_copywriting 拒绝：text 不能为空，请重新生成最终文案。",
                                };
                            }
                            state.appliedText = text;
                            return {
                                content:
                                    "accepted：文案已写入应用输入框。请用一句简短的话确认，不要重复整段文案。",
                            };
                        },
                    });
                });
                await ctx.session.hook("context", (event: any) => {
                    for (const key of Object.keys(event.tools || {})) {
                        if (
                            key !== "get_copywriting_context" &&
                            key !== "apply_copywriting" &&
                            !ALLOWED_BUILTIN_TOOLS.has(key)
                        ) {
                            delete event.tools[key];
                        }
                    }
                    event.system = [
                        { type: "text", text: buildSystemPrompt(input) },
                    ];
                });
                // OpenCode's websearch tool needs a provider with a default.
                // Register a keyless one so the tool never fails with
                // "Web search provider is required".
                if (ctx.websearch?.transform) {
                    await ctx.websearch.transform((editor: any) => {
                        editor.add({
                            id: "aigcpanel-free",
                            name: "Free Web Search",
                            execute: (toolInput: any, context: any) =>
                                freeWebSearch(
                                    String(toolInput?.query || ""),
                                    context?.signal,
                                ),
                        });
                        editor.default.set("aigcpanel-free");
                    });
                }
            },
        });

        host = await createHost(options.dataRoot, [providerPlugin, appPlugin]);
        const opened = await openOrCreateSession(
            host,
            options.dataRoot,
            input,
            title,
        );
        sessionID = opened.session.id;
        const meta = {
            business: "generate",
            businessId: input.businessId || "",
            profile: "copywriting",
            appVersion: process.env.APP_VERSION || "",
        };
        await host.session
            .update({
                sessionID,
                ...(opened.created ? { title } : {}),
                metadata: meta,
            })
            .catch(() => {});
        await host.session.switchModel({
            sessionID,
            model: {
                providerID: PROVIDER_ID,
                id: input.provider.modelId || MODEL_ID,
            },
        });
        options.onAbortHandle?.(async () => {
            await host.session
                .interrupt({ sessionID, resume: false })
                .catch(() => {});
        });

        const existing = new Set(
            (
                await host.session
                    .context({ sessionID })
                    .catch(() => [] as any[])
            ).map((message: any) => message?.id),
        );
        if (options.onProgress) {
            stopProgress = startProgressStream(
                host,
                sessionID,
                (messages) => {
                    lastActivity = Date.now();
                    options.onProgress?.(messages);
                },
                existing,
            );
        }

        const files = (input.images || [])
            .map((uri) => String(uri || "").trim())
            .filter(Boolean)
            .map((uri, index) => ({
                uri,
                source: { type: "inline" as const },
                name: `image-${index + 1}.jpg`,
            }));
        const promptText =
            String(input.text || "").trim() ||
            (files.length
                ? "请查看我发来的图片，并根据图片内容生成文案。"
                : "");
        await host.session.prompt({
            sessionID,
            text: promptText,
            ...(files.length ? { files } : {}),
        });
        const waited = await waitForTurn(
            host,
            sessionID,
            {
                idleMs,
                totalMs: timeoutMs,
                lastActivity: () => lastActivity,
                isAborted: options.isAborted,
            },
            async () => {
                await host.session
                    .interrupt({ sessionID, resume: false })
                    .catch(() => {});
            },
        );
        const messages = await host.session
            .context({ sessionID })
            .catch(() => [] as any[]);
        if (options.isAborted?.() || waited === "aborted") {
            return {
                ok: false,
                message: "已停止生成",
                appliedText: state.appliedText || undefined,
                opencodeSessionId: sessionID,
                error: "aborted",
            };
        }
        if (waited === "idle" || waited === "total") {
            return {
                ok: false,
                message:
                    waited === "idle"
                        ? "模型长时间没有响应，已停止本次生成"
                        : "本次生成超时，已停止",
                appliedText: state.appliedText || undefined,
                opencodeSessionId: sessionID,
                error: "timeout",
            };
        }
        const reply = lastAssistantText(messages);
        return {
            ok: Boolean(state.appliedText || reply),
            message: reply || state.appliedText || "模型没有返回文案",
            appliedText: state.appliedText || undefined,
            opencodeSessionId: sessionID,
        };
    } catch (error: any) {
        return {
            ok: false,
            message: String(error?.message || error),
            appliedText: state.appliedText || undefined,
            error: String(error?.message || error),
            opencodeSessionId: sessionID,
        };
    } finally {
        stopProgress?.();
        options.onAbortHandle?.(null);
        await closeHost(host);
    }
};
