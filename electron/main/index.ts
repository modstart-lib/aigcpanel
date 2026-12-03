import { app, BrowserWindow, desktopCapturer, session, shell } from "electron";
import { optimizer } from "@electron-toolkit/utils";
import * as remoteMain from "@electron/remote/main";
import path from "node:path";
import fs from "node:fs";

/** process.js 必须位于非依赖项的顶部 */
import { isDummy } from "../lib/process";
import { AppEnv, AppRuntime } from "../mapi/env";
import { MAPI } from "../mapi/main";

import { WindowConfig } from "../config/window";
import { AppConfig } from "../../src/config";
import Log from "../mapi/log/main";
import { ConfigMenu } from "../config/menu";
import { ConfigLang, t } from "../config/lang";
import { ConfigContextMenu } from "../config/contextMenu";
import { preloadDefault, rendererLoadPath } from "../lib/env-main";
import { Page } from "../page";
import { ConfigTray } from "../config/tray";
import { icnsLogoPath, icoLogoPath, logoPath } from "../config/icon";
import { isDev, isMac, isPackaged } from "../lib/env";
import { executeHooks } from "../lib/hooks";
import { loadClientConfig } from "../lib/clientConfig";
import { DevToolsManager } from "../lib/devtools";
import { Diagnostics } from "../lib/diagnostics";
import { AppsMain } from "../mapi/app/main";
import { ServerMain } from "../mapi/server/main";
import { DBMain } from "../mapi/db/main";
import {
    normalizeQuitTaskCount,
    quitTaskCountQuery,
    quitWorkflowCountQuery,
} from "../../src/lib/quitGuard";
import { HttpServerMain } from "../mapi/httpserver/main";
import ConfigMain from "../mapi/config/main";
import { reportError } from "../mapi/log/beacon";

const isDummyNew = isDummy;

if (process.env["ELECTRON_ENV_PROD"]) {
    DevToolsManager.setEnable(false);
}

process.on("uncaughtException", (reason) => {
    let error: any = reason;
    if (error instanceof Error) {
        error = [error.message, error.stack].join("\n");
    }
    Log.error("UncaughtException", error);
    reportError(
        reason instanceof Error ? reason.message : String(reason),
        reason instanceof Error ? reason.stack : undefined,
    );
});

process.on("unhandledRejection", (reason) => {
    Log.error("UnhandledRejection", reason);
    let error: any = reason;
    if (error instanceof Error) {
        error = [error.message, error.stack].join("\n");
    }
    Log.error("UnhandledRejection", error);
    reportError(
        reason instanceof Error ? (reason as Error).message : String(reason),
        reason instanceof Error ? (reason as Error).stack : undefined,
    );
});

// Runtime diagnostics: renderer crashes, unresponsive windows, load failures,
// child (GPU/utility) process crashes and periodic memory snapshots, all
// written to the standard log file for post-mortem analysis. Must be
// registered before any window is created.
Diagnostics.register();

// Ensure consistent app name (macOS uses Info.plist CFBundleName from the dev binary,
// which would be "Electron" instead of "aigcpanel" without this explicit override)
if (app.getName() !== "aigcpanel") {
    app.setName("aigcpanel");
}

// 数据目录覆盖：AIGCPANEL_DATA_ROOT 环境变量（有值时）重定向整个 userData 目录，
// 使 database.db / storage / config.json / cli-auth.json / logs 及单实例锁全部落到独立目录，
// 实现「正式使用数据与开发测试完全隔离」。
// 必须在 requestSingleInstanceLock() 与 app.getPath("userData") 之前执行，否则锁文件与
// 后续所有 userData 相关路径仍会落在默认目录。
// Record the default Electron userData before redirecting it via setPath("userData", ...),
// so the setup page can tell whether the effective data directory has been customized.
const defaultUserData = app.getPath("userData");

const clientConfig = loadClientConfig();
if (clientConfig.dataPath) {
    app.setPath("userData", clientConfig.dataPath);
}

app.disableHardwareAcceleration();

// Set application name for Windows 10+ notifications
if (process.platform === "win32") app.setAppUserModelId(app.getName());

if (!app.requestSingleInstanceLock()) {
    app.quit();
    process.exit(0);
}

const hasSplashWindow = true;

AppEnv.appRoot = process.env.APP_ROOT;
AppEnv.appData = app.getPath("appData");
AppEnv.userData = app.getPath("userData");
AppEnv.dataRoot = path.join(AppEnv.userData, "data");
AppEnv.dataRootDefault = path.join(defaultUserData, "data");

