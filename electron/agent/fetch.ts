/**
 * Worker-side fetch that forwards every request to the Electron main process.
 *
 * The agent worker is a utilityProcess with a plain Node runtime, so its own
 * fetch ignores the system proxy / PAC / Chromium DNS that the renderer (the
 * connection test in settings) uses. Forwarding to `net.fetch` in main keeps
 * both paths on the same Chromium network stack.
 */
type ParentPort = {
    postMessage: (message: any) => void;
    on: (event: string, listener: (event: any) => void) => void;
};

const parentPort = ((process as any).parentPort || null) as ParentPort | null;

type PendingFetch = {
    resolve: (response: Response) => void;
    reject: (error: Error) => void;
    controller: ReadableStreamDefaultController<Uint8Array> | null;
    responseSent: boolean;
    signal?: AbortSignal;
    onAbort?: () => void;
};

let sequence = 0;
const pending = new Map<string, PendingFetch>();

const messageData = (event: any) => event?.data ?? event;

const send = (message: Record<string, any>) => {
    try {
        parentPort?.postMessage({ __agentFetch: true, ...message });
    } catch {}
};

const cleanup = (id: string) => {
    const item = pending.get(id);
    if (!item) return;
    pending.delete(id);
    if (item.signal && item.onAbort) {
        item.signal.removeEventListener("abort", item.onAbort);
    }
};

parentPort?.on("message", (event: any) => {
    const message = messageData(event);
    if (!message?.__agentFetch) return;
    const item = pending.get(message.id);
    if (!item) return;
    if (message.type === "headers") {
        const status = Number(message.status) || 200;
        const noBody =
            status === 101 ||
            status === 204 ||
            status === 205 ||
            status === 304;
        const headers = new Headers();
        for (const pair of message.headers || []) {
            if (Array.isArray(pair) && pair.length >= 2) {
                headers.append(String(pair[0]), String(pair[1]));
            }
        }
        const body = noBody
            ? null
            : new ReadableStream<Uint8Array>({
                  start(controller) {
                      item.controller = controller;
                  },
                  cancel() {
                      send({ type: "abort", id: message.id });
                      cleanup(message.id);
                  },
              });
        item.responseSent = true;
        item.resolve(
            new Response(body, {
                status,
                statusText: message.statusText || "",
                headers,
            }),
        );
        return;
    }
    if (message.type === "chunk") {
        if (item.controller && message.chunk) {
            try {
                const chunk =
                    message.chunk instanceof Uint8Array
                        ? message.chunk
                        : new Uint8Array(message.chunk);
                item.controller.enqueue(chunk);
            } catch {}
        }
        return;
    }
    if (message.type === "end") {
        try {
            item.controller?.close();
        } catch {}
        cleanup(message.id);
        return;
    }
    if (message.type === "error") {
        const error = new Error(
            String(message.message || "fetch failed"),
        ) as Error & { code?: string };
        if (message.code) error.code = String(message.code);
        if (item.responseSent) {
            try {
                item.controller?.error(error);
            } catch {}
        } else {
            item.responseSent = true;
            item.reject(error);
        }
        cleanup(message.id);
    }
});

const headerRecord = (source: any): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (!source) return headers;
    if (Array.isArray(source)) {
        for (const pair of source) {
            if (Array.isArray(pair) && pair.length >= 2) {
                headers[String(pair[0])] = String(pair[1]);
            }
        }
        return headers;
    }
    if (
        typeof source.forEach === "function" &&
        typeof source.entries === "function"
    ) {
        source.forEach((value: any, key: any) => {
            headers[String(key)] = String(value);
        });
        return headers;
    }
    if (typeof source[Symbol.iterator] === "function") {
        for (const pair of source) {
            if (Array.isArray(pair) && pair.length >= 2) {
                headers[String(pair[0])] = String(pair[1]);
            }
        }
        return headers;
    }
    for (const [key, value] of Object.entries(source)) {
        if (value !== undefined && value !== null) {
            headers[key] = Array.isArray(value)
                ? String(value[0])
                : String(value);
        }
    }
    return headers;
};

const requestBody = async (
    body: any,
): Promise<string | Uint8Array | undefined> => {
    if (body === undefined || body === null) return undefined;
    if (typeof body === "string") return body;
    if (body instanceof Uint8Array) return body;
    if (body instanceof ArrayBuffer) return new Uint8Array(body);
    if (ArrayBuffer.isView(body)) {
        return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    }
    if (typeof Blob !== "undefined" && body instanceof Blob) {
        return new Uint8Array(await body.arrayBuffer());
    }
    if (
        typeof ReadableStream !== "undefined" &&
        body instanceof ReadableStream
    ) {
        return new Uint8Array(await new Response(body).arrayBuffer());
    }
    throw new Error("Unsupported request body type");
};

export const fetchViaMain = async (
    input: RequestInfo | URL,
    init: RequestInit = {},
): Promise<Response> => {
    if (!parentPort) return fetch(input, init);
    const url =
        typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : (input as Request).url;
    const rawMethod =
        init.method ||
        (typeof input === "object" && "method" in input
            ? (input as Request).method
            : "GET");
    const method = String(rawMethod || "GET").toUpperCase();
    const sourceHeaders =
        init.headers ??
        (typeof input === "object" && "headers" in input
            ? (input as Request).headers
            : undefined);
    const headers = headerRecord(sourceHeaders);
    const body = await requestBody(init.body);
    const id = `fetch_${Date.now()}_${++sequence}`;
    const redirect =
        init.redirect && init.redirect !== "follow" ? init.redirect : undefined;

    return new Promise<Response>((resolve, reject) => {
        const item: PendingFetch = {
            resolve,
            reject,
            controller: null,
            responseSent: false,
        };
        const signal = init.signal;
        if (signal) {
            item.signal = signal;
            item.onAbort = () => {
                send({ type: "abort", id });
                const error = new Error("The operation was aborted");
                error.name = "AbortError";
                if (item.responseSent) {
                    try {
                        item.controller?.error(error);
                    } catch {}
                } else {
                    item.responseSent = true;
                    reject(error);
                }
                cleanup(id);
            };
            if (signal.aborted) {
                item.onAbort();
                return;
            }
            signal.addEventListener("abort", item.onAbort, { once: true });
        }
        pending.set(id, item);
        send({
            type: "request",
            id,
            url,
            method,
            headers,
            body,
            redirect,
        });
    });
};
