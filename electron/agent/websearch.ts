/**
 * Keyless web search for the copywriting agent.
 *
 * OpenCode's websearch tool only works when a provider is registered and
 * selected. The built-in providers need extra setup, so the agent registers
 * this free provider instead:
 *   1. Tavily's keyless mode (the same endpoint OpenCode itself uses)
 *   2. Bing RSS as a fallback when Tavily is rate limited or unavailable
 *
 * Requests go through fetchViaMain so they follow the system proxy / PAC /
 * Chromium DNS in the worker utility process as well.
 */
import { fetchViaMain } from "./fetch";

export type WebSearchItem = {
    url: string;
    title?: string;
    content?: string;
    time: { published?: number };
};

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RESULTS = 8;
const USER_AGENT =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const timeoutSignal = (signal?: AbortSignal) => {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    if (!signal) return timeout;
    const any = (AbortSignal as any).any;
    return typeof any === "function" ? any([signal, timeout]) : timeout;
};

const decodeEntities = (value: string) =>
    value
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/&#(\d+);/g, (_, code) =>
            String.fromCharCode(Number(code) || 0),
        )
        .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
            String.fromCharCode(parseInt(code, 16) || 0),
        )
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&");

const stripTags = (value: string) => {
    // Decode first so escaped markup (&lt;b&gt;) is stripped as markup too.
    const decoded = decodeEntities(String(value || ""));
    return decodeEntities(decoded.replace(/<[^>]*>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
};

/** Tavily exposes a keyless mode for low-volume, user-triggered searches. */
const tavilySearch = async (
    query: string,
    signal?: AbortSignal,
): Promise<WebSearchItem[]> => {
    const response = await fetchViaMain("https://api.tavily.com/search", {
        method: "POST",
        signal: timeoutSignal(signal),
        headers: {
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
            "X-Tavily-Access-Mode": "keyless",
            "X-Client-Name": "opencode2",
        },
        body: JSON.stringify({
            query,
            search_depth: "basic",
            chunks_per_source: 3,
            max_results: MAX_RESULTS,
        }),
    });
    if (!response.ok) {
        throw new Error(`Tavily HTTP ${response.status}`);
    }
    const data: any = await response.json();
    return (Array.isArray(data?.results) ? data.results : [])
        .map((item: any) => ({
            url: String(item?.url || "").trim(),
            title: stripTags(item?.title || ""),
            content: stripTags(item?.content || ""),
            time: {},
        }))
        .filter((item: WebSearchItem) => item.url)
        .slice(0, MAX_RESULTS);
};

export const parseBingRss = (xml: string): WebSearchItem[] => {
    const items: WebSearchItem[] = [];
    for (const match of String(xml || "").matchAll(
        /<item>([\s\S]*?)<\/item>/g,
    )) {
        const block = match[1];
        const pick = (tag: string) => {
            const value = block.match(
                new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`),
            );
            return value ? value[1] : "";
        };
        const url = stripTags(pick("link"));
        if (!url) continue;
        items.push({
            url,
            title: stripTags(pick("title")),
            content: stripTags(pick("description")),
            time: {},
        });
        if (items.length >= MAX_RESULTS) break;
    }
    return items;
};

/** Bing's RSS output needs no API key and is easier to parse than its HTML. */
const bingSearch = async (
    query: string,
    signal?: AbortSignal,
): Promise<WebSearchItem[]> => {
    const url =
        "https://www.bing.com/search?format=rss&count=" +
        `${MAX_RESULTS}&q=${encodeURIComponent(query)}`;
    const response = await fetchViaMain(url, {
        signal: timeoutSignal(signal),
        headers: {
            "User-Agent": USER_AGENT,
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        },
    });
    if (!response.ok) {
        throw new Error(`Bing HTTP ${response.status}`);
    }
    return parseBingRss(await response.text());
};

export const freeWebSearch = async (
    query: string,
    signal?: AbortSignal,
): Promise<WebSearchItem[]> => {
    const text = String(query || "").trim();
    if (!text) return [];
    const errors: string[] = [];
    for (const search of [tavilySearch, bingSearch]) {
        try {
            const results = await search(text, signal);
            if (results.length > 0) return results;
            errors.push(`${search.name}: no results`);
        } catch (error: any) {
            if (signal?.aborted) throw error;
            errors.push(`${search.name}: ${error?.message || error}`);
        }
    }
    throw new Error(`联网搜索失败（${errors.join("；")}）`);
};
