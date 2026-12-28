/** 仅向 TrustedRouter 发送应用名称，其他服务商不附加任何请求头 */
export const appHeaders = (url: string): Record<string, string> => {
    try {
        return new URL(url).hostname === "api.trustedrouter.com"
            ? { "X-Title": "AIGCPanel" }
            : {};
    } catch {
        return {};
    }
};