if (!fs.existsSync(AppEnv.dataRoot)) {
    fs.mkdirSync(AppEnv.dataRoot, { recursive: true });
}
for (const dir of ["logs", "storage"]) {
    if (!fs.existsSync(path.join(AppEnv.dataRoot, dir))) {
        fs.mkdirSync(path.join(AppEnv.dataRoot, dir), { recursive: true });
    }
}

AppEnv.isInit = true;

// @electron/remote requires its main-process IPC handlers to be installed before
// any window calls `main.enable(webContents)`; without this the renderer's
// `require("@electron/remote")` blocks forever on the sync IPC reply.
if (!remoteMain.isInitialized()) {
    remoteMain.initialize();
}

MAPI.init();
ConfigContextMenu.init();

Log.info("Starting");
Log.info("LaunchInfo", {
    isPackaged,
    userData: AppEnv.userData,
    dataRoot: AppEnv.dataRoot,
});

/**
 * 正式版本隐藏窗口时同步隐藏 Dock 图标（托盘常驻）；开发环境保留图标，
 * 方便开发者在关窗后还能点 Dock 图标恢复，或用 Cmd+Q 退出。
 */
const hideDock = () => {
    if (isMac && isPackaged) {
        app.dock.hide();
    }
};

/**
 * Hide the main window instead of destroying it. The renderer keeps running
 * tasks and its full state, so the tray / Dock can bring back the same window.
 */
const hideMainWindow = () => {
    const win = AppRuntime.mainWindow;
    if (!win || win.isDestroyed()) {
        return;
    }
    if (isMac && win.isFullScreen()) {
        // 先退出全屏再隐藏：macOS 上隐藏一个全屏窗口会在原 Space 留下黑屏
        win.once("leave-full-screen", () => {
            if (!win.isDestroyed()) {
                win.hide();
                hideDock();
            }
        });
        win.setFullScreen(false);
        return;
    }
    win.hide();
    hideDock();
};

async function createWindow(option?: {
    /** Show the splash screen first. Default: only on initial launch. */
    splash?: boolean;
    /** Show the window immediately. Default: only when there is no splash. */
    immediate?: boolean;
}) {
    const withSplash = option?.splash ?? hasSplashWindow;
    const showImmediately = option?.immediate ?? !withSplash;
    let icon = logoPath;
    if (process.platform === "win32") {
        icon = icoLogoPath;
    } else if (process.platform === "darwin") {
        icon = icnsLogoPath;
    }
    if (withSplash) {
        AppRuntime.splashWindow = new BrowserWindow({
            title: AppConfig.title,
            width: 600,
            height: 350,
            transparent: true,
            frame: false,
            alwaysOnTop: true,
            hasShadow: true,
            skipTaskbar: true,
        });
        rendererLoadPath(AppRuntime.splashWindow, "splash.html");
    }
    const win = new BrowserWindow({
        show: showImmediately,
        title: AppConfig.title,
        ...(!isPackaged ? { icon } : {}),
        frame: false,
        transparent: false,
        hasShadow: true,
        center: true,
        minWidth: WindowConfig.initWidth,
        minHeight: WindowConfig.initHeight,
        width: WindowConfig.initWidth,
        height: WindowConfig.initHeight,
        backgroundColor: await AppsMain.defaultDarkModeBackgroundColor(),
        titleBarStyle: "hidden",
        trafficLightPosition: { x: 10, y: 11 },
        backgroundThrottling: false,
        webPreferences: {
            preload: preloadDefault,
            // Warning: Enable nodeIntegration and disable contextIsolation is not secure in production
            nodeIntegration: true,
            webSecurity: false,
            webviewTag: true,
            // Consider using contextBridge.exposeInMainWorld
            // Read more on https://www.electronjs.org/docs/latest/tutorial/context-isolation
            contextIsolation: false,
            // sandbox: false,
        },
    });

    AppRuntime.mainWindow = win;
    win.on("closed", () => {
        // Only clear the reference when it still points at this window; a new
        // window may already have replaced it.
        if (AppRuntime.mainWindow === win) {
            AppRuntime.mainWindow = null;
        }
    });
    win.on("show", async () => {
        await executeHooks(win, "Show");
    });
    win.on("hide", async () => {
        await executeHooks(win, "Hide");
    });

    // 关闭窗口的处理：主窗口被销毁后，renderer 里的任务、连接和状态全部丢失，
    // 托盘/Dock 只能给出一个空白窗口；Windows/Linux 还会走 window-all-closed ->
    // app.quit，再被 before-quit 拦下，成了「窗口没了、toast 反复开关」的状态。
    // 因此只有真正退出（before-quit 放行，quitForce = true）时才允许销毁窗口。
    win.on("close", (event) => {
        if ((app as any).quitForce) {
            return;
        }
        // macOS：关闭窗口只隐藏，绝不销毁，保证工作状态不中断。
        if (isMac) {
            event.preventDefault();
            if (isDev) {
                // 开发环境没有退出确认：关闭 = 隐藏到托盘
                hideMainWindow();
                return;
            }
            executeHooks(win, "ShowQuitConfirmDialog");
            return;
        }
        // Windows/Linux：非开发环境先弹退出确认
        if (!isDev) {
            executeHooks(win, "ShowQuitConfirmDialog");
            event.preventDefault();
        }
    });
    win.on("enter-full-screen", () => {
        executeHooks(win, "EnterFullScreen");
    });
    win.on("leave-full-screen", () => {
        executeHooks(win, "LeaveFullScreen");
    });

    rendererLoadPath(win, "index.html");
    DevToolsManager.register("Main", win);

    win.webContents.on("did-finish-load", () => {
        if (withSplash) {
            win.show();
            setTimeout(() => {
                try {
                    AppRuntime.splashWindow?.close();
                    AppRuntime.splashWindow = null;
                    // win.webContents.openDevTools({
                    //     mode: 'detach',
                    // })
                } catch (e) {}
            }, 1000);
        }
        Page.ready("main");
        DevToolsManager.autoShow(win);
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith("https:")) shell.openExternal(url);
        return { action: "deny" };
    });
}

