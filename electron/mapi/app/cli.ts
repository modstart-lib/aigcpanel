import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { app } from "electron";
import {
    cliLocation,
    copyExecutable,
    createOrReplaceLink,
    devCliBinaryName,
    filesEqual,
    isDirInPath,
    isManagedCliDirTarget,
    isManagedCliTarget,
    pathHintLine,
    removeDirIfEmpty,
    removeManagedLink,
    shouldUseStableCopy,
    stableCopyDir,
    type CliInstallKind,
    type CliLocation,
    type CliPlatform,
} from "../../lib/cliInstall";
import { isPackaged } from "../../lib/env";
import { AppEnv } from "../env";
import { Log } from "../log";

export type CliStatusInfo = {
    platform: "win" | "osx" | "linux";
    /** CLI binary shipped with the app (or dist-cli in development). */
    binPath: string;
    binExists: boolean;
    installed: boolean;
    /** The link/copy points at the current binary. */
    targetMatches: boolean;
    /** Current link target or copied executable. */
    target: string;
    kind: CliInstallKind;
    location: CliLocation;
    inPath: boolean;
    /** Ready-to-paste line when the install directory is not on PATH. */
    pathHint: string;
};

export type CliActionResult = {
    ok: boolean;
    code?: string;
    message?: string;
    status?: CliStatusInfo;
};

const currentPlatform = (): CliPlatform => process.platform as CliPlatform;

const uiPlatform = (): "win" | "osx" | "linux" => {
    if (process.platform === "win32") return "win";
    if (process.platform === "darwin") return "osx";
    return "linux";
};

function run(
    command: string,
    args: string[],
    options: Record<string, any> = {},
): Promise<{ stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
        execFile(
            command,
            args,
            {
                timeout: 10_000,
                encoding: "utf8",
                windowsHide: true,
                ...options,
            },
            (error, stdout, stderr) => {
                if (error) {
                    (error as any).stderr = stderr;
                    reject(error);
                    return;
                }
                resolve({
                    stdout: String(stdout || ""),
                    stderr: String(stderr || ""),
                });
            },
        );
    });
}

function homeDir(): string {
    try {
        return app.getPath("home");
    } catch {
        return os.homedir();
    }
}

function userDataDir(): string {
    try {
        return app.getPath("userData");
    } catch {
        return (
            process.env.APPDATA || path.join(homeDir(), ".config", "aigcpanel")
        );
    }
}

function localAppDataDir(): string {
    return process.env.LOCALAPPDATA || path.join(homeDir(), "AppData", "Local");
}

function resolveSourceBin(): string {
    if (isPackaged) {
        return path.join(
            process.resourcesPath,
            "bin",
            process.platform === "win32" ? "aigcpanel.exe" : "aigcpanel",
        );
    }
    return path.join(
        AppEnv.appRoot || process.cwd(),
        "dist-cli",
        devCliBinaryName(process.platform, process.arch),
    );
}

function needsStableCopy(): boolean {
    if (
        shouldUseStableCopy({
            platform: process.platform,
            isPackaged,
            resourcesPath: process.resourcesPath,
            env: process.env as Record<string, string | undefined>,
        })
    ) {
        return true;
    }
    // Development Windows builds ship `aigcpanel-win-x64.exe`; a junction
    // cannot expose it as `aigcpanel.exe`, so copy it instead.
    return !isPackaged && process.platform === "win32";
}

function plan() {
    const platform = currentPlatform();
    const home = homeDir();
    const location = cliLocation(platform, home, localAppDataDir());
    const source = resolveSourceBin();
    const sourceDir = path.dirname(source);
    const stable = needsStableCopy();
    let target = source;
    let kind: CliInstallKind = platform === "win32" ? "junction" : "symlink";
    if (platform === "win32") {
        if (stable) {
            target = location.path;
            kind = "copy";
        }
    } else if (stable) {
        target = path.join(stableCopyDir(userDataDir()), "aigcpanel");
        kind = "symlink";
    }
    return {
        platform,
        home,
        location,
        source,
        sourceDir,
        stable,
        target,
        kind,
    };
}

