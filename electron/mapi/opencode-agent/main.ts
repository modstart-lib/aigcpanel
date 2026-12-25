/**
 * Main-process bridge to the OpenCode copywriting agent worker.
 * The worker keeps the SDK host out of the renderer and in an isolated HOME.
 */
import { ipcMain, utilityProcess, type UtilityProcess } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AppEnv } from "../env";
import { Log } from "../log/main";
import { abortAgentFetches, handleAgentFetchMessage } from "./fetch";

type Pending = {
    resolve: (value: any) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
    sender?: Electron.WebContents;
    clientId?: string;
};

const WORKER_IDLE_MS = 5 * 60 * 1000;
const WORKER_TIMEOUT_MS = 10 * 60 * 1000;

const workerTimeoutFor = (payload: any) => {
    const requestMs = Number(payload?.timeoutMs || 0);
    return Math.max(WORKER_TIMEOUT_MS, requestMs + 120 * 1000);
};

let worker: UtilityProcess | null = null;
let sequence = 0;
let idleTimer: NodeJS.Timeout | null = null;
const pending = new Map<string, Pending>();

const agentRoot = () =>
    path.join(AppEnv.dataRoot || process.cwd(), "opencode-agent");

const workerEntry = () =>
    path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "agent",
        "worker.cjs",
    );

const AGENT_PERMISSION: Record<string, "allow" | "deny"> = {
    edit: "deny",
    read: "allow",
    shell: "deny",
    glob: "allow",
    grep: "allow",
    external_directory: "deny",
    subagent: "deny",
    question: "deny",
};

const ensureAgentPermissions = (configFile: string) => {
    let config: Record<string, any> = {};
    try {
        config = JSON.parse(fs.readFileSync(configFile, "utf8")) || {};
    } catch {
        // A missing or broken config is recreated below.
    }
    const permission =
        config.permission && typeof config.permission === "object"
            ? config.permission
            : {};
    config.$schema = config.$schema || "https://opencode.ai/config.json";
    config.permission = { ...AGENT_PERMISSION, ...permission };
    fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
};

/**
 * The worker gets its own HOME so the user's OpenCode settings and plugins do
 * not leak into the app, while the SDK still finds the bundled runtime.
 */
const prepareDirs = (root: string) => {
    const home = path.join(root, "home");
    const config = path.join(home, ".config");
    const env: Record<string, string> = {
        HOME: home,
        XDG_CONFIG_HOME: config,
        XDG_DATA_HOME: path.join(home, ".local", "share"),
        XDG_STATE_HOME: path.join(home, ".local", "state"),
        XDG_CACHE_HOME: path.join(home, ".cache"),
    };
    if (process.platform === "win32") {
        // Windows keeps the real profile in USERPROFILE; only redirect the SDK
        // global home, otherwise adb keys and bundled runtimes break.
        env.OPENCODE_TEST_HOME = home;
    }
    for (const dir of [
        root,
        home,
        path.join(config, "opencode"),
        env.XDG_DATA_HOME,
        env.XDG_STATE_HOME,
        env.XDG_CACHE_HOME,
        path.join(root, "workspace"),
        path.join(root, "db"),
    ]) {
        fs.mkdirSync(dir, { recursive: true });
    }
    ensureAgentPermissions(path.join(config, "opencode", "opencode.json"));
    return env;
};

const rejectPending = (message: string) => {
    for (const item of Array.from(pending.values())) {
        clearTimeout(item.timer);
        item.reject(new Error(message));
    }
    pending.clear();
};

