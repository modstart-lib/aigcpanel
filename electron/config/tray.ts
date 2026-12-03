import { app, Menu, Tray } from "electron";
import { AppConfig } from "../../src/config";
import { isWin } from "../lib/env";
import { Log } from "../mapi/log";
import { trayPath } from "./icon";
import { t } from "./lang";

let tray = null;

/**
 * Show the main window, recreating it when the user has closed it. Provided by
 * the main process because only it owns the window lifecycle.
 */
let showMainWindow: (() => void | Promise<void>) | null = null;

const showApp = () => {
    if (!showMainWindow) {
        return;
    }
    Promise.resolve(showMainWindow()).catch((e) => {
        Log.error("Tray.showMainWindow.error", e);
    });
};

const quitApp = () => {
    // @ts-ignore
    app.quitForce = true;
    app.quit();
};

const ready = (handler: () => void | Promise<void>) => {
    showMainWindow = handler;
    tray = new Tray(trayPath);

    tray.setToolTip(AppConfig.title);

    if (isWin) {
        tray.on("click", () => {
            showApp();
        });
    }

    const contextMenu = Menu.buildFromTemplate([
        {
            label: t("tray.showMain"),
            click: () => {
                showApp();
            },
        },
        {
            label: t("tray.restart"),
            click: () => {
                app.relaunch();
                quitApp();
            },
        },
        {
            label: t("menu.quit"),
            click: () => {
                quitApp();
            },
        },
    ]);

    tray.setContextMenu(contextMenu);
};

export const ConfigTray = {
    ready,
};
