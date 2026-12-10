import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Platform-independent helpers for installing the AIGCPanel CLI into PATH.
 *
 * Everything here is intentionally free of Electron imports so it can be
 * exercised by `make test-unit cliInstall` with a temporary HOME.
 */

export type CliPlatform = "darwin" | "linux" | "win32";

export type CliInstallKind = "symlink" | "junction" | "copy";

export type CliLocation = {
    kind: CliInstallKind;
    /** Command path shown to the user (link or executable). */
    path: string;
    /** Directory that must be on PATH for the command to resolve. */
    dir: string;
};

export const CLI_BIN_NAME = "aigcpanel";

/**
 * Name of the CLI binary shipped by `make build-cli`.
 *
 * Keep this independent from `platformName()` / `platformArch()`: those return
 * `osx` / `x86`, while dist-cli uses `darwin` / `x64`.
 */
export function devCliBinaryName(platform: string, arch: string): string {
    const p =
        platform === "win32"
            ? "win"
            : platform === "darwin"
              ? "darwin"
              : "linux";
    const a = arch === "arm64" ? "arm64" : "x64";
    return p === "win" ? `aigcpanel-${p}-${a}.exe` : `aigcpanel-${p}-${a}`;
}

/** Where the command lives and which directory has to be on PATH. */
export function cliLocation(
    platform: CliPlatform,
    home: string,
    localAppData: string,
): CliLocation {
    if (platform === "darwin") {
        return {
            kind: "symlink",
            path: "/usr/local/bin/aigcpanel",
            dir: "/usr/local/bin",
        };
    }
    if (platform === "win32") {
        const dir = path.win32.join(localAppData, "AIGCPanel", "bin");
        return {
            kind: "junction",
            path: path.win32.join(dir, "aigcpanel.exe"),
            dir,
        };
    }
    const dir = path.join(home, ".local", "bin");
    return {
        kind: "symlink",
        path: path.join(dir, "aigcpanel"),
        dir,
    };
}

/** Stable directory used when the app runs from a transient mount. */
export function stableCopyDir(userData: string): string {
    return path.join(userData, "cli");
}

/**
 * AppImage / Snap / Windows portable / macOS AppTranslocation resources live
 * in a temporary directory that disappears when the app exits. A symlink to
 * them would break, so the CLI has to be copied to a stable location first.
 */
export function shouldUseStableCopy(options: {
    platform: string;
    isPackaged: boolean;
    resourcesPath: string;
    env: Record<string, string | undefined>;
}): boolean {
    if (!options.isPackaged) {
        return false;
    }
    const resources = options.resourcesPath.replace(/\\/g, "/");
    if (options.platform === "win32") {
        return Boolean(
            options.env.PORTABLE_EXECUTABLE_FILE ||
            options.env.PORTABLE_EXECUTABLE_DIR,
        );
    }
    if (options.platform === "darwin") {
        return resources.includes("/AppTranslocation/");
    }
    if (options.platform === "linux") {
        return (
            Boolean(options.env.APPIMAGE || options.env.SNAP) ||
            resources.includes("/.mount_")
        );
    }
    return false;
}

function pathImpl(platform: string) {
    return platform === "win32" ? path.win32 : path.posix;
}

function normalizeDir(value: string, platform: string): string {
    const impl = pathImpl(platform);
    let out = impl.normalize(value.trim());
    if (out.length > 1) {
        out = out.replace(/[\\/]+$/, "");
    }
    return platform === "win32" ? out.toLowerCase() : out;
}

/** Split a PATH value; empty entries are ignored. */
export function splitPathList(value: string, platform: string): string[] {
    if (!value) {
        return [];
    }
    return value
        .split(platform === "win32" ? ";" : ":")
        .map((item) => item.trim().replace(/^"(.*)"$/, "$1"))
        .filter((item) => item.length > 0);
}

/** True when `dir` is listed in a PATH-like string. */
export function isDirInPath(
    value: string,
    dir: string,
    platform: string,
): boolean {
    const wanted = normalizeDir(dir, platform);
    return splitPathList(value, platform).some(
        (item) => normalizeDir(item, platform) === wanted,
    );
}

/**
 * Human-readable line for the UI when the install directory is not on PATH.
 * On Windows the directory itself is enough; on Unix a ready-to-paste export.
 */
export function pathHintLine(
    platform: string,
    dir: string,
    home: string,
): string {
    if (platform === "win32") {
        return dir;
    }
    let displayDir = dir;
    const normalizedHome = path.posix.resolve(home);
    if (path.posix.resolve(dir).startsWith(normalizedHome + "/")) {
        displayDir =
            "$HOME" + path.posix.resolve(dir).slice(normalizedHome.length);
    }
    return `export PATH="${displayDir}:$PATH"`;
}

function stripWindowsPrefix(value: string): string {
    return value.replace(/^\\\\\?\\/, "");
}

async function readLinkSafe(linkPath: string): Promise<string | null> {
    try {
        return await fs.promises.readlink(linkPath);
    } catch {
        return null;
    }
}

async function unlinkLink(linkPath: string): Promise<void> {
    try {
        await fs.promises.unlink(linkPath);
    } catch (error: any) {
        // Directory junctions are sometimes reported as directories; rmdir
        // removes them without touching the target contents.
        if (
            process.platform === "win32" &&
            ["EPERM", "EISDIR"].includes(error?.code)
        ) {
            await fs.promises.rmdir(linkPath);
            return;
        }
        throw error;
    }
}

