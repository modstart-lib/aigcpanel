import { Files } from "../mapi/file/main";
import { Log } from "../mapi/log/main";
import {
    SendType,
    ServerApiType,
    ServerContext,
    ServerInfo,
} from "../mapi/server/type";
import { EncodeUtil } from "../lib/util";
import { t } from "../config/lang";
import { createPrepareSupport } from "./prepare";


/**
 * ComfyUI 服务器管理（type=comfyui 的模型服务）
 *
 * 通过 launcher 以 watch 常驻模式启动：
 *   - 启动时动态分配端口（AIGCPANEL_SERVER_PORT），避免多个 comfyui 冲突
 *   - 服务常驻，通过 aigcpanel-queue/*.queue.json 通讯下发工作流任务
 *   - 任务结果通过 launcher stdout 标准输出（AigcPanelRunResult[<id>][<base64>]）返回
 *   - url() 返回 ComfyUI Web UI 地址，供 BrowserWindow 查看
 */
/**
 * 将服务端 meta.json 的参数定义转换为平台参数表单（ParamForm）兼容格式。
 *
 * 服务端约定 type：string / textarea / number / select（+ options）
 * ParamForm 约定 type：input / textarea / inputNumber / select / switch / slider / speaker
 * 映射：string -> input，textarea -> textarea，number -> inputNumber，select 保持；
 * 并补全可选字段（icon/placeholder/required/tips），seed 自动带随机按钮（opt:["seed"]）。
 * 长文本型参数（如 negativePrompt / description 明显的）自动用 textarea。
 */
function normalizeWorkflowParams(params: any[]): any[] {
    return (params || []).map((p: any) => {
        const base = {
            name: p.name,
            title: p.title || p.name,
            icon: p.icon || "",
            defaultValue: p.defaultValue,
            placeholder: p.placeholder || "",
            required: !!p.required,
            tips: p.tips || p.description || "",
            // 文本参数的快捷示例（meta.json 的 {title,value} 数组，原样透传）
            examples: Array.isArray(p.examples) ? p.examples : [],
        };
        if (p.type === "select" || Array.isArray(p.options)) {
            return {
                ...base,
                type: "select",
                options: p.options || [],
            };
        }
        if (p.type === "number" || p.type === "inputNumber") {
            return {
                ...base,
                type: "inputNumber",
                min: p.min,
                max: p.max,
                step: p.step,
                opt: p.opt || (p.name === "seed" ? ["seed"] : []),
            };
        }
        // 长文本参数（负面提示词等）用多行文本框
        if (
            p.type === "textarea" ||
            /negative|prompt|text|desc|content/i.test(p.name)
        ) {
            return {
                ...base,
                type: "textarea",
                opt: p.opt || [],
            };
        }
        // string 等默认按单行输入框
        return {
            ...base,
            type: "input",
            opt: p.opt || [],
        };
    });
}

