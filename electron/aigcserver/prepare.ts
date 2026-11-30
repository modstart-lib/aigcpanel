import { Files } from "../mapi/file/main";
import { Log } from "../mapi/log/main";
import { SendType, ServerApiType, ServerInfo } from "../mapi/server/type";
import { TimeUtil } from "../lib/util";
import { isWin } from "../lib/env";
import { t } from "../config/lang";

/**
 * 权重按需下载（prepare）通用实现。
 *
 * 模型包 config.json 的 prepare 字段声明下载入口与产物：
 *   { entry, entryArgs, size }（清单/标记/进度文件名为固定约定）
 * 未生成 flag 时说明权重尚未就绪：先运行 entry（aigcpanelprepare.py），
 * 其 stdout 输出 `Prepare[<json>]` 进度行，转发给页面展示下载百分比。
 *
 * EasyServer / ComfyUI 两类模型共用这套逻辑：任何带 prepare 字段的模型
 * 都必须在「权重就绪」后才能启动，否则启动进程会直接失败退出，
 * 客户端界面又会一直显示「运行中」。
 */
export type PrepareConfig = {
    size?: number;
    entry?: string;
    entryArgs?: string[];
} | null;

export type PrepareStatus = {
    required: boolean;
    ready: boolean;
    paused?: boolean;
    size?: number;
    manifest?: string;
    percent?: number;
    progress?: any;
    error?: string | null;
    logFile?: string;
    running?: boolean;
};

export type PrepareSupportOption = {
    // 模型 config.json（prepare 字段所在）
    config: any;
    getServerInfo: () => ServerInfo;
    getServerApi: () => ServerApiType;
    send: (type: SendType, data: any) => void;
    // 日志标识（easyServer / comfyui），便于区分不同模型类型的下载日志
    logTag?: string;
};

