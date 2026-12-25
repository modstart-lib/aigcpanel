/** OpenAI-compatible quirks that differ per endpoint. */

export type AgentProviderCompatibility = {
    maxTokensField?: "max_tokens" | "max_completion_tokens";
    streamUsage?: boolean;
};

/** Mistral rejects `max_completion_tokens` and `stream_options` (extra fields). */
export const isMistralEndpoint = (baseURL: string) => {
    try {
        return /(^|\.)mistral\.ai$/i.test(new URL(baseURL).hostname);
    } catch {
        return false;
    }
};

export const providerCompatibility = (
    baseURL: string,
): AgentProviderCompatibility | undefined =>
    isMistralEndpoint(baseURL)
        ? { maxTokensField: "max_tokens", streamUsage: false }
        : undefined;
