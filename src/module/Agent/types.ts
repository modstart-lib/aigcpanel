/**
 * Display helpers for OpenCode agent messages.
 * Raw session messages are converted to a small render tree the panel can show:
 * text, reasoning and tool calls.
 */

export type AgentDisplayPart =
    | { key: string; type: "text"; text: string }
    | { key: string; type: "reasoning"; text: string }
    | {
          key: string;
          type: "tool";
          name: string;
          status: string;
          input: any;
          output: string;
          durationMs?: number;
      };

export type AgentDisplayImage = {
    key: string;
    url: string;
    name: string;
};

export type AgentDisplayMessage = {
    id: string;
    role: "user" | "assistant";
    content: string;
    parts: AgentDisplayPart[];
    /** Images attached to a user turn. */
    images?: AgentDisplayImage[];
    createdAt?: number;
};

const IMAGE_DATA_RE = /^data:image\//i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;

/** A stored file is either base64 data with a mime type or a URI. */
const fileImageUrl = (file: any) => {
    if (!file) return "";
    const data = String(file.data || "").trim();
    if (data) {
        if (data.startsWith("data:")) return data;
        const mime = String(file.mime || "").trim() || "image/png";
        return `data:${mime};base64,${data}`;
    }
    if (file.source?.type === "uri") return String(file.source.uri || "");
    return String(file.uri || "");
};

const isImageFile = (file: any) => {
    if (
        String(file?.mime || "")
            .toLowerCase()
            .startsWith("image/")
    ) {
        return true;
    }
    const url = fileImageUrl(file);
    if (IMAGE_DATA_RE.test(url)) return true;
    return (
        IMAGE_EXT_RE.test(String(file?.name || "")) ||
        IMAGE_EXT_RE.test(url.split(/[?#]/)[0] || "")
    );
};

const messageImages = (
    message: any,
    messageId: string,
): AgentDisplayImage[] => {
    const files = Array.isArray(message?.files) ? message.files : [];
    return files
        .map((file: any, index: number) => {
            if (!isImageFile(file)) return null;
            const url = fileImageUrl(file);
            if (!url) return null;
            return {
                key: `${messageId}-image-${index}`,
                url,
                name:
                    String(file?.name || "").trim() || `image-${index + 1}.jpg`,
            };
        })
        .filter(Boolean) as AgentDisplayImage[];
};

export const toolOutputText = (part: AgentDisplayPart) => {
    if (part.type !== "tool") return "";
    return String(part.output || "");
};

export const toolInputText = (part: AgentDisplayPart) => {
    if (part.type !== "tool") return "";
    const input = part.input || {};
    const keys = Object.keys(input);
    if (keys.length === 0) return "";
    return keys
        .map((key) => {
            const value = String(input[key] ?? "");
            return `${key}=${value.length > 60 ? `${value.slice(0, 60)}…` : value}`;
        })
        .join(" ");
};

const contentParts = (message: any): AgentDisplayPart[] => {
    const result: AgentDisplayPart[] = [];
    for (const part of message?.content || []) {
        if (part?.type === "text" || part?.type === "reasoning") {
            const text = String(part.text || "").trim();
            if (text) {
                result.push({
                    key: `${message.id}-${part.type}-${result.length}`,
                    type: part.type,
                    text,
                });
            }
        } else if (part?.type === "tool") {
            const time = part?.time || {};
            const start = Number(time.ran ?? time.created ?? 0);
            const end = Number(time.completed ?? 0);
            result.push({
                key: `${message.id}-tool-${part.id || result.length}`,
                type: "tool",
                name: String(part.name || part.tool || "tool"),
                status: String(part.state?.status || ""),
                input: part.state?.input || {},
                output: (part.state?.content || [])
                    .map((item: any) => String(item?.text || ""))
                    .join("\n")
                    .trim(),
                durationMs: end > start ? end - start : undefined,
            });
        }
    }
    return result;
};

export const buildDisplayMessages = (raw: any[]): AgentDisplayMessage[] => {
    const messages: AgentDisplayMessage[] = [];
    for (const message of Array.isArray(raw) ? raw : []) {
        if (message?.type === "user") {
            const messageId = String(message.id || `user-${messages.length}`);
            const text = String(message.text || "").trim();
            const images = messageImages(message, messageId);
            // An image-only turn has no text, so it must not be dropped.
            if (!text && images.length === 0) continue;
            messages.push({
                id: messageId,
                role: "user",
                content: text,
                parts: [],
                images,
                createdAt: Number(message.time?.created || 0),
            });
            continue;
        }
        if (message?.type !== "assistant") continue;
        const parts = contentParts(message);
        const text = parts
            .filter((part) => part.type === "text")
            .map((part) => (part as { text: string }).text)
            .join("\n")
            .trim();
        // A tool turn and its final confirmation arrive as separate assistant
        // messages. Merge consecutive assistant messages so one turn has one
        // apply button and the confirmation is not treated as a second copy.
        const previous = messages[messages.length - 1];
        if (previous?.role === "assistant") {
            previous.parts.push(...parts);
            if (text) {
                previous.content = [previous.content, text]
                    .filter(Boolean)
                    .join("\n");
            }
            continue;
        }
        messages.push({
            id: String(message.id || `assistant-${messages.length}`),
            role: "assistant",
            content: text,
            parts,
            createdAt: Number(message.time?.created || 0),
        });
    }
    return messages;
};

/** One live assistant message from the progress stream. */
export const buildLiveParts = (
    messages: Array<{
        id?: string;
        content?: Array<any>;
    }>,
): AgentDisplayPart[] => {
    const parts: AgentDisplayPart[] = [];
    for (const message of messages || []) {
        for (const part of message?.content || []) {
            if (part?.type === "text" || part?.type === "reasoning") {
                const text = String(part.text || "").trim();
                if (text) {
                    parts.push({
                        key: `${message.id || "live"}-${part.type}-${parts.length}`,
                        type: part.type,
                        text,
                    });
                }
            } else if (part?.type === "tool") {
                parts.push({
                    key: `${message.id || "live"}-tool-${part.id || parts.length}`,
                    type: "tool",
                    name: String(part.name || "tool"),
                    status: String(part.state?.status || ""),
                    input: part.state?.input || {},
                    output: (part.state?.content || [])
                        .map((item: any) => String(item?.text || ""))
                        .join("\n")
                        .trim(),
                    durationMs:
                        typeof part.durationMs === "number"
                            ? part.durationMs
                            : undefined,
                });
            }
        }
    }
    return parts;
};

export const stripCodeFence = (text: string) => {
    let value = String(text || "").trim();
    if (/^```[a-zA-Z0-9_-]*\s*/.test(value) && /```$/.test(value)) {
        value = value
            .replace(/^```[a-zA-Z0-9_-]*\s*/, "")
            .replace(/```$/, "")
            .trim();
    }
    return value;
};

/** A reply that is only a clarifying question should not be written to input. */
export const looksLikeQuestion = (text: string) => {
    const value = String(text || "").trim();
    if (!value) return false;
    if (value.length > 120) return false;
    return (
        /[?？]\s*$/.test(value) ||
        /^(请|麻烦|能否|可以).*(吗|呢)[？?]?$/.test(value)
    );
};