export const createPrepareSupport = (option: PrepareSupportOption) => {
    const logTag = option.logTag || "prepare";
    const prepareConfig = (option.config?.prepare || null) as PrepareConfig;
    let prepareProgress: any = null;
    // 下载进程与并发去重
    let prepareProcess: any = null;
    let preparePromise: Promise<void> | null = null;
    // 用户主动暂停：进程退出回调按「已暂停」处理，而不是失败
    let preparePausedByUser = false;

    const serverInfo = () => option.getServerInfo();
    const serverApi = () => option.getServerApi();

    // prepare 日志与模型运行日志同文件：客户端「查看日志」直接可读
    const prepareLogFile = () => {
        const info = serverInfo();
        if (!info.logFile) {
            info.logFile = `logs/${info.name}_${info.version}_${TimeUtil.dateString()}.log`;
        }
        return info.logFile;
    };
    const prepareFilePaths = () => {
        const root = serverInfo()?.localPath || "";
        // 清单与标记文件为固定约定（config.json 的 prepare 只声明 entry/entryArgs/size）
        return {
            flag: `${root}/.aigcpanel-prepared`,
            state: `${root}/_prepare/state.json`,
            paused: `${root}/_prepare/paused`,
            manifest: `${root}/prepare-manifest.json`,
        };
    };
    // 以 config.json 是否存在 prepare 字段为准（无 prepare = 权重随包分发）
    const isPrepareRequired = () => !!prepareConfig;
    const prepareStatus = async (): Promise<PrepareStatus> => {
        if (!isPrepareRequired()) {
            return {
                required: false,
                ready: true,
                percent: 100,
                progress: null,
            };
        }
        const filePaths = prepareFilePaths();
        const ready = await Files.exists(filePaths.flag, {
            isDataPath: false,
        });
        let state: any = null;
        try {
            if (await Files.exists(filePaths.state, { isDataPath: false })) {
                state = JSON.parse(
                    await Files.read(filePaths.state, { isDataPath: false }),
                );
            }
        } catch (e) {
            state = null;
        }
        const paused = await Files.exists(filePaths.paused, {
            isDataPath: false,
        });
        const progress = state || prepareProgress || null;
        return {
            required: true,
            ready,
            paused,
            size: prepareConfig?.size || 0,
            manifest: "prepare-manifest.json",
            percent: ready ? 100 : (progress && progress.percent) || 0,
            progress,
            error: (progress && progress.error) || null,
            logFile: prepareLogFile(),
            running: !!preparePromise,
        };
    };
    const prepare = async () => {
        if (preparePromise) {
            return preparePromise;
        }
        const task = (async () => {
            const cfg = prepareConfig;
            if (!isPrepareRequired() || !cfg) {
                return;
            }
            if (await prepareStatus().then((s: PrepareStatus) => s.ready)) {
                return;
            }
            // 开始（或继续）下载：清除暂停标记，App 重启后才会自动续传
            await Files.deletes(prepareFilePaths().paused, {
                isDataPath: false,
            });
            const root = serverInfo().localPath;
            // 未显式声明 entry 时使用模型自带环境里的 python
            // （conda 环境：Windows 为 _aienv/python.exe，其他平台为 _aienv/bin/python）
            const entry =
                cfg.entry ||
                (isWin ? "_aienv/python.exe" : "_aienv/bin/python");
            const entryArgs = cfg.entryArgs || ["-u", "aigcpanelprepare.py"];
            const command = [entry].concat(entryArgs);
            const envMap: Record<string, string> = {
                PATH: serverApi().getPathEnv([root, `${root}/binary`]),
                PYTHONIOENCODING: "utf-8",
                AIGCPANEL_SERVER_PLACEHOLDER_ROOT: root,
                AIGCPANEL_SERVER_ROOT: root,
            };
            Log.info(`${logTag}.prepare.start`, {
                command,
                root,
                size: cfg.size || 0,
            });
            Log.info(`${logTag}.prepare.channel`, {
                channel: serverInfo().eventChannelName,
                root,
            });
            const logFile = prepareLogFile();
            const appendLog = (text: string) => {
                if (!text) {
                    return;
                }
                serverApi()
                    .file.appendText(logFile, text, {
                        isDataPath: true,
                    })
                    .catch(() => {});
            };
            appendLog(
                [
                    "",
                    "========== prepare start ==========",
                    `time: ${TimeUtil.format(Date.now())}`,
                    `command: ${command.join(" ")}`,
                    `cwd: ${root}`,
                    `expectSize: ${cfg.size || 0} bytes`,
                    "",
                ].join("\n") + "\n",
            );
            option.send("preparing", {
                phase: "start",
                percent: 0,
                totalSize: cfg.size || 0,
            });
            await new Promise<void>((resolve, reject) => {
                let buffer = "";
                let stderrTail = "";
                const onStdout = (data: string) => {
                    appendLog(data);
                    buffer += data;
                    const lines = buffer.split("\n");
                    buffer = lines.pop() || "";
                    for (const line of lines) {
                        const text = line.trim();
                        if (
                            !text.startsWith("Prepare[") ||
                            !text.endsWith("]")
                        ) {
                            continue;
                        }
                        let info: any = null;
                        try {
                            info = JSON.parse(
                                text.slice("Prepare[".length, -1),
                            );
                        } catch (e) {
                            continue;
                        }
                        prepareProgress = info;
                        // 用户暂停后，进程退出前的残余输出不再上报（避免界面被拨回下载中）
                        if (preparePausedByUser) {
                            continue;
                        }
                        option.send("preparing", info);
                    }
                };
                const onExit = async (ok: boolean, message?: string) => {
                    prepareProcess = null;
                    if (preparePausedByUser) {
                        // 用户主动暂停：保留已完成文件与 .part，按「已暂停」处理
                        preparePausedByUser = false;
                        appendLog("\n========== prepare paused ==========\n");
                        option.send("preparing", {
                            phase: "paused",
                            percent:
                                (prepareProgress && prepareProgress.percent) ||
                                0,
                        });
                        resolve();
                        return;
                    }
                    if (!ok) {
                        appendLog(
                            "\n========== prepare failed ==========\n" +
                                (message || "") +
                                "\n",
                        );
                        option.send("preparing", {
                            phase: "error",
                            error: message || "prepare failed",
                        });
                        reject(new Error(message || "prepare failed"));
                        return;
                    }
                    // 进程退出后以标记文件为准（防止脚本异常退出但 exit code 为 0）
                    const filePaths = prepareFilePaths();
                    if (
                        await Files.exists(filePaths.flag, {
                            isDataPath: false,
                        })
                    ) {
                        appendLog("\n========== prepare finished ==========\n");
                        option.send("preparing", {
                            phase: "done",
                            percent: 100,
                        });
                        resolve();
                    } else {
                        appendLog(
                            "\n========== prepare failed: ready flag missing ==========\n",
                        );
                        option.send("preparing", {
                            phase: "error",
                            error: "prepare finished without ready flag",
                        });
                        reject(
                            new Error("prepare finished without ready flag"),
                        );
                    }
                };
                serverApi()
                    .app.spawnShell(command, {
                        env: envMap,
                        cwd: root,
                        // 直接 exec（不经 shell）：取消下载时 SIGINT/taskkill 能命中真实进程，
                        // 避免 kill 到外层 shell 后 python 继续跑
                        shell: false,
                        stdout: onStdout,
                        stderr: (data: string) => {
                            stderrTail = (stderrTail + data).slice(-4000);
                            appendLog(data);
                        },
                        success: () => {
                            onExit(true).catch(() => {});
                        },
                        error: (msg: string) => {
                            onExit(false, stderrTail || msg).catch(() => {});
                        },
                    })
                    .then((process: any) => {
                        prepareProcess = process;
                    })
                    .catch((e: any) => {
                        onExit(false, String(e)).catch(() => {});
                    });
            });
            Log.info(`${logTag}.prepare.done`, { root });
        })();
        preparePromise = task;
        try {
            await preparePromise;
        } finally {
            preparePromise = null;
        }
    };
    // 暂停下载：终止进程、保留已完成文件与 .part，并写入暂停标记
    // （App 重启/自动准备不会自动续传，需用户点击「继续下载」）
    const pausePrepare = async () => {
        if (!isPrepareRequired()) {
            return false;
        }
        // 已就绪时无需暂停（避免误写暂停标记）
        const status: any = await prepareStatus();
        if (status.ready) {
            return false;
        }
        const percent = (prepareProgress && prepareProgress.percent) || 0;
        const sleep = (ms: number) =>
            new Promise((resolve) => setTimeout(resolve, ms));
        // 进程句柄可能还没就绪（prepare 刚启动），最多等 1 秒
        for (let i = 0; i < 20 && !prepareProcess && preparePromise; i++) {
            await sleep(50);
        }
        let wasRunning = !!prepareProcess;
        if (prepareProcess) {
            preparePausedByUser = true;
            try {
                prepareProcess.stop();
            } catch (e) {
                Log.error(`${logTag}.prepare.pause.error`, e);
            }
            // 等待进程退出（最多 0.8 秒）；仍在运行说明 SIGINT 被忽略，强制结束
            for (let i = 0; i < 16 && prepareProcess; i++) {
                await sleep(50);
            }
            if (prepareProcess) {
                try {
                    if (typeof prepareProcess.kill === "function") {
                        prepareProcess.kill();
                    }
                } catch (e) {
                    Log.error(`${logTag}.prepare.pause.kill.error`, e);
                }
                prepareProcess = null;
            }
        }
        const filePaths = prepareFilePaths();
        try {
            await serverApi().file.write(
                filePaths.paused,
                JSON.stringify(
                    {
                        pausedAt: TimeUtil.format(Date.now()),
                        percent,
                    },
                    null,
                    2,
                ),
                { isDataPath: false },
            );
        } catch (e) {
            Log.error(`${logTag}.prepare.pause.marker.error`, e);
        }
        // 保留 prepareProgress：进程退出回调按「已暂停」上报时仍能带上最后的百分比
        serverApi()
            .file.appendText(
                prepareLogFile(),
                `\n========== prepare pause requested (${percent}%) ==========\n`,
                { isDataPath: true },
            )
            .catch(() => {});
        Log.info(`${logTag}.prepare.paused`, {
            root: serverInfo().localPath,
            percent,
            wasRunning,
        });
        option.send("preparing", {
            phase: "paused",
            percent,
        });
        return wasRunning;
    };
    // 结束下载进程（模型停止 / 删除时调用）
    const stopPrepareProcess = () => {
        if (!prepareProcess) {
            return;
        }
        try {
            prepareProcess.stop();
        } catch (e) {
            Log.error(`${logTag}.prepare.stop.error`, e);
        }
        prepareProcess = null;
    };
    const ensurePrepared = async () => {
        if (!isPrepareRequired()) {
            return;
        }
        const status = await prepareStatus();
        if (status.ready) {
            return;
        }
        await prepare();
    };
    // 调用模型前的前置校验：未就绪直接抛错（不阻塞等待下载）
    const ensurePreparedOrThrow = async () => {
        if (!isPrepareRequired()) {
            return;
        }
        const status: any = await prepareStatus();
        if (status.ready) {
            return;
        }
        const percent = Math.round(status.percent || 0);
        if (status.running) {
            throw new Error(t("error.prepareRunning", { percent }));
        }
        if (status.paused) {
            throw new Error(t("error.preparePaused", { percent }));
        }
        if (status.error) {
            throw new Error(
                t("error.prepareDownloadFailed", { error: status.error }),
            );
        }
        throw new Error(t("error.prepareNotReady"));
    };

    return {
        prepareConfig,
        isPrepareRequired,
        prepareStatus,
        prepare,
        pausePrepare,
        ensurePrepared,
        ensurePreparedOrThrow,
        stopPrepareProcess,
        isPreparing: () => !!preparePromise,
    };
};

export type PrepareSupport = ReturnType<typeof createPrepareSupport>;
