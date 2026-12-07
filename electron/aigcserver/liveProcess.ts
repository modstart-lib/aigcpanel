/**
 * 直播模型进程识别（纯逻辑，不依赖 Electron，便于单元测试）
 *
 * 客户端启动/停止直播模型时需要判断哪些进程仍属于该模型：
 * - launcher.pid 里记录的启动器是否还是这个模型的（防止 pid 复用误杀）
 * - 模型目录下哪些进程是运行期进程、哪些是更新/构建脚本
 */

export type LiveProcessInfo = {
    executablePath?: string | null;
    commandLine?: string | null;
};

/** 统一路径分隔符并转小写，避免 Windows 下大小写/斜杠差异。 */
export const normalizeProcessPath = (
    value: string | null | undefined,
): string =>
    String(value || "")
        .replace(/\\/g, "/")
        .toLowerCase();

const modelRoot = (localPath: string): string =>
    normalizeProcessPath(localPath).replace(/\/+$/, "");

/**
 * launcher.pid 中记录的进程是否确实是该模型的启动器。
 * 命令行必须包含模型目录（带路径边界，避免命中同前缀的兄弟目录，
 * 例如 aigcpanel-server-live 与 aigcpanel-server-live-indextts）。
 */
export const isModelLauncherCommand = (
    commandLine: string | null | undefined,
    localPath: string,
): boolean => {
    const root = modelRoot(localPath);
    if (!root) {
        return false;
    }
    return normalizeProcessPath(commandLine).includes(`${root}/`);
};

/**
 * 是否是需要随直播模型一起结束的运行期进程：
 * - 模型目录下的 launcher
 * - binary/ 下的 mediamtx / ffmpeg / ffplay
 * - aigcpanelrun 服务及其 multiprocessing 子进程
 *
 * 模型更新 / 构建脚本（_aigcpanel.cli、buildcompile、setup.py 等）
 * 虽然也用模型目录里的 python，但不属于运行期进程。
 */
export const isLiveRuntimeProcess = (
    proc: LiveProcessInfo,
    localPath: string,
): boolean => {
    const root = modelRoot(localPath);
    if (!root) {
        return false;
    }
    const rootDir = `${root}/`;
    const exe = normalizeProcessPath(proc.executablePath);
    const command = normalizeProcessPath(proc.commandLine);
    if (!exe.startsWith(rootDir)) {
        return false;
    }
    return (
        exe === `${rootDir}launcher` ||
        exe === `${rootDir}launcher.exe` ||
        exe.startsWith(`${rootDir}binary/`) ||
        command.includes("aigcpanelrun") ||
        command.includes("multiprocessing.spawn") ||
        command.includes("--multiprocessing-fork")
    );
};

/** launcher.pid 的内容转 pid；空或非法内容返回 0。 */
export const parseLauncherPid = (
    content: string | null | undefined,
): number => {
    const text = String(content || "").trim();
    if (!/^\d+$/.test(text)) {
        return 0;
    }
    const pid = Number(text);
    return Number.isFinite(pid) && pid > 0 ? pid : 0;
};