/**
 * Whether a link target belongs to AIGCPanel (so it may be replaced/removed).
 * `extraRoots` covers the stable copy directory managed by the app itself.
 */
export function isManagedCliTarget(
    target: string,
    extraRoots: string[] = [],
): boolean {
    const norm = stripWindowsPrefix(target).replace(/\\/g, "/");
    const base = norm.split("/").pop() || "";
    if (!/^aigcpanel([.-]|$)/i.test(base)) {
        return false;
    }
    const roots = extraRoots.map((root) =>
        path.resolve(root).replace(/\\/g, "/").replace(/\/+$/, ""),
    );
    if (roots.some((root) => norm.startsWith(root + "/"))) {
        return true;
    }
    const lower = norm.toLowerCase();
    return (
        lower.includes("/resources/bin/") ||
        lower.includes("/dist-cli/") ||
        lower.includes("/aigcpanel/cli/")
    );
}

/**
 * Whether a junction target directory belongs to AIGCPanel's `bin` folder.
 * Junction targets are directories (ending with `bin`), unlike file links.
 */
export function isManagedCliDirTarget(
    target: string,
    extraRoots: string[] = [],
): boolean {
    const norm = stripWindowsPrefix(target)
        .replace(/\\/g, "/")
        .replace(/\/+$/, "");
    const lower = norm.toLowerCase();
    const roots = extraRoots.map((root) =>
        path
            .resolve(root)
            .replace(/\\/g, "/")
            .replace(/\/+$/, "")
            .toLowerCase(),
    );
    if (roots.some((root) => lower === root || lower.startsWith(root + "/"))) {
        return true;
    }
    if (!lower.endsWith("/bin")) {
        return false;
    }
    return (
        lower.includes("/resources/bin") ||
        lower.includes("/aigcpanel/bin") ||
        lower.includes("/aigcpanel/cli")
    );
}

/** Create or replace a symlink/junction, refusing to touch foreign files. */
export async function createOrReplaceLink(options: {
    target: string;
    linkPath: string;
    type: "file" | "junction";
    isManagedTarget: (target: string) => boolean;
}): Promise<"created" | "replaced" | "unchanged"> {
    const { target, linkPath, type, isManagedTarget } = options;
    await fs.promises.mkdir(path.dirname(linkPath), { recursive: true });
    let stat: fs.Stats | null = null;
    try {
        stat = await fs.promises.lstat(linkPath);
    } catch {
        stat = null;
    }
    if (stat) {
        const current = await readLinkSafe(linkPath);
        if (current === null) {
            throw new Error("LINK_CONFLICT");
        }
        const resolved = path.resolve(path.dirname(linkPath), current);
        if (path.resolve(resolved) === path.resolve(target)) {
            return "unchanged";
        }
        if (!isManagedTarget(resolved)) {
            throw new Error("LINK_FOREIGN");
        }
        await unlinkLink(linkPath);
        await fs.promises.symlink(target, linkPath, type);
        return "replaced";
    }
    await fs.promises.symlink(target, linkPath, type);
    return "created";
}

/** Remove a link only when it points at an AIGCPanel target. */
export async function removeManagedLink(options: {
    linkPath: string;
    isManagedTarget: (target: string) => boolean;
}): Promise<boolean> {
    const { linkPath, isManagedTarget } = options;
    try {
        const current = await readLinkSafe(linkPath);
        if (current === null) {
            return false;
        }
        const resolved = path.resolve(path.dirname(linkPath), current);
        if (!isManagedTarget(resolved)) {
            return false;
        }
        await unlinkLink(linkPath);
        return true;
    } catch {
        return false;
    }
}

/** Copy an executable and make it runnable. */
export async function copyExecutable(
    source: string,
    dest: string,
): Promise<void> {
    await fs.promises.mkdir(path.dirname(dest), { recursive: true });
    await fs.promises.copyFile(source, dest);
    if (process.platform !== "win32") {
        await fs.promises.chmod(dest, 0o755);
    }
}

/** Byte-level comparison used to detect stale copies. */
export async function filesEqual(a: string, b: string): Promise<boolean> {
    try {
        const [statA, statB] = await Promise.all([
            fs.promises.stat(a),
            fs.promises.stat(b),
        ]);
        if (!statA.isFile() || !statB.isFile() || statA.size !== statB.size) {
            return false;
        }
        const [hashA, hashB] = await Promise.all([hashFile(a), hashFile(b)]);
        return hashA === hashB;
    } catch {
        return false;
    }
}

async function hashFile(file: string): Promise<string> {
    return await new Promise((resolve, reject) => {
        const hash = crypto.createHash("sha256");
        fs.createReadStream(file)
            .on("data", (chunk) => hash.update(chunk))
            .on("error", reject)
            .on("end", () => resolve(hash.digest("hex")));
    });
}

/** Remove a directory only when it is empty. */
export async function removeDirIfEmpty(dir: string): Promise<void> {
    try {
        const entries = await fs.promises.readdir(dir);
        if (entries.length === 0) {
            await fs.promises.rmdir(dir);
        }
    } catch {
        // ignore missing / non-empty / permission errors
    }
}