async function fileExists(file: string): Promise<boolean> {
    try {
        await fs.promises.access(file, fs.constants.F_OK);
        return true;
    } catch {
        return false;
    }
}

function isPermissionError(error: any): boolean {
    return ["EACCES", "EPERM", "EROFS"].includes(error?.code);
}

function isAdminCanceled(error: any): boolean {
    const text = `${error?.stderr || ""} ${error?.message || ""}`;
    return /user canceled|cancelled by user|\(-128\)/i.test(text);
}

function shellQuote(value: string): string {
    return `'${value.replace(/'/g, `'\\''`)}'`;
}

function appleScriptString(value: string): string {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

async function runMacAdmin(command: string): Promise<void> {
    const scriptPath = path.join(
        os.tmpdir(),
        `aigcpanel-cli-${process.pid}-${Date.now()}.sh`,
    );
    await fs.promises.writeFile(scriptPath, `#!/bin/sh\nset -e\n${command}\n`, {
        mode: 0o700,
    });
    try {
        const appleScript = `do shell script ${appleScriptString(
            `/bin/sh ${scriptPath}`,
        )} with administrator privileges`;
        await run("/usr/bin/osascript", ["-e", appleScript], {
            timeout: 120_000,
        });
    } finally {
        await fs.promises.rm(scriptPath, { force: true }).catch(() => {});
    }
}

async function assertLinkReplaceable(
    linkPath: string,
    isManagedTarget: (target: string) => boolean,
): Promise<void> {
    let stat: fs.Stats;
    try {
        stat = await fs.promises.lstat(linkPath);
    } catch {
        return;
    }
    if (!stat.isSymbolicLink()) {
        throw new Error("LINK_CONFLICT");
    }
    const raw = await fs.promises.readlink(linkPath);
    const resolved = path.resolve(path.dirname(linkPath), raw);
    if (!isManagedTarget(resolved)) {
        throw new Error("LINK_FOREIGN");
    }
}

async function realpathOrSelf(file: string): Promise<string> {
    try {
        return await fs.promises.realpath(file);
    } catch {
        return path.resolve(file);
    }
}

function sameDir(a: string, b: string): boolean {
    const norm = (value: string) => {
        let out = path
            .resolve(value.replace(/^\\\\\?\\/, ""))
            .replace(/[\\/]+$/, "");
        return process.platform === "win32" ? out.toLowerCase() : out;
    };
    return norm(a) === norm(b);
}

async function readLinkSafe(linkPath: string): Promise<string | null> {
    try {
        return await fs.promises.readlink(linkPath);
    } catch {
        return null;
    }
}

async function windowsUserPath(): Promise<string> {
    try {
        const { stdout } = await run(
            "powershell.exe",
            [
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetEnvironmentVariable('Path','User')",
            ],
            { timeout: 5_000, maxBuffer: 1024 * 1024 },
        );
        return stdout.trim();
    } catch {
        return process.env.PATH || "";
    }
}

async function unixLoginPath(): Promise<string> {
    const current = process.env.PATH || "";
    const shell =
        process.env.SHELL ||
        (process.platform === "darwin" ? "/bin/zsh" : "/bin/bash");
    try {
        const fish = path.basename(shell).toLowerCase().includes("fish");
        const { stdout } = await run(
            shell,
            ["-ic", fish ? "string join : $PATH" : 'printf "%s" "$PATH"'],
            { timeout: 2_500, maxBuffer: 1024 * 1024 },
        );
        return [current, stdout.trim()]
            .filter(Boolean)
            .join(process.platform === "win32" ? ";" : ":");
    } catch {
        return current;
    }
}

async function detectInPath(dir: string): Promise<boolean> {
    if (process.platform === "win32") {
        const userPath = await windowsUserPath();
        return (
            isDirInPath(userPath, dir, "win32") ||
            isDirInPath(process.env.PATH || "", dir, "win32")
        );
    }
    const loginPath = await unixLoginPath();
    return isDirInPath(loginPath, dir, process.platform);
}