export const ComfyUIServer = function (config: any = null): ServerContext {
    // 每实例状态（闭包隔离）：多个 ComfyUI 模型各自独立，避免共享状态污染
    // （port 残留导致 ping 误判、任务结果串号、进程句柄互踩等）
    const serverRuntime = { port: 0 };
    let shellController = null;
    let isRunning = false;
    // 当前正在执行的 taskId（_callFunc 里设置），cancelTask 据此判断要中止的是不是它
    let currentTaskId = "";
    // 服务进程是否已退出（launcher 进程 success/error 回调触发）。
    // 任务等待结果期间若进程退出且无结果，说明任务未被消费（如空闲退出竞态），
    // 提前失败避免任务无限等待；每次启动时重置。
    let shellExited = false;
    // 启动中标志：多个任务并发触发懒启动时只启动一次，
    // 其余调用等待 ping 就绪即可（避免多个服务进程互杀）
    let starting = false;
    // 离线授权：标记出现后保持待授权状态，写入 auth.json 后重新启动。
    let offlineAuthPending = false;
    // 本次启动是否已经就绪（ping 成功过一次）。启动阶段进程退出时用它判断
    // 是「启动失败」还是「正常空闲退出」，避免启动失败后前端空等到超时。
    let ready = false;
    // 是否由客户端主动停止（停止产生的退出不是启动失败）
    let stoppingByUser = false;
    // 启动序号：旧进程的退出回调不能影响新一轮启动（停止后立刻重新拉起时）
    let spawnSeq = 0;
    // stdout/stderr 尾部内容：启动失败时从中提取错误原因（如权重未下载）
    let outputTail = "";
    // 任务结果缓存：taskId -> result（从 launcher stdout 标准输出解析）
    const taskResults: {
        [taskId: string]: {
            result: any;
            endTime: number;
        };
    } = {};
    // 实例自身（prepare 需要拿到运行时的 ServerInfo / ServerApi）
    let self: ServerContext | null = null;
    // 权重按需下载（prepare）：与 EasyServer 共用同一套实现。
    // ComfyUI 模型的 config.json 同样用 prepare 声明权重下载入口，
    // 权重未就绪时不能启动服务（launcher 会直接退出）。
    const prepare = createPrepareSupport({
        config,
        getServerInfo: () => self?.ServerInfo as ServerInfo,
        getServerApi: () => self?.ServerApi as ServerApiType,
        send: (type, data) => self?.send(type, data),
        logTag: "comfyui",
    });

    // 从进程输出尾部提取最能说明失败原因的一行。
    // 启动器失败时最后一行常是笼统的 `Error: exit status 4`，
    // 其前面的业务错误（如「模型权重尚未下载完成」）才是用户需要的信息。
    const lastErrorMessage = (): string => {
        const lines = outputTail
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => !!line);
        const clean = (line: string) =>
            line
                .replace(/^\[[EIDW]\]\s*/, "")
                .replace(/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\s*-\s*/, "")
                .slice(0, 300);
        const isDetail = (line: string) =>
            !/^(Error:\s*)?(exit status|exit code|signal)/i.test(line) &&
            /(error|failed|失败|错误|not.?found|尚未|未就绪|missing|traceback)/i.test(
                line,
            );
        for (let i = lines.length - 1; i >= 0; i--) {
            const line = clean(lines[i]);
            if (isDetail(line)) {
                return line;
            }
        }
        return "";
    };

    // 从 stdout 数据流中解析 AigcPanelRunResult[<id>][<base64>] 结果，
    // 合并到 taskResults（合并而非覆盖，避免 Device 环境信息 / End 标记
    // 把业务结果 url 覆盖掉）
    const extractResultFromStdout = (data: string): void => {
        if (!data) return;
        const regex = /AigcPanelRunResult\[([^\]]+)\]\[(.*?)\]/g;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(data)) !== null) {
            const taskId = match[1];
            const b64 = match[2];
            try {
                const result = JSON.parse(EncodeUtil.base64Decode(b64));
                const cached = taskResults[taskId];
                taskResults[taskId] = {
                    result: Object.assign(cached ? cached.result : {}, result),
                    endTime: Date.now(),
                };
            } catch (e) {
                Log.error("comfyui.extractResult.error", {
                    taskId,
                    error: String(e),
                });
            }
        }
    };

    const context = {
        ServerApi: null as ServerApiType | null,
        ServerInfo: null as ServerInfo | null,
        url() {
            // 使用 127.0.0.1 避免 localhost 解析到 IPv6 ::1 导致连接失败
            return `http://127.0.0.1:${serverRuntime.port}/`;
        },
        send(type: SendType, data: any) {
            this.ServerApi.event.sendChannel(this.ServerInfo.eventChannelName, {
                type,
                data,
            });
        },
        // 权重按需下载（config.json 的 prepare）：平台在启动服务前先确认权重就绪，
        // 否则 launcher 会直接退出，界面却只看到任务一直「运行中」。
        prepareStatus: prepare.prepareStatus,
        prepare: prepare.prepare,
        pausePrepare: prepare.pausePrepare,
        ensurePreparedOrThrow: prepare.ensurePreparedOrThrow,
        async init() {},
        async start() {
            if (starting) {
                // 已在启动中：多个任务并发触发懒启动时只启动一次，
                // 其余调用继续等待 ping 就绪即可
                return;
            }
            starting = true;
            try {
                // 权重未就绪时直接报错（下载由「下载权重」按钮或导入后自动触发），
                // 不拉起注定失败的启动进程
                await this.ensurePreparedOrThrow();
                await this._doStart();
            } finally {
                starting = false;
            }
        },
        async _doStart() {
            this.send("starting", this.ServerInfo);
            let command = [];
            // 动态分配端口（优先使用 setting.port，否则自动获取可用端口）
            serverRuntime.port = await this.ServerApi.availablePort(
                serverRuntime.port,
                this.ServerInfo.setting,
            );
            const env = await this.ServerApi.env();
            const launcher = `${this.ServerInfo.localPath}/launcher`;
            command.push(`"${launcher}"`);
            env["PATH"] = this.ServerApi.getPathEnv([
                `${this.ServerInfo.localPath}`,
                `${this.ServerInfo.localPath}/binary`,
            ]);
            env["PYTHONIOENCODING"] = "utf-8";
            // 动态端口注入，避免多实例冲突
            env["AIGCPANEL_SERVER_PORT"] = `${serverRuntime.port}`;
            
            // 空闲自动退出时间（秒）通过 launcherPrepareConfigJson 的 setting 通用传递
            // （config.setting.idleTimeout，服务端读取；默认 60，0 = 常驻不退出）
            // 开发模式跳过 launcher 登录检查（生产环境由平台认证，勿设置）
            env["AIGCPANEL_SERVER_DEV"] = "1";
            env["AIGCPANEL_SERVER_PLACEHOLDER_CONFIG"] =
                await this.ServerApi.launcherPrepareConfigJson({
                    id: "comfyui",
                    mode: { type: "watch", watchDelay: 3 },
                    modelConfig: {},
                    setting: this.ServerInfo.setting,
                });
            // console.log('command', JSON.stringify(command))
            shellExited = false; // 每次启动重置进程退出标志
            ready = false;
            stoppingByUser = false;
            outputTail = "";
            const seq = ++spawnSeq;
            const appendOutput = (data: string) => {
                outputTail = (outputTail + data).slice(-4000);
            };
            // 进程在「服务就绪」之前退出：启动已经失败，必须立刻把原因上报页面，
            // 否则调用方只能空等启动超时，任务列表里一直显示「运行中」。
            // 返回值：true = 已处理（不再当作正常退出），false = 就绪后的正常退出。
            const reportStartFailure = (message: string) => {
                if (seq !== spawnSeq) {
                    return true;
                }
                if (offlineAuthPending || stoppingByUser) {
                    return true;
                }
                if (ready) {
                    return false;
                }
                this.ServerApi.file
                    .appendText(
                        this.ServerInfo.logFile,
                        `\nComfyUI server exited before ready: ${message || "unknown"}\n`,
                        { isDataPath: true },
                    )
                    .catch(() => {});
                this.send("error", {
                    ...this.ServerInfo,
                    message: message || "",
                });
                return true;
            };
            shellController = await this.ServerApi.app.spawnShell(command, {
                stdout: (data) => {
                    appendOutput(data);
                    this.ServerApi.file.appendText(
                        this.ServerInfo.logFile,
                        data,
                        {
                            isDataPath: true,
                        },
                    );
                    // 离线授权未激活：输出标记并通知页面弹窗，进程退出后不报错
                    const offlineAuth =
                        this.ServerApi.extractOfflineAuthRequired(data);
                    if (offlineAuth && !offlineAuthPending) {
                        offlineAuthPending = true;
                        this.send("action", {
                            type: "OfflineAuthRequired",
                            ...offlineAuth,
                        });
                    }
                    // 从 stdout 标准输出解析任务结果
                    extractResultFromStdout(data);
                    const result = this.ServerApi.extractResultFromLogs(
                        "comfyui",
                        data,
                    );
                    if (result) {
                        if (result["Action"]) {
                            const action = result["Action"].split(":");
                            this.send("action", {
                                type: action[0],
                                msg: action.length > 1 ? action[1] : "",
                            });
                        }
                    }
                },
                stderr: (data) => {
                    appendOutput(data);
                    this.ServerApi.file.appendText(
                        this.ServerInfo.logFile,
                        data,
                        {
                            isDataPath: true,
                        },
                    );
                },
                success: (data) => {
                    shellExited = true;
                    // 启动器在权重未下载等前置失败时也会以 0 退出（错误写在
                    // stdout），此时不能当作正常停止，否则调用方会空等到超时
                    if (reportStartFailure(lastErrorMessage())) {
                        return;
                    }
                    this.send("success", this.ServerInfo);
                },
                error: (data, code) => {
                    shellExited = true;
                    appendOutput(data);
                    this.ServerApi.file.appendText(
                        this.ServerInfo.logFile,
                        data,
                        {
                            isDataPath: true,
                        },
                    );
                    // 启动阶段的失败 / 等待离线授权 / 用户主动停止都已处理
                    if (reportStartFailure(lastErrorMessage())) {
                        return;
                    }
                    this.send("error", this.ServerInfo);
                },
                env,
                cwd: this.ServerInfo.localPath,
            });
        },
        async ping() {
            if (!serverRuntime.port) {
                return false;
            }
            try {
                const res = await this.ServerApi.request(
                    `${this.url()}system_stats`,
                );
                const ok = !!res && !!res["system"];
                if (ok) {
                    ready = true;
                }
                return ok;
            } catch (e) {
                // console.log('ping error', e)
            }
            return false;
        },
        async stop() {
            this.send("stopping", this.ServerInfo);
            try {
                if (shellController) {
                    // 用户主动停止：随后的进程退出按「已停止」处理，不当作启动失败
                    stoppingByUser = true;
                    shellController.stop();
                    shellController = null;
                }
            } catch (e) {
                // console.log('stop error', e)
            }
            serverRuntime.port = 0;
            ready = false;
            this.send("stopped", this.ServerInfo);
            this.send("success", this.ServerInfo);
        },
        // 中止指定任务：仅当该任务正在执行时才通知启动器取消
        async cancelTask(taskId: string) {
            if (!isRunning || currentTaskId !== taskId) {
                return false;
            }
            await this.ServerApi.launcherCancel(this);
            return true;
        },
        async cancel() {
            await this.ServerApi.launcherCancel(this);
        },
        async submitOfflineAuth(token: string) {
            // 先用 launcher 二进制真实校验（签名/包名/设备码/有效期），通过后由 launcher 写入 auth.json
            const saveRet = await this.offlineAuthSave(token);
            if (saveRet.code !== 0) {
                return saveRet;
            }
            offlineAuthPending = false;
            await this.start();
            return { code: 0, msg: "ok" };
        },
        async offlineAuthSave(token: string) {
            try {
                const env = await this.ServerApi.env();
                env["PATH"] = this.ServerApi.getPathEnv([
                    `${this.ServerInfo.localPath}`,
                    `${this.ServerInfo.localPath}/binary`,
                ]);
                env["AIGCPANEL_SERVER_ROOT"] = this.ServerInfo.localPath;
                const controller = await this.ServerApi.app.spawnShell(
                    [`"${this.ServerInfo.localPath}/launcher"`, "auth", token],
                    {
                        cwd: this.ServerInfo.localPath,
                        env: env,
                        outputEncoding: "utf8",
                    },
                );
                let output = "";
                try {
                    output = await controller.result();
                } catch (e) {
                    output = String(e);
                }
                if (String(output).indexOf("授权码已保存") !== -1) {
                    return { code: 0, msg: "ok" };
                }
                const matched = String(output).match(/Error:\s*([^\r\n]+)/);
                const msg = matched
                    ? matched[1].trim()
                    : String(output).trim().split("\n").pop() ||
                      "OfflineAuthInvalidToken";
                return { code: -1, msg: msg };
            } catch (e) {
                Log.error("comfyui.offlineAuth.save.error", e);
                return { code: -1, msg: String(e) };
            }
        },
        async offlineAuthMachineId() {
            try {
                const env = await this.ServerApi.env();
                env["PATH"] = this.ServerApi.getPathEnv([
                    `${this.ServerInfo.localPath}`,
                    `${this.ServerInfo.localPath}/binary`,
                ]);
                const controller = await this.ServerApi.app.spawnShell(
                    [`"${this.ServerInfo.localPath}/launcher"`, "uuid"],
                    {
                        cwd: this.ServerInfo.localPath,
                        env: env,
                        outputEncoding: "utf8",
                    },
                );
                const output = await controller.result();
                const match = String(output || "").match(
                    /[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){4}/,
                );
                return match ? match[0] : "";
            } catch (e) {
                Log.error("comfyui.offlineAuth.machineId.error", e);
                return "";
            }
        },
        async cancelOfflineAuth() {
            offlineAuthPending = false;
            this.send("error", this.ServerInfo);
            return { code: 0, msg: "ok" };
        },
        async config() {
            // 读取服务端 workflows/*/meta.json，收集全部工作流
            // （每个工作流含 key/title/description/param/hasUserConfig/biz，
            // 供"流程管理"弹窗展示与调用界面选择工作流）
            type WorkflowItem = {
                key: string;
                title: string;
                description: string;
                param: any[];
                hasUserConfig: boolean;
                biz?: string;
            };
            const allWorkflows: WorkflowItem[] = [];
            try {
                const workflowsRoot = `${this.ServerInfo.localPath}/workflows`;
                const dirs = await Files.list(workflowsRoot, {
                    isDataPath: false,
                });
                for (const dir of dirs) {
                    if (!dir.isDirectory) {
                        continue;
                    }
                    const metaPath = `${dir.pathname}/meta.json`;
                    if (
                        !(await Files.exists(metaPath, { isDataPath: false }))
                    ) {
                        continue;
                    }
                    const metaContent = await Files.read(metaPath, {
                        isDataPath: false,
                    });
                    const meta = JSON.parse(metaContent);
                    // 是否已存在用户自定义版本（workflow.user.json）
                    const userWf = `${dir.pathname}/workflow.user.json`;
                    let hasUserConfig = false;
                    try {
                        hasUserConfig = await Files.exists(userWf, {
                            isDataPath: false,
                        });
                    } catch (e) {
                        /* ignore */
                    }
                    allWorkflows.push({
                        key: meta.name || dir.name,
                        title: meta.title || meta.name || dir.name,
                        description: meta.description || "",
                        // 参数定义转换为平台参数表单（ParamForm）兼容格式
                        param: normalizeWorkflowParams(meta.param || []),
                        hasUserConfig,
                        biz: meta.biz || "",
                    });
                }
            } catch (e) {
                Log.error("comfyui.config.workflows.error", String(e));
            }
            // 按平台功能（biz）分组工作流，供各功能调用界面选择
            const supportedBiz = [
                "general",
                "textToImage",
                "imageToImage",
                "textToVideo",
                "imageToVideo",
                "videoGen",
                "asr",
                "soundTts",
                "soundClone",
            ];
            const functions: Record<string, any> = {
                comfyui: { content: ``, param: [] },
            };
            for (const biz of supportedBiz) {
                const wfs = allWorkflows.filter((w) => w.biz === biz);
                functions[biz] = {
                    content: ``,
                    // 可选工作流列表（前端下拉选择，每个工作流不同参数）
                    workflows: wfs,
                    // 兼容：默认第一个工作流的参数
                    param: wfs[0]?.param || [],
                };
            }
            return {
                code: 0,
                msg: "ok",
                data: {
                    httpUrl: serverRuntime.port ? this.url() : null,
                    content: ``,
                    
                    // 全部工作流（ComfyUI 流程管理弹窗用）
                    workflows: allWorkflows,
                    functions,
                },
            };
        },

        // 恢复工作流默认：删除 workflows/<key>/workflow.user.json
        async restoreWorkflow(data: any) {
            const key = data?.comfyuiName || "";
            if (!key) {
                return { code: -1, msg: "comfyuiName required" };
            }
            const userWf = `${this.ServerInfo.localPath}/workflows/${key}/workflow.user.json`;
            let restored = false;
            try {
                if (await Files.exists(userWf, { isDataPath: false })) {
                    await Files.deletes(userWf, { isDataPath: false });
                    restored = true;
                }
            } catch (e) {
                return { code: -1, msg: String(e) };
            }
            return { code: 0, msg: "ok", data: { restored } };
        },

        // ---------- 工作流任务调用（通过 aigcpanel-queue + stdout 通讯） ----------

        /**
         * 结果解析：从服务端结果中提取 url（图片/视频/音频等文件结果）。
         */
        _resultUrlCalculator: async function (data: any, launcherResult: any) {
            if (!("url" in launcherResult.result)) {
                if (launcherResult.result.error) {
                    throw launcherResult.result.error;
                }
                if (launcherResult.result.msg) {
                    throw launcherResult.result.msg;
                }
                throw t("error.runFailedCheckLog");
            }
            return { url: launcherResult.result.url };
        },

        /**
         * 向 comfyui 服务下发工作流任务并等待结果。
         * 服务为 watch 常驻模式：任务写入 aigcpanel-queue/*.queue.json，
         * 结果从 launcher stdout 标准输出（AigcPanelRunResult[<id>][<base64>]）实时解析。
         */
        _callFunc: async function (
            data: any,
            configCalculator: (data: any) => Promise<any>,
            resultDataCalculator: (
                data: any,
                launcherResult: any,
            ) => Promise<any>,
            option?: { timeout: number },
        ) {
            option = Object.assign({ timeout: 24 * 3600 }, option);
            if (isRunning) {
                // 已有任务在执行：返回 retry，不写入 queue（避免任务堆积）
                return {
                    code: 0,
                    msg: "ok",
                    data: { type: "retry", start: 0, end: 0, data: {} },
                };
            }
            isRunning = true;
            currentTaskId = data.id;
            const resultData = {
                type: "success",
                start: Date.now(),
                end: 0,
                data: {},
            };
            try {
                this.send("taskRunning", { id: data.id });
                // 权重未就绪直接抛错（提示先下载权重），不下发注定失败的任务
                await this.ensurePreparedOrThrow();
                // 清理旧缓存，避免同 taskId 残留结果命中
                delete taskResults[data.id];
                const configData = await configCalculator(data);
                configData.setting = this.ServerInfo.setting;
                // 写入 queue 文件（aigcpanel-queue/*.queue.json）
                const queueName = `${Date.now()}_${data.id}.queue.json`;
                const queuePath = `${this.ServerInfo.localPath}/aigcpanel-queue/${queueName}`;
                await Files.write(queuePath, JSON.stringify(configData), {
                    isDataPath: false,
                });
                this.ServerApi.file.appendText(
                    this.ServerInfo.logFile,
                    `Task queued: ${queueName}\n`,
                    { isDataPath: true },
                );

                // 等待结果：从 stdout 解析缓存中获取（AigcPanelRunResult[<id>]）
                // 仅当结果包含业务字段（url/error/msg/End）时视为完成，
                // 避免 resultEnv 输出的设备信息（Device）被误判为任务结果
                const startTime = Date.now();
                const timeoutMS = (option.timeout || 24 * 3600) * 1000;
                const launcherResult = { result: {}, endTime: null };
                const isBusinessResult = (r: any) =>
                    "url" in r || "error" in r || "msg" in r || "End" in r;
                while (Date.now() - startTime < timeoutMS) {
                    const cached = taskResults[data.id];
                    if (cached && isBusinessResult(cached.result)) {
                        Object.assign(launcherResult.result, cached.result);
                        launcherResult.endTime = cached.endTime;
                        this.send("taskResult", {
                            id: data.id,
                            result: launcherResult.result,
                        });
                        break;
                    }
                    // 服务进程已退出但任务未产生结果：任务未被消费（如空闲退出竞态），
                    // 提前失败避免任务无限等待（用户重试时服务会自动重启）
                    if (shellExited) {
                        this.ServerApi.file.appendText(
                            this.ServerInfo.logFile,
                            "ComfyUI process exited before task result, task aborted\n",
                            { isDataPath: true },
                        );
                        throw t("error.comfyuiServiceExited");
                    }
                    await new Promise((r) => setTimeout(r, 1000));
                }
                if (!launcherResult.endTime) {
                    throw t("error.comfyuiTaskNoResult");
                }
                resultData.end = Date.now();
                resultData.data = await resultDataCalculator(
                    data,
                    launcherResult,
                );
                return { code: 0, msg: "ok", data: resultData };
            } catch (e) {
                return { code: -1, msg: e + "" };
            } finally {
                isRunning = false;
                currentTaskId = "";
            }
        },
        // 文生图：通过 param.comfyuiName 选择工作流（prompt 由平台端独立传入）
        textToImage: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig: {
                            type: "comfyuiWorkflow",
                            comfyuiName:
                                param.comfyuiName || "textToImageSd15Demo",
                            param: Object.assign(
                                { prompt: data.prompt },
                                param,
                            ),
                        },
                    };
                },
                this._resultUrlCalculator,
            );
        },

        // 图生图：通过 param.comfyuiName 选择工作流（prompt + image 由平台端独立传入）
        imageToImage: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig: {
                            type: "comfyuiWorkflow",
                            comfyuiName:
                                param.comfyuiName || "imageToImageSd15Demo",
                            images: data.image ? [data.image] : [],
                            param: Object.assign(
                                { prompt: data.prompt },
                                param,
                            ),
                        },
                    };
                },
                this._resultUrlCalculator,
            );
        },

        // 文生视频：通过 param.comfyuiName 选择工作流（prompt 由平台端独立传入）
        textToVideo: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig: {
                            type: "comfyuiWorkflow",
                            comfyuiName: param.comfyuiName || "minimaxH3",
                            param: Object.assign(
                                { prompt: data.prompt },
                                param,
                            ),
                        },
                    };
                },
                this._resultUrlCalculator,
            );
        },

        // 图生视频：通过 param.comfyuiName 选择工作流（prompt + images 由平台端独立传入）
        imageToVideo: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig: {
                            type: "comfyuiWorkflow",
                            comfyuiName:
                                param.comfyuiName || "imageToVideoMiniMaxDemo",
                            images: data.images || [],
                            param: Object.assign(
                                { prompt: data.prompt },
                                param,
                            ),
                        },
                    };
                },
                this._resultUrlCalculator,
            );
        },

        // 数字人（视频对口型）：通过 param.comfyuiName 选择工作流（视频/音频由平台端传入）
        videoGen: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    const modelConfig: any = {
                        type: "comfyuiWorkflow",
                        comfyuiName: param.comfyuiName || "latentsync",
                        param: Object.assign({}, param),
                    };
                    if (data.video) {
                        modelConfig.param.videoPath = data.video;
                    }
                    if (data.audio) {
                        modelConfig.param.audioPath = data.audio;
                    }
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig,
                    };
                },
                this._resultUrlCalculator,
            );
        },

        // 语音识别：通过 param.comfyuiName 选择工作流（audio 由平台端传入）
        asr: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    if (!param.comfyuiName) {
                        throw t("error.comfyuiNoAsrWorkflow");
                    }
                    const modelConfig: any = {
                        type: "comfyuiWorkflow",
                        comfyuiName: param.comfyuiName,
                        param: Object.assign({}, param),
                    };
                    if (data.audio) {
                        modelConfig.param.audioPath = data.audio;
                    }
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig,
                    };
                },
                async (data: any, launcherResult: any) => {
                    if (!("records" in launcherResult.result)) {
                        if (launcherResult.result.error) {
                            throw launcherResult.result.error;
                        }
                        if (launcherResult.result.msg) {
                            throw launcherResult.result.msg;
                        }
                        throw t("error.runFailedCheckLog");
                    }
                    return { records: launcherResult.result.records || [] };
                },
            );
        },

        // 声音合成：通过 param.comfyuiName 选择工作流（text 由平台端独立传入）
        soundTts: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    if (!param.comfyuiName) {
                        throw t("error.comfyuiNoSoundTtsWorkflow");
                    }
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig: {
                            type: "comfyuiWorkflow",
                            comfyuiName: param.comfyuiName,
                            param: Object.assign({ text: data.text }, param),
                        },
                    };
                },
                this._resultUrlCalculator,
            );
        },

        // 声音复刻：通过 param.comfyuiName 选择工作流（text + promptAudio 由平台端传入）
        soundClone: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    if (!param.comfyuiName) {
                        throw t("error.comfyuiNoSoundCloneWorkflow");
                    }
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig: {
                            type: "comfyuiWorkflow",
                            comfyuiName: param.comfyuiName,
                            param: Object.assign({ text: data.text }, param),
                        },
                    };
                },
                this._resultUrlCalculator,
            );
        },

        // 通用工作流（工具"通用ComfyUI"）：选择 biz 未识别的任意工作流，
        // 按该工作流 meta.json 的 param 定义渲染表单后调用。
        // 结果返回 {url, files}，前端按输出类型展示（file 单文件 / files 多文件 / text 文本）。
        general: async function (data: any) {
            return this._callFunc(
                data,
                async (data: any) => {
                    const param = data.param || {};
                    if (!param.comfyuiName) {
                        throw t("error.comfyuiWorkflowRequired");
                    }
                    return {
                        id: data.id,
                        mode: "local",
                        modelConfig: {
                            type: "comfyuiWorkflow",
                            comfyuiName: param.comfyuiName,
                            // 输入统一由 param 普通对象承载（image/video 等文件路径
                            // 作为字段值），模型端自动识别上传，无需特殊输入字段
                            param,
                        },
                    };
                },
                async (data: any, launcherResult: any) => {
                    const r = launcherResult.result;
                    if (!("url" in r) && !("files" in r)) {
                        if (r.error) {
                            throw r.error;
                        }
                        if (r.msg) {
                            throw r.msg;
                        }
                        throw t("error.runFailedCheckLog");
                    }
                    // 返回全部输出文件（url 主文件 + files 列表），前端按类型展示
                    return {
                        url: r.url || null,
                        files: r.files || (r.url ? [r.url] : []),
                    };
                },
            );
        },
    } as ServerContext;
    self = context;
    return context;
};
