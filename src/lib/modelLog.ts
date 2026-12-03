/**
 * 模型运行日志的失败原因提取（不依赖 Electron / 真实进程）
 *
 * 模型进程崩溃、显存不足、参考音频/权重缺失时，模型往往没有写回结构化结果，
 * 界面与直播端只能看到固定文案「执行失败，请查看模型日志」。这里从日志尾部
 * 提取最关键的一行，让错误提示能直接说明原因。
 */

/** 去掉本项目模型日志的前缀：[I] 2026-12-03 17:17:01 - Xxx - xxx */
const stripLogPrefix = (line: string): string =>
    line.replace(
        /^\[[A-Za-z]\]\s*\d{4}-\d{2}-\d{2}[ T][\d:.,-]+\s+-\s*(?:[A-Za-z0-9_.]+ - )?/,
        "",
    );

const ERROR_KEYWORD =
    /(error|exception|traceback|failed|failure|out of memory|cuda|no such file|not found|missing|invalid|失败|错误|异常|显存|超时|不存在|找不到|缺失)/i;

export const extractFailureFromLog = (
    log: string,
    maxLength: number = 400,
): string => {
    if (!log) {
        return "";
    }
    const content = String(log)
        .replace(/\x1b\[[0-9;]*m/g, "")
        .replace(/\r\n/g, "\n");
    const lines = content
        .split("\n")
        .map((line) => line.trimEnd())
        .filter((line) => line.trim() !== "");
    if (!lines.length) {
        return "";
    }
    // Python 异常：从最后一次 Traceback 开始取，最后一行才是真正原因
    let start = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
        if (
            /^Traceback \(most recent call last\)/.test(
                stripLogPrefix(lines[i]),
            )
        ) {
            start = i;
            break;
        }
    }
    let picked: string[] = [];
    if (start >= 0) {
        // Traceback 到异常类型那一行结束（异常行不以空白开头），
        // 其后的 LIB.End 等日志行不属于失败原因
        const block = lines.slice(start).map(stripLogPrefix);
        let end = block.length - 1;
        for (let i = 1; i < block.length; i++) {
            if (!block[i].trim()) {
                continue;
            }
            if (!/^\s/.test(block[i])) {
                end = i;
                break;
            }
        }
        // 保留 Traceback 头、最后两步调用栈和异常类型那一行
        const traceback = block.slice(0, end + 1);
        picked =
            traceback.length > 4
                ? [traceback[0], ...traceback.slice(-3)]
                : traceback;
    } else {
        const errorLine = [...lines]
            .reverse()
            .find((line) => ERROR_KEYWORD.test(line));
        picked = [stripLogPrefix(errorLine || lines[lines.length - 1])];
    }
    let text = picked.join("\n").trim();
    if (text.length > maxLength) {
        text = text.slice(text.length - maxLength);
    }
    return text;
};