/**
 * Create the main window at most once at a time. A second call while creation is
 * still running (for example `activate` firing during startup) waits for the
 * same promise instead of opening a duplicate window.
 */
let mainWindowCreating: Promise<void> | null = null;

const ensureMainWindow = async (option?: {
    splash?: boolean;
    immediate?: boolean;
}) => {
    const existing = AppRuntime.mainWindow;
    if (existing && !existing.isDestroyed()) {
        return;
    }
    if (!mainWindowCreating) {
        mainWindowCreating = createWindow(option)
            .catch((e) => {
                Log.error("App.createWindow.error", e);
            })
            .finally(() => {
                mainWindowCreating = null;
            });
    }
    await mainWindowCreating;
};

/**
 * Bring the main window back to the front, recreating it when the user closed
 * it. Shared by the tray menu, the Dock icon (`activate`) and a second launch so
 * all three recover the window the same way.
 */
const revealMainWindow = async () => {
    // Startup in progress: the splash is up and will show the main window once
    // the page has loaded, so do not raise it early.
    const splash = AppRuntime.splashWindow;
    if (splash && !splash.isDestroyed()) {
        return;
    }
    let win = AppRuntime.mainWindow;
    if (!win || win.isDestroyed()) {
        // The window was closed: build a fresh one without the splash screen.
        await ensureMainWindow({ splash: false, immediate: true });
        win = AppRuntime.mainWindow;
        if (!win || win.isDestroyed()) {
            return;
        }
    }
    if (isMac) {
        try {
            // dock.show() is asynchronous and switches the app back from accessory
            // to regular mode. Showing the window before it resolves leaves the app
            // in accessory mode, where macOS does not raise the window, so it looks
            // like clicking "Show Main Window" did nothing.
            await app.dock.show();
            // Undo an app level hide (Cmd+H), which win.show() alone cannot do.
            if (app.isHidden()) {
                app.show();
            }
            // Activate the app first, otherwise the window opens behind the app
            // that currently has focus.
            app.focus({ steal: true });
        } catch (e) {
            // Never block showing the window because activation failed.
            Log.error("App.revealMainWindow.activate.error", e);
        }
    }
    if (win.isMinimized()) {
        win.restore();
    }
    win.show();
    win.focus();
};

