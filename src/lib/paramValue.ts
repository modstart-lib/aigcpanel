/**
 * 参数表单回填：只把「调用方确实提供了该字段」的值写回表单。
 *
 * 用 `saved[name] || defaultValue` 会把 false / 0 / "" 当成「没填」：
 * 关闭的开关被重新打开、显存交换 0 被改回默认值、清空过的文本又填回默认内容。
 * 因此只有键不存在（或整个 saved 为空）时才回退 defaultValue。
 */
export function pickSavedParamValue(
    saved: any,
    name: string,
    defaultValue: any,
): any {
    if (saved && Object.prototype.hasOwnProperty.call(saved, name)) {
        return saved[name];
    }
    return defaultValue;
}