async function windowsState(
    location: CliLocation,
    source: string,
): Promise<{ installed: boolean; target: string; targetMatches: boolean }> {
    let stat: fs.Stats | null = null;
    try {
        stat = await fs.promises.lstat(location.dir);
    } catch {
        stat = null;
    }
    const raw = stat ? await readLinkSafe(location.dir) : null;
    if (raw !== null) {
        const resolved = path.resolve(path.dirname(location.dir), raw);
        const installed = fs.existsSync(path.join(resolved, "aigcpanel.exe"));
        return {
            installed,
            target: resolved,
            targetMatches: installed && sameDir(resolved, path.dirname(source)),
        };
    }
    if (stat?.isDirectory()) {
        const installed = fs.existsSync(location.path);
        return {
            installed,
            target: location.path,
            targetMatches:
                installed && (await filesEqual(source, location.path)),
        };
    }
    return { installed: false, target: "", targetMatches: false };
}

export async function cliStatus(): Promise<CliStatusInfo> {
    const { home, location, source, target, kind } = plan();
    const binExists = await fileExists(source);
    let installed = false;
    let targetMatches = false;
    let actualTarget = "";

    if (process.platform === "win32") {
        const state = await windowsState(location, source);
        installed = state.installed;
        targetMatches = state.targetMatches;
        actualTarget = state.target;
    } else {
        try {
            const stat = await fs.promises.lstat(location.path);
            if (stat.isSymbolicLink()) {
                installed = true;
                const raw = await fs.promises.readlink(location.path);
                const resolved = path.resolve(path.dirname(location.path), raw);
                actualTarget = resolved;
                targetMatches =
                    (await realpathOrSelf(resolved)) ===
                    (await realpathOrSelf(target));
            }
        } catch {
            installed = false;
        }
    }

    const inPath = await detectInPath(location.dir);
    return {
        platform: uiPlatform(),
        binPath: source,
        binExists,
        installed,
        targetMatches,
        target: actualTarget,
        kind,
        location,
        inPath,
        pathHint: inPath
            ? ""
            : pathHintLine(process.platform, location.dir, home),
    };
}

async function failure(
    code: string,
    message?: string,
): Promise<CliActionResult> {
    return {
        ok: false,
        code,
        message,
        status: await cliStatus().catch(() => undefined),
    };
}

async function installUnixLink(
    platform: CliPlatform,
    linkPath: string,
    target: string,
): Promise<void> {
    const managed = (value: string) =>
        isManagedCliTarget(value, [stableCopyDir(userDataDir())]);
    try {
        await createOrReplaceLink({
            target,
            linkPath,
            type: "file",
            isManagedTarget: managed,
        });
    } catch (error: any) {
        if (
            platform !== "darwin" ||
            !isPermissionError(error) ||
            ["LINK_CONFLICT", "LINK_FOREIGN"].includes(error?.message)
        ) {
            throw error;
        }
        await assertLinkReplaceable(linkPath, managed);
        try {
            await runMacAdmin(
                [
                    "mkdir -p /usr/local/bin",
                    `ln -sfn ${shellQuote(target)} ${shellQuote(linkPath)}`,
                    `chmod +x ${shellQuote(target)}`,
                ].join("\n"),
            );
        } catch (adminError: any) {
            if (isAdminCanceled(adminError)) {
                throw new Error("ADMIN_CANCELED");
            }
            throw adminError;
        }
    }
}

async function copyOrJunctionWindows(
    source: string,
    location: CliLocation,
    stable: boolean,
): Promise<void> {
    if (stable) {
        await copyExecutable(source, location.path);
        return;
    }
    let stat: fs.Stats | null = null;
    try {
        stat = await fs.promises.lstat(location.dir);
    } catch {
        stat = null;
    }
    // A previous install may have fallen back to a real directory copy.
    const current = stat ? await readLinkSafe(location.dir) : null;
    if (stat && current === null) {
        await copyExecutable(source, location.path);
        return;
    }
    try {
        await createOrReplaceLink({
            target: path.dirname(source),
            linkPath: location.dir,
            type: "junction",
            isManagedTarget: (value) => isManagedCliDirTarget(value),
        });
    } catch (error: any) {
        if (["LINK_CONFLICT", "LINK_FOREIGN"].includes(error?.message)) {
            throw error;
        }
        // Junction needs a same-volume directory; fall back to a copy.
        await copyExecutable(source, location.path);
    }
}