const ensureWorker = () => {
    if (worker) return worker;
    const root = agentRoot();
    const env = prepareDirs(root);
    const child = utilityProcess.fork(workerEntry(), [], {
        serviceName: "aigcpanel-opencode-agent",
        env: { ...process.env, ...env },
    });
    child.on("message", (message: any) => {
        if (message?.__agentFetch) {
            handleAgentFetchMessage(message, (reply) => {
                try {
                    child.postMessage(reply);
                } catch {}
            });
            return;
        }
        if (message?.progress) {
            const progressItem = pending.get(message.id);
            if (progressItem?.sender && !progressItem.sender.isDestroyed()) {
                progressItem.sender.send("opencodeAgent:progress", {
                    clientId: progressItem.clientId,
                    messages: message.progress,
                });
            }
            return;
        }
        const item = pending.get(message?.id);
        if (!item) return;
        clearTimeout(item.timer);
        pending.delete(message.id);
        if (message.ok) {
            item.resolve(message.result);
        } else {
            item.reject(new Error(message.error || "OpenCode agent failed"));
        }
    });
    child.on("exit", (code) => {
        Log.info("OpenCodeAgent.WorkerExit", { code });
        if (worker === child) worker = null;
        abortAgentFetches();
        rejectPending(`OpenCode agent worker exited (${code})`);
    });
    child.stdout?.on("data", (data) =>
        Log.info("OpenCodeAgent.Stdout", String(data).trim()),
    );
    child.stderr?.on("data", (data) =>
        Log.error("OpenCodeAgent.Stderr", String(data).trim()),
    );
    worker = child;
    return child;
};

const scheduleIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
        idleTimer = null;
        if (worker) {
            Log.info("OpenCodeAgent.IdleExit");
            worker.kill();
            worker = null;
        }
    }, WORKER_IDLE_MS);
    idleTimer.unref?.();
};

const request = async (
    kind:
        | "generate"
        | "sessionList"
        | "sessionContext"
        | "sessionRemove"
        | "interrupt",
    payload: any,
    sender?: Electron.WebContents,
) => {
    if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
    }
    const child = ensureWorker();
    const id = `agent_${Date.now()}_${++sequence}`;
    const startedAt = Date.now();
    // A reloaded or crashed renderer must not leave an orphaned generation
    // blocking the worker queue for every later session operation.
    let senderListener: (() => void) | null = null;
    if (sender) {
        senderListener = () => {
            for (const [pendingId, item] of Array.from(pending.entries())) {
                if (item.sender !== sender) continue;
                clearTimeout(item.timer);
                pending.delete(pendingId);
                item.reject(new Error("Renderer destroyed"));
            }
            if (payload?.clientId) {
                void request("interrupt", {
                    clientId: payload.clientId,
                }).catch(() => {});
            }
        };
        sender.once("destroyed", senderListener);
    }
    try {
        const result = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error("OpenCode agent timeout"));
            }, workerTimeoutFor(payload));
            pending.set(id, {
                resolve,
                reject,
                timer,
                sender,
                clientId: payload?.clientId,
            });
            child.postMessage({
                id,
                kind,
                payload: {
                    ...payload,
                    dataRoot: AppEnv.dataRoot || process.cwd(),
                },
            });
        });
        Log.info("OpenCodeAgent.Request", {
            kind,
            duration: Date.now() - startedAt,
        });
        return result;
    } catch (error: any) {
        Log.error("OpenCodeAgent.RequestFailed", {
            kind,
            duration: Date.now() - startedAt,
            message: String(error?.message || error),
        });
        throw error;
    } finally {
        if (sender && senderListener) {
            sender.removeListener("destroyed", senderListener);
        }
        scheduleIdle();
    }
};

export const OpenCodeAgent = {
    generate(payload: any, sender?: Electron.WebContents) {
        return request("generate", payload, sender);
    },
    sessionList(payload: { businessId?: string }) {
        return request("sessionList", payload);
    },
    sessionContext(payload: { opencodeSessionId?: string }) {
        return request("sessionContext", payload);
    },
    sessionRemove(payload: { opencodeSessionId?: string }) {
        return request("sessionRemove", payload);
    },
    interrupt(payload: { clientId?: string } = {}) {
        return request("interrupt", payload);
    },
    register() {
        ipcMain.handle("opencodeAgent:generate", async (event, input) =>
            request("generate", input, event.sender),
        );
        ipcMain.handle("opencodeAgent:sessionList", async (_event, input) =>
            request("sessionList", input),
        );
        ipcMain.handle("opencodeAgent:sessionContext", async (_event, input) =>
            request("sessionContext", input),
        );
        ipcMain.handle("opencodeAgent:sessionRemove", async (_event, input) =>
            request("sessionRemove", input),
        );
        ipcMain.handle("opencodeAgent:interrupt", async (_event, input) =>
            request("interrupt", input),
        );
    },
    destroy() {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = null;
        abortAgentFetches();
        rejectPending("OpenCode agent destroyed");
        if (worker) {
            worker.kill();
            worker = null;
        }
    },
};

export default OpenCodeAgent;