app.whenReady()
    .then(() => {
        session.defaultSession.setDisplayMediaRequestHandler(
            (request, callback) => {
                desktopCapturer
                    .getSources({ types: ["screen"] })
                    .then((sources) => {
                        // Grant access to the first screen found.
                        callback({ video: sources[0], audio: "loopback" });
                    });
            },
        );
    })
    .then(ConfigLang.readyAsync)
    .then(() => {
        MAPI.ready();
        ConfigMenu.ready();
        ConfigTray.ready(revealMainWindow);
        HttpServerMain.start().catch((err: any) => {
            Log.error("HttpServer auto-start failed", err);
        });
        app.on("browser-window-created", (_, window) => {
            optimizer.watchWindowShortcuts(window);
        });
        ensureMainWindow();
    });

const isMainRendererAlive = () => {
    const win = AppRuntime.mainWindow;
    if (!win || win.isDestroyed()) {
        return false;
    }
    return !!win.webContents && !win.webContents.isDestroyed();
};

/**
 * 未完成任务数：运行中 + 排队中的用户任务，加上正在运行的工作流。
 * 数据库未就绪或查询失败时返回 0（不拦截），避免用户退不出应用。
 */
const getUnfinishedTaskCount = async (): Promise<number> => {
    try {
        const taskQuery = quitTaskCountQuery();
        const taskRow = await DBMain.first(taskQuery.sql, taskQuery.params);
        const counts = normalizeQuitTaskCount(taskRow);
        const workflowQuery = quitWorkflowCountQuery();
        const workflowRow = await DBMain.first(
            workflowQuery.sql,
            workflowQuery.params,
        );
        const workflowCount = Number(workflowRow?.cnt || 0);
        return (
            counts.running +
            counts.queued +
            (Number.isFinite(workflowCount) && workflowCount > 0
                ? Math.floor(workflowCount)
                : 0)
        );
    } catch (e) {
        Log.error("App.beforeQuit.taskCheck.error", e);
        return 0;
    }
};

const showQuitBlocked = async (taskCount: number) => {
    if (taskCount > 0) {
        AppsMain.toast(
            t("app.exitTasksRunningHint", {
                count: taskCount,
            }),
        );
        // 把主窗口和退出面板带出来：托盘/Cmd+Q 只有 toast 的话，用户不知道去停什么
        try {
            await revealMainWindow();
            const win = AppRuntime.mainWindow;
            if (win && !win.isDestroyed()) {
                executeHooks(win, "ShowQuitConfirmDialog", {
                    force: true,
                });
            }
        } catch (e) {
            Log.error("App.beforeQuit.showBlocked.error", e);
        }
        return;
    }
    AppsMain.toast(
        t("app.localServersRunningQuitHint", {
            count: ServerMain.getRunningServerCount(),
        }),
    );
};

let quitCheckRunning = false;

app.on("before-quit", (event) => {
    // 自动升级流程已经在预检阶段停止所有服务与任务，允许直接退出
    if ((app as any).updateQuit) {
        return;
    }
    // 本次退出已经通过检查：放行（quitForce 让窗口可以真正关闭）
    if ((app as any).quitApproved) {
        (app as any).quitForce = true;
        return;
    }
    event.preventDefault();
    if (quitCheckRunning) {
        return;
    }
    quitCheckRunning = true;
    // 渲染进程已经销毁时任务不可能继续跑，只保留本地服务检查
    const taskPromise = isMainRendererAlive()
        ? getUnfinishedTaskCount()
        : Promise.resolve(0);
    taskPromise
        .then((taskCount) => {
            quitCheckRunning = false;
            const serverCount = ServerMain.getRunningServerCount();
            if (taskCount <= 0 && serverCount <= 0) {
                (app as any).quitApproved = true;
                (app as any).quitForce = true;
                app.quit();
                return;
            }
            // 被拦下：复位 quitForce，保证下次关窗仍会弹确认
            (app as any).quitForce = false;
            (app as any).quitApproved = false;
            showQuitBlocked(taskCount).catch((e) => {
                Log.error("App.beforeQuit.showBlocked.error", e);
            });
        })
        .catch((e) => {
            quitCheckRunning = false;
            Log.error("App.beforeQuit.error", e);
            (app as any).quitApproved = true;
            (app as any).quitForce = true;
            app.quit();
        });
});

app.on("will-quit", () => {
    MAPI.destroy();
});

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
});

app.on("second-instance", () => {
    revealMainWindow().catch((e) => {
        Log.error("App.secondInstance.show.error", e);
    });
});

app.on("activate", () => {
    revealMainWindow().catch((e) => {
        Log.error("App.activate.show.error", e);
    });
});
