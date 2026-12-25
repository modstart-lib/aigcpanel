/**
 * OpenCode agent worker (Electron utility process).
 * The worker owns the SDK host; the main process only handles lifecycle and IPC.
 */
type WorkerRequest = {
    id: string;
    kind:
        | "generate"
        | "sessionList"
        | "sessionContext"
        | "sessionRemove"
        | "interrupt";
    payload?: any;
};

type WorkerResponse = { id: string; ok: boolean; result?: any; error?: string };

const parentPort = (process as any).parentPort;
const respond = (message: WorkerResponse) => parentPort?.postMessage(message);

let queue: Promise<any> = Promise.resolve();
const enqueue = (task: () => Promise<any>) => {
    const result = queue.then(task, task);
    queue = result.then(
        () => undefined,
        () => undefined,
    );
    return result;
};

/** The run that currently owns the model stream, interrupted out of band. */
let activeAbort: (() => Promise<void>) | null = null;
let activeAborted = false;
let activeClientId = "";
/** Stop requests that arrive before their generate job reaches the worker queue. */
const abortedClients = new Set<string>();

const beginRun = (clientId?: string) => {
    activeClientId = String(clientId || "");
    activeAborted = Boolean(
        activeClientId && abortedClients.has(activeClientId),
    );
    if (activeClientId) abortedClients.delete(activeClientId);
};

const interruptActive = async (clientId?: string) => {
    const target = String(clientId || "");
    if (!target || target === activeClientId) {
        activeAborted = true;
        if (!activeAbort) return { ok: false };
        await activeAbort();
        return { ok: true };
    }
    abortedClients.add(target);
    return { ok: true };
};

const runOptions = (request: WorkerRequest) => ({
    dataRoot: request.payload?.dataRoot,
    onProgress: (messages: any[]) =>
        parentPort?.postMessage({ id: request.id, progress: messages }),
    isAborted: () => activeAborted,
    onAbortHandle: (handle: (() => Promise<void>) | null) => {
        activeAbort = handle;
    },
});

const handle = async (request: WorkerRequest) => {
    const dataRoot = String(request.payload?.dataRoot || "");
    switch (request.kind) {
        case "generate": {
            beginRun(request.payload?.clientId);
            activeAbort = null;
            const { runCopywritingAgent } = await import("./copywriting");
            return await runCopywritingAgent(
                request.payload,
                runOptions(request),
            );
        }
        case "sessionList": {
            const { sessionList } = await import("./copywriting");
            return {
                sessions: await sessionList(
                    dataRoot,
                    request.payload?.businessId ?? "",
                ),
            };
        }
        case "sessionContext": {
            const { sessionContext } = await import("./copywriting");
            return {
                messages: await sessionContext(
                    dataRoot,
                    String(request.payload?.opencodeSessionId || ""),
                ),
            };
        }
        case "sessionRemove": {
            const { sessionRemove } = await import("./copywriting");
            return {
                removed: await sessionRemove(
                    dataRoot,
                    String(request.payload?.opencodeSessionId || ""),
                ),
            };
        }
        default:
            throw new Error(`Unknown worker request: ${(request as any).kind}`);
    }
};

parentPort?.on("message", (event: any) => {
    const request = (event?.data ?? event) as WorkerRequest;
    // Fetch bridge chunks/headers are handled by the fetch module's listener.
    if ((request as any)?.__agentFetch) return;
    // Interrupt must bypass the serial queue: the running request owns the queue.
    if (request.kind === "interrupt") {
        void interruptActive(request.payload?.clientId).then(
            (result) => respond({ id: request.id, ok: true, result }),
            (error) =>
                respond({
                    id: request.id,
                    ok: false,
                    error: String(error?.stack || error),
                }),
        );
        return;
    }
    void enqueue(() => handle(request)).then(
        (result) => respond({ id: request.id, ok: true, result }),
        (error) =>
            respond({
                id: request.id,
                ok: false,
                error: String(error?.stack || error),
            }),
    );
});