async function removeStableCopy(): Promise<void> {
    if (process.platform === "win32") {
        return;
    }
    const dir = stableCopyDir(userDataDir());
    const file = path.join(dir, "aigcpanel");
    try {
        await fs.promises.rm(file, { force: true });
    } catch {}
    await removeDirIfEmpty(dir);
}

export async function cliInstall(): Promise<CliActionResult> {
    try {
        const { platform, location, source, stable, target } = plan();
        if (!(await fileExists(source))) {
            return await failure("CLI_NOT_FOUND");
        }
        if (platform !== "win32") {
            await fs.promises.chmod(source, 0o755).catch(() => {});
        }

        if (platform !== "win32" && stable) {
            await copyExecutable(source, target);
        }

        if (platform === "darwin") {
            await installUnixLink(platform, location.path, target);
        } else if (platform === "linux") {
            await createOrReplaceLink({
                target,
                linkPath: location.path,
                type: "file",
                isManagedTarget: (value) =>
                    isManagedCliTarget(value, [stableCopyDir(userDataDir())]),
            });
        } else {
            await copyOrJunctionWindows(source, location, stable);
        }

        return { ok: true, status: await cliStatus() };
    } catch (error: any) {
        Log.error("Cli.install.error", error);
        const message = String(error?.message || error);
        const code =
            message === "ADMIN_CANCELED"
                ? "ADMIN_CANCELED"
                : ["LINK_CONFLICT", "LINK_FOREIGN"].includes(message)
                  ? message
                  : isPermissionError(error)
                    ? "PERMISSION_DENIED"
                    : "INSTALL_FAILED";
        return await failure(code, message);
    }
}

export async function cliUninstall(): Promise<CliActionResult> {
    try {
        const { platform, location } = plan();
        let removed = false;

        if (platform === "win32") {
            let stat: fs.Stats | null = null;
            try {
                stat = await fs.promises.lstat(location.dir);
            } catch {
                stat = null;
            }
            const raw = stat ? await readLinkSafe(location.dir) : null;
            if (raw !== null) {
                removed = await removeManagedLink({
                    linkPath: location.dir,
                    isManagedTarget: (value) => isManagedCliDirTarget(value),
                });
                if (!removed) {
                    return await failure("LINK_FOREIGN");
                }
            } else {
                try {
                    await fs.promises.rm(location.path, { force: true });
                    removed = true;
                } catch {}
                await removeDirIfEmpty(location.dir);
            }
        } else {
            removed = await removeManagedLink({
                linkPath: location.path,
                isManagedTarget: (value) =>
                    isManagedCliTarget(value, [stableCopyDir(userDataDir())]),
            });
            if (!removed && platform !== "darwin") {
                const raw = await readLinkSafe(location.path);
                if (raw !== null) {
                    return await failure("LINK_FOREIGN");
                }
            }
            if (!removed && platform === "darwin") {
                // Permission denied: try the admin path once.
                const raw = await readLinkSafe(location.path);
                if (raw !== null) {
                    const resolved = path.resolve(
                        path.dirname(location.path),
                        raw,
                    );
                    if (
                        !isManagedCliTarget(resolved, [
                            stableCopyDir(userDataDir()),
                        ])
                    ) {
                        return await failure("LINK_FOREIGN");
                    }
                    try {
                        await runMacAdmin(`rm -f ${shellQuote(location.path)}`);
                        removed = true;
                    } catch (error: any) {
                        if (isAdminCanceled(error)) {
                            return await failure("ADMIN_CANCELED");
                        }
                        throw error;
                    }
                }
            }
            await removeStableCopy();
        }

        return { ok: true, status: await cliStatus() };
    } catch (error: any) {
        Log.error("Cli.uninstall.error", error);
        const message = String(error?.message || error);
        return await failure(
            ["LINK_CONFLICT", "LINK_FOREIGN"].includes(message)
                ? message
                : "UNINSTALL_FAILED",
            message,
        );
    }
}

export const CliMain = {
    status: cliStatus,
    install: cliInstall,
    uninstall: cliUninstall,
};

export default CliMain;
