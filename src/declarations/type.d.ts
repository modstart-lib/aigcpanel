type DefsPage = {
    onShow: (cb: Function) => void;
    onHide: (cb: Function) => void;
    onMaximize: (cb: Function) => void;
    onUnmaximize: (cb: Function) => void;
    onEnterFullScreen: (cb: Function) => void;
    onLeaveFullScreen: (cb: Function) => void;
    onShowQuitConfirmDialog: (cb: Function) => void;
    onBroadcast: (type: string, cb: (data: any) => void) => void;
    offBroadcast: (type: string, cb: (data: any) => void) => void;
    registerCallPage: (
        name: string,
        cb: (
            resolve: (data: any) => void,
            reject: (error: string) => void,
            data: any,
        ) => void,
    ) => void;
    createChannel: (cb: (data: any) => void) => string;
    destroyChannel: (channel: string) => void;
    ipcSendToHost: (channel: string, type: string, data?: any) => void;
    ipcSend: (channel: string, type: string, data?: any) => void;
};
type ServerPrepareStatus = {
    required: boolean;
    ready: boolean;
    percent?: number;
    size?: number;
    manifest?: string;
    running?: boolean;
    paused?: boolean;
    error?: string | null;
    logFile?: string;
    progress?: {
        phase?: string;
        percent?: number;
        doneSize?: number;
        totalSize?: number;
        doneFiles?: number;
        files?: number;
        file?: string;
        error?: string | null;
    } | null;
};

type DefsMapi = {
    app: {
        getPreload: () => Promise<string>;
        resourcePathResolve: (filePath: string) => Promise<string>;
        extraPathResolve: (filePath: string) => Promise<string>;
        platformName: () => "win" | "osx" | "linux" | null;
        platformArch: () => "x86" | "arm64" | null;
        isPlatform: (platform: "win" | "osx" | "linux") => boolean;
        quit: () => Promise<void>;
        restart: () => Promise<void>;
        windowMin: (name?: string) => Promise<void>;
        windowMax: (name?: string) => Promise<void>;
        windowSetSize: (
            name: string | null,
            width: number,
            height: number,
            option?: {
                includeMinimumSize: boolean;
                center: boolean;
            },
        ) => Promise<void>;
        windowOpen: (name: string, option?: any) => Promise<void>;
        windowHide: (name?: string) => Promise<void>;
        windowClose: (name?: string) => Promise<void>;
        windowMove: (
            name: string | null,
            data: {
                mouseX: number;
                mouseY: number;
                width: number;
                height: number;
            },
        ) => Promise<void>;
        openExternal: (url: string) => Promise<void>;
        openPath: (url: string) => Promise<void>;
        showItemInFolder: (url: string) => Promise<void>;
        appEnv: () => Promise<any>;
        setRenderAppEnv: (env: any) => Promise<void>;
        isDarkMode: () => Promise<boolean>;
        shell: (
            command: string,
            option?: {
                cwd?: string;
                outputEncoding?: string;
                shell?: boolean;
            },
        ) => Promise<void>;
        spawnShell: (
            command: string | string[],
            option: {
                stdout?: (data: string, process: any) => void;
                stderr?: (data: string, process: any) => void;
                success?: (process: any) => void;
                error?: (msg: string, exitCode: number, process: any) => void;
                cwd?: string;
                outputEncoding?: string;
                env?: Record<string, any>;
                shell?: boolean;
            } | null,
        ) => Promise<{
            stop: () => void;
            send: (data: any) => void;
            result: () => Promise<string>;
        }>;
        spawnBinary: (
            binary: string,
            args: string[],
            option?: {
                stdout?: (data: string, process: any) => void;
                stderr?: (data: string, process: any) => void;
                success?: (process: any) => void;
                error?: (msg: string, exitCode: number, process: any) => void;
                cwd?: string;
                outputEncoding?: string;
                env?: Record<string, any>;
                shell?: boolean;
            } | null,
        ) => Promise<string>;
        availablePort: (
            start: number,
            lockKey?: string,
            lockTime?: number,
        ) => Promise<number>;
        fixExecutable: (executable: string) => Promise<void>;
        getClipboardText: () => Promise<string>;
        setClipboardText: (text: string) => Promise<void>;
        getClipboardImage: () => Promise<string>;
        setClipboardImage: (image: string) => Promise<void>;
        getUserAgent: () => string;
        toast: (
            msg: string,
            option?: {
                duration?: number;
                status?: "success" | "error";
            },
        ) => Promise<void>;
        setupList: () => Promise<
            {
                name: string;
                title: string;
                status: "success" | "fail";
                desc: string;
                steps: {
                    title: string;
                    image: string;
                }[];
            }[]
        >;
        setupOpen: (name: string) => Promise<void>;
        setupIsOk: () => Promise<boolean>;
        getBuildInfo: () => Promise<{
            buildTime: string;
        }>;
        collect: (options?: {}) => Promise<any>;
        setAutoLaunch: (enable: boolean, options?: {}) => Promise<boolean>;
        getAutoLaunch: (options?: {}) => Promise<boolean>;
        cliStatus: () => Promise<CliStatusInfo>;
        cliInstall: () => Promise<CliActionResult>;
        cliUninstall: () => Promise<CliActionResult>;
    };
    config: {
        get: (key: string, defaultValue: any = null) => Promise<any>;
        set: (key: string, value: any) => Promise<void>;
        all: () => Promise<any>;
        getEnv: (key: string, defaultValue: any = null) => Promise<any>;
        setEnv: (key: string, value: any) => Promise<void>;
        allEnv: () => Promise<any>;
    };
    log: {
        root: () => string;
        info: (msg: string, data: any = null) => Promise<void>;
        error: (msg: string, data: any = null) => Promise<void>;
        collect: (option?: {
            startTime?: string;
            endTime?: string;
            limit?: number;
        }) => Promise<string>;
    };
    storage: {
        all: () => Promise<any>;
        get: (group: string, key: string, defaultValue: any) => Promise<any>;
        set: (group: string, key: string, value: any) => Promise<void>;
        write: (group: string, value: any) => Promise<void>;
        read: (group: string, defaultValue: any = null) => Promise<any>;
    };
    db: {
        execute: (sql: string, params: any = []) => Promise<any>;
        insert: (sql: string, params: any = []) => Promise<any>;
        first: (sql: string, params: any = []) => Promise<any>;
        select: (sql: string, params: any = []) => Promise<any>;
        update: (sql: string, params: any = []) => Promise<any>;
        delete: (sql: string, params: any = []) => Promise<any>;
        isFileReferenced: (
            filePath: string,
            excludeTable: string,
            excludeId: number,
        ) => Promise<boolean>;
    };
    file: {
        fullPath: (path: string) => Promise<string>;
        exists: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<boolean>;
        isDirectory: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<boolean>;
        mkdir: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<void>;
        list: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<
            {
                name: string;
                pathname: string;
                isDirectory: boolean;
                size: number;
                lastModified: number;
            }[]
        >;
        listAll: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<any[]>;
        write: (
            path: string,
            data: any,
            option?: { isDataPath?: boolean },
        ) => Promise<void>;
        writeBuffer: (
            path: string,
            data: any,
            option?: { isDataPath?: boolean },
        ) => Promise<void>;
        writeStream: (
            path: string,
            stream: any,
            option?: { isDataPath?: boolean },
        ) => Promise<void>;
        read: (path: string, option?: { isDataPath?: boolean }) => Promise<any>;
        readBuffer: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<any>;
        readStream: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<ReadableStream | null>;
        deletes: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<void>;
        clean: (
            paths: string[],
            option?: { isDataPath?: boolean },
        ) => Promise<void>;
        rename: (
            pathOld: string,
            pathNew: string,
            option?: {
                isDataPath?: boolean;
                overwrite?: boolean;
            },
        ) => Promise<void>;
        copy: (
            pathOld: string,
            pathNew: string,
            option?: {
                isDataPath?: boolean;
                overwrite?: boolean;
            },
        ) => Promise<void>;
        temp: (
            ext: string = "tmp",
            prefix: string = "file",
            suffix: string = "",
        ) => Promise<string>;
        tempDir: (prefix: string = "dir") => Promise<string>;
        watchText: (
            path: string,
            callback: (data: {}) => void,
            option?: {
                isDataPath?: boolean;
                limit?: number;
            },
        ) => Promise<{
            stop: Function;
        }>;
        appendText: (
            path: string,
            data: any,
            option?: { isDataPath?: boolean },
        ) => Promise<void>;
        download: (
            url: string,
            path?: string | null,
            option?: {
                isDataPath?: boolean;
                userAgent?: string;
                progress?: (percent: number, total: number) => void;
            },
        ) => Promise<string>;
        openFile: (
            options: {
                filters?: {
                    name: string;
                    extensions: string[];
                }[];
                properties?: "multiSelections"[];
            } = {},
        ) => Promise<string | null>;
        openDirectory: (options: {} = {}) => Promise<string | null>;
        openSave: (options: {} = {}) => Promise<string | null>;
        ext: (path: string) => Promise<string>;
        stat: (
            path: string,
            option?: { isDataPath?: boolean },
        ) => Promise<{
            size: number;
            isDirectory: boolean;
            lastModified: number;
        }>;
        // 目录所在磁盘的剩余空间（字节）；无法查询时为 null
        availableSpace: (
            path?: string,
            option?: { isDataPath?: boolean },
        ) => Promise<number | null>;
        textToName: (
            text: string,
            ext: string = "",
            maxLimit: number = 100,
        ) => string;
        pathToName: (
            path: string,
            includeExt: boolean = true,
            maxLimit: number = 100,
        ) => string;
        dataRoot: () => Promise<string>;
        dataRootDefault: () => Promise<string>;
        isDataRootCustom: () => Promise<boolean>;
        hubRootDefault: () => Promise<string>;
        hubRoot: () => Promise<string>;
        hubSave: (
            file: string,
            option?: {
                ext?: string;
                returnFullPath?: boolean;
                ignoreWhenInHub?: boolean;
                cleanOld?: boolean;
                saveGroup?: string;
                savePath?: string;
                savePathParam?: {
                    [key: string]: any;
                };
            },
        ) => Promise<string>;
        hubSaveContent: (
            content: string,
            option: {
                ext: string;
                returnFullPath?: boolean;
                saveGroup?: string;
                savePath?: string;
                savePathParam?: {
                    [key: string]: any;
                };
            },
        ) => Promise<string>;
        hubDelete: (
            file: string,
            option?: {
                isDataPath?: boolean;
                ignoreWhenNotInHub?: boolean;
                tryLaterWhenFailed?: boolean;
            },
        ) => Promise<void>;
        hubFullPath: (file: string) => Promise<string>;
        hubFile: (
            ext: string,
            option?: {
                returnFullPath?: boolean;
                saveGroup?: string;
                savePath?: string;
                savePathParam?: {
                    [key: string]: any;
                };
            },
        ) => Promise<string>;
        isHubFile: (file: string) => Promise<boolean>;
        cacheForget: (key: any) => Promise<void>;
        cacheSet: (key: any, data: any) => Promise<void>;
        cacheGet: <T>(key: any) => Promise<T | null>;
        cacheGetPath: (key: any) => Promise<string | null>;
    };
    updater: {
        checkForUpdate: () => Promise<any>;
        getState: () => Promise<any>;
        probe: (channels: Array<{ title: string; url: string }>) => Promise<
            Array<{
                title: string;
                url: string;
                ok: boolean;
                latency: number;
            }>
        >;
        download: (payload?: { url?: string; asset?: any }) => Promise<any>;
        cancelDownload: () => Promise<any>;
        preflight: () => Promise<
            Array<{
                type: "server" | "process" | "app";
                id?: string;
                name: string;
                detail?: string;
            }>
        >;
        stopBlockers: () => Promise<
            Array<{
                type: "server" | "process" | "app";
                id?: string;
                name: string;
                detail?: string;
            }>
        >;
        install: () => Promise<{
            ok: boolean;
            error?: string;
            blockers: Array<any>;
            state: any;
            result?: any;
        }>;
        openDownloadedFile: () => Promise<boolean>;
        openDownloadPage: () => Promise<boolean>;
        onState: (cb: (state: any) => void) => () => void;
        getCheckAtLaunch: () => Promise<"yes" | "no">;
        setCheckAtLaunch: (value: "yes" | "no") => Promise<void>;
    };
    statistics: {
        tick: (name: string, data: any = null) => Promise<void>;
    };
    event: {
        send: (name: string, type: string, data: any) => void;
        callPage: (
            name: string,
            type: string,
            data?: any,
            option?: {
                waitReadyTimeout?: number;
                timeout?: number;
            },
        ) => Promise<ApiResult<any>>;
        // channel main <-> render
        channelSend: (channel: string, data: any) => Promise<void>;
    };
    user: {
        open: (option?: {
            readyParam: {
                page?: string;
                [key: string]: any;
            };
        }) => Promise<void>;
        get: () => Promise<{
            apiToken: string;
            user: {
                id: string;
                name: string;
                avatar: string;
            };
            data: {};
            basic: {};
        }>;
        refresh: () => Promise<void>;
        getApiToken: () => Promise<string>;
        getWebEnterUrl: (url: string) => Promise<string>;
        openWebUrl: (url: string) => Promise<void>;
        apiPost: (
            url: string,
            data: Record<string, any>,
            option?: {
                throwException?: boolean;
            },
        ) => Promise<any>;
    };
    misc: {
        getZipFileContent: (path: string, pathInZip: string) => Promise<string>;
        unzip: (
            zipPath: string,
            dest: string,
            option?: { process: Function },
        ) => Promise<void>;
        zip: (
            zipPath: string,
            sourceDir: string,
            option?: { end?: (archive: any) => void },
        ) => Promise<void>;
        request: (option: {
            url: string;
            method?: "GET" | "POST";
            responseType?: "json" | "text" | "arraybuffer";
            headers?: any;
            data?: any;
        }) => Promise<any>;
    };
    httpserver: {
        status: () => Promise<{
            running: boolean;
            port: number;
            bindAddr: string;
            localAddr: string;
            lanEnabled: boolean;
            lanAddr: string;
        }>;
        start: () => Promise<{ code: number; msg?: string }>;
        stop: () => Promise<{ code: number }>;
        restart: () => Promise<{ code: number; msg?: string }>;
        getConfig: () => Promise<{
            lanEnabled: boolean;
            port: number;
            token: string;
        }>;
        setConfig: (config: any) => Promise<{ code: number; msg?: string }>;
    };
    server: {
        listGpus: () => Promise<
            {
                id: string;
                name: string;
                size: number;
            }[]
        >;
        runningServerCount: (count: number | null) => Promise<number>;
        isSupport: (serverInfo: ServerInfo) => Promise<boolean>;
        start: (serverInfo: ServerInfo) => Promise<void>;
        prepare: (serverInfo: ServerInfo) => Promise<ServerPrepareStatus>;
        prepareStatus: (serverInfo: ServerInfo) => Promise<ServerPrepareStatus>;
        pausePrepare: (serverInfo: ServerInfo) => Promise<boolean>;
        stop: (serverInfo: ServerInfo) => Promise<void>;
        cancel: (serverInfo: ServerInfo, taskId?: string) => Promise<any>;
        submitOfflineAuth: (
            serverInfo: ServerInfo,
            token: string,
        ) => Promise<{ code: number; msg?: string }>;
        cancelOfflineAuth: (
            serverInfo: ServerInfo,
        ) => Promise<{ code: number; msg?: string }>;
        offlineAuthToken: (
            serverInfo: ServerInfo,
        ) => Promise<{ code: number; data?: { token: string } }>;
        offlineAuthInfo: (serverInfo: ServerInfo) => Promise<{
            code: number;
            data?: { token: string; machineId?: string };
        }>;
        saveOfflineAuth: (
            serverInfo: ServerInfo,
            token: string,
        ) => Promise<{ code: number; msg?: string }>;
        revokeOfflineAuth: (
            serverInfo: ServerInfo,
        ) => Promise<{ code: number; msg?: string }>;
        deletes: (serverInfo: ServerInfo) => Promise<void>;
        ping: (serverInfo: ServerInfo) => Promise<boolean>;
        config: (serverInfo: ServerInfo) => Promise<any>;
        apiVoiceTest: (config: any, text: string) => Promise<any>;
        callFunction: (
            serverInfo: ServerInfo,
            method: string,
            data: ServerCallFunctionData,
            option?: ServerCallFunctionOption,
        ) => Promise<ServerCallFunctionResult>;
        callFunctionWithException: (
            serverInfo: ServerInfo,
            method: string,
            data: ServerCallFunctionData,
            option?: ServerCallFunctionOption,
        ) => Promise<ServerCallFunctionResult>;
    };
    opencodeAgent: {
        generate: (input: {
            provider: {
                type: string;
                apiUrl: string;
                apiHost: string;
                apiPath: string;
                apiKey: string;
                modelId: string;
            };
            text: string;
            /** Inline data URLs attached to this turn. */
            images?: string[];
            businessId?: string;
            sceneTitle?: string;
            promptDefault?: string;
            systemPrompt?: string;
            currentValue?: string;
            formItems?: Array<{ name: string; label: string; type?: string }>;
            opencodeSessionId?: string;
            directory?: string;
            title?: string;
            timeoutMs?: number;
            clientId?: string;
        }) => Promise<{
            ok: boolean;
            message: string;
            opencodeSessionId: string;
            appliedText?: string;
            error?: string;
        }>;
        sessionList: (input: { businessId?: string }) => Promise<{
            sessions: Array<{
                id: string;
                title: string;
                metadata?: Record<string, any>;
                created?: number;
                updated?: number;
            }>;
        }>;
        sessionContext: (input: {
            opencodeSessionId?: string;
        }) => Promise<{ messages: any[] }>;
        sessionRemove: (input: {
            opencodeSessionId?: string;
        }) => Promise<{ removed: boolean }>;
        interrupt: (input?: { clientId?: string }) => Promise<{ ok: boolean }>;
        onProgress: (
            callback: (data: {
                clientId?: string;
                messages: Array<{
                    id?: string;
                    type?: string;
                    content?: Array<{
                        type: string;
                        text?: string;
                        name?: string;
                        id?: string;
                        durationMs?: number;
                        state?: any;
                    }>;
                }>;
            }) => void,
        ) => () => void;
    };
};

declare global {
    type CliInstallKind = "symlink" | "junction" | "copy";

    type CliStatusInfo = {
        platform: "win" | "osx" | "linux";
        binPath: string;
        binExists: boolean;
        installed: boolean;
        targetMatches: boolean;
        target: string;
        kind: CliInstallKind;
        location: {
            kind: CliInstallKind;
            path: string;
            dir: string;
        };
        inPath: boolean;
        pathHint: string;
    };

    type CliActionResult = {
        ok: boolean;
        code?: string;
        message?: string;
        status?: CliStatusInfo;
    };

    interface Window {
        __page: DefsPage;
        $mapi: DefsMapi;
    }

    const __page: DefsPage;
    const $mapi: DefsMapi;
}

export {};
