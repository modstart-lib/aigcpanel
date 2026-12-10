<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { t } from "../../lang";
import { testActionSet, testActionUnset } from "../../utils/test";
import MarkdownDocViewer from "../common/MarkdownDocViewer.vue";
import cliDocContent from "../../docs/cli-doc.md?raw";

const platform = window.$mapi.app.platformName() as "win" | "osx" | "linux";

const status = ref<CliStatusInfo | null>(null);
const statusError = ref("");
const loadingStatus = ref(false);
const busy = ref<"" | "install" | "uninstall">("");
const actionMsg = ref("");
const actionTone = ref<"" | "success" | "error">("");
const docVisible = ref(false);
const demo = ref<{ binPath: string; location: string } | null>(null);

const displayBinPath = computed(
    () => demo.value?.binPath || status.value?.binPath || "",
);
const displayLocation = computed(
    () => demo.value?.location || status.value?.location.path || "",
);
const canInstall = computed(
    () => !!status.value?.binExists && !loadingStatus.value,
);
const installedOk = computed(
    () => !!status.value?.installed && !!status.value?.targetMatches,
);
const installedStale = computed(
    () => !!status.value?.installed && !status.value?.targetMatches,
);
const showPathHint = computed(
    () =>
        !!status.value?.installed &&
        !status.value.inPath &&
        !!status.value.pathHint,
);
const displayLocationLabel = computed(() =>
    status.value?.installed ? t("cli.installLocation") : t("cli.willInstallTo"),
);
const installLabel = computed(() => {
    if (busy.value === "install") {
        return t("cli.installing");
    }
    return status.value?.installed ? t("cli.reinstall") : t("cli.install");
});
const uninstallConfirmText = computed(() =>
    t("cli.uninstallConfirmPath", {
        path: displayLocation.value,
    }),
);

let actionTimer: ReturnType<typeof setTimeout> | null = null;

function setAction(tone: "" | "success" | "error", message: string) {
    if (actionTimer) {
        clearTimeout(actionTimer);
        actionTimer = null;
    }
    actionTone.value = tone;
    actionMsg.value = message;
    if (tone === "success" && message) {
        actionTimer = setTimeout(() => {
            actionMsg.value = "";
            actionTone.value = "";
        }, 5000);
    }
}

async function refresh() {
    loadingStatus.value = true;
    statusError.value = "";
    try {
        status.value = await window.$mapi.app.cliStatus();
    } catch (e: any) {
        statusError.value = e?.message || String(e);
    } finally {
        loadingStatus.value = false;
    }
}

function errorText(ret: CliActionResult): string {
    switch (ret.code) {
        case "CLI_NOT_FOUND":
            return t("cli.binMissing");
        case "ADMIN_CANCELED":
            return t("cli.adminCanceled");
        case "LINK_CONFLICT":
            return t("cli.linkConflict");
        case "LINK_FOREIGN":
            return t("cli.linkForeign");
        case "PERMISSION_DENIED":
            return t("cli.permissionDenied");
        default:
            return ret.message || t("cli.installFailed");
    }
}

async function doInstall() {
    busy.value = "install";
    setAction("", "");
    try {
        const ret = await window.$mapi.app.cliInstall();
        if (ret.ok) {
            if (ret.status) {
                status.value = ret.status;
            }
            setAction(
                "success",
                ret.status?.inPath
                    ? t("cli.installSuccess")
                    : t("cli.installSuccessNoPath"),
            );
        } else {
            setAction("error", errorText(ret));
        }
    } catch (e: any) {
        setAction("error", e?.message || String(e));
    } finally {
        busy.value = "";
    }
}

async function doUninstall() {
    busy.value = "uninstall";
    setAction("", "");
    try {
        const ret = await window.$mapi.app.cliUninstall();
        if (ret.ok) {
            if (ret.status) {
                status.value = ret.status;
            }
            setAction("success", t("cli.uninstallSuccess"));
        } else {
            setAction("error", errorText(ret));
        }
    } catch (e: any) {
        setAction("error", e?.message || String(e));
    } finally {
        busy.value = "";
    }
}

onMounted(async () => {
    await refresh();
    testActionSet("Setting.setCliPathDemo", (arg?: any) => {
        const home = arg?.home || "/Users/demo";
        demo.value = {
            binPath:
                platform === "win"
                    ? `C:\\demo\\aigcpanel\\resources\\bin\\aigcpanel.exe`
                    : `${home}/aigcpanel/resources/bin/aigcpanel`,
            location:
                platform === "win"
                    ? `C:\\Users\\demo\\AppData\\Local\\AIGCPanel\\bin`
                    : platform === "osx"
                      ? "/usr/local/bin/aigcpanel"
                      : `${home}/.local/bin/aigcpanel`,
        };
    });
});

onBeforeUnmount(() => {
    if (actionTimer) {
        clearTimeout(actionTimer);
    }
    testActionUnset("Setting.setCliPathDemo");
});
</script>

<template>
    <div>
        <div class="flex mb-3">
            <div class="w-24 flex-shrink-0">{{ $t("cli.toolPath") }}</div>
            <div class="flex-grow text-gray-500 break-all text-sm leading-6">
                {{ displayBinPath || $t("common.loadingDots") }}
            </div>
        </div>

        <div class="flex mb-3">
            <div class="w-24 flex-shrink-0">{{ $t("cli.installSection") }}</div>
            <div class="flex-grow">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span v-if="statusError" class="text-sm text-red-500">
                        <icon-close-circle />
                        {{ $t("cli.statusUnknown") }}
                    </span>
                    <span
                        v-else-if="installedOk"
                        class="inline-flex items-center gap-1 rounded bg-green-50 dark:bg-green-900/30 px-1.5 py-0.5 text-sm text-green-700 dark:text-green-400"
                    >
                        <icon-check-circle /> {{ $t("cli.installed") }}
                    </span>
                    <span
                        v-else-if="installedStale"
                        class="inline-flex items-center gap-1 rounded bg-orange-50 dark:bg-orange-900/30 px-1.5 py-0.5 text-sm text-orange-600 dark:text-orange-400"
                    >
                        <icon-exclamation-circle />
                        {{ $t("cli.staleInstall") }}
                    </span>
                    <span
                        v-else-if="status"
                        class="inline-flex items-center gap-1 rounded bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 text-sm text-gray-600 dark:text-gray-300"
                    >
                        <span
                            class="w-1.5 h-1.5 rounded-full bg-gray-400"
                        ></span>
                        {{ $t("cli.notInstalled") }}
                    </span>
                    <span v-else class="text-sm text-gray-500">
                        {{ $t("common.loadingDots") }}
                    </span>
                </div>
                <div v-if="status" class="mt-1.5 text-sm text-gray-500">
                    {{ displayLocationLabel }}：
                    <code
                        class="bg-gray-100 dark:bg-gray-700 px-1 rounded break-words"
                        >{{ displayLocation }}</code
                    >
                </div>
                <div
                    v-if="status?.installed"
                    class="mt-1 text-sm text-gray-500"
                >
                    {{ status.inPath ? $t("cli.inPath") : $t("cli.notInPath") }}
                </div>
                <div
                    v-if="!status?.binExists && status"
                    class="mt-2 text-sm text-orange-600"
                >
                    {{ $t("cli.binMissing") }}
                </div>
                <div v-if="showPathHint" class="mt-2">
                    <div class="text-sm text-gray-500 mb-1">
                        {{
                            platform === "win"
                                ? $t("cli.pathHintWin")
                                : $t("cli.pathHintUnix")
                        }}
                    </div>
                    <code
                        class="inline-block bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded text-xs break-all"
                        >{{ status?.pathHint }}</code
                    >
                </div>
                <div class="mt-4 flex flex-wrap items-center gap-3">
                    <a-button
                        type="primary"
                        :loading="busy === 'install'"
                        :disabled="!canInstall || busy !== ''"
                        @click="doInstall"
                    >
                        <template #icon><icon-download /></template>
                        {{ installLabel }}
                    </a-button>
                    <a-popconfirm
                        v-if="status?.installed"
                        :content="uninstallConfirmText"
                        :ok-text="$t('cli.uninstall')"
                        :cancel-text="$t('common.cancel')"
                        :ok-button-props="{ status: 'danger' }"
                        :ok-loading="busy === 'uninstall'"
                        :content-style="{ maxWidth: '360px' }"
                        position="bottom"
                        @ok="doUninstall"
                    >
                        <a-button
                            type="text"
                            status="danger"
                            :loading="busy === 'uninstall'"
                            :disabled="busy !== ''"
                        >
                            <template #icon><icon-delete /></template>
                            {{ $t("cli.uninstall") }}
                        </a-button>
                    </a-popconfirm>
                    <a-button
                        type="text"
                        class="!text-gray-500 dark:!text-gray-400"
                        :loading="loadingStatus"
                        :disabled="busy !== ''"
                        @click="refresh"
                    >
                        <template #icon><icon-refresh /></template>
                        {{ $t("cli.refresh") }}
                    </a-button>
                </div>
                <div
                    v-if="actionMsg"
                    class="mt-2 text-sm"
                    :class="
                        actionTone === 'error'
                            ? 'text-red-500'
                            : 'text-green-600 dark:text-green-400'
                    "
                >
                    <icon-check-circle v-if="actionTone === 'success'" />
                    <icon-close-circle v-else />
                    {{ actionMsg }}
                </div>
            </div>
        </div>

        <div class="flex mb-3">
            <div class="w-24 flex-shrink-0">
                {{ $t("cli.usageInstructions") }}
            </div>
            <div class="flex-grow">
                <div class="text-sm text-gray-500 mb-2">
                    {{ $t("cli.usageDesc") }}
                    <code class="bg-gray-100 dark:bg-gray-700 px-1 rounded"
                        >aigcpanel</code
                    >
                </div>
                <div
                    class="bg-gray-100 dark:bg-gray-800 rounded p-3 text-sm font-mono space-y-1 overflow-x-auto"
                >
                    <div
                        class="text-gray-500 dark:text-gray-400 whitespace-pre"
                    >
                        {{ $t("cli.commentViewVersion") }}
                    </div>
                    <div class="whitespace-pre">aigcpanel version</div>
                    <div
                        class="mt-2 text-gray-500 dark:text-gray-400 whitespace-pre"
                    >
                        {{ $t("cli.commentListModels") }}
                    </div>
                    <div class="whitespace-pre">aigcpanel serverList</div>
                    <div
                        class="mt-2 text-gray-500 dark:text-gray-400 whitespace-pre"
                    >
                        {{ $t("cli.commentCallVideoTool") }}
                    </div>
                    <div class="whitespace-pre">
                        aigcpanel tools --name VideoCompress --param
                        '{"file":"/path/to/video.mp4"}'
                    </div>
                    <div
                        class="mt-2 text-gray-500 dark:text-gray-400 whitespace-pre"
                    >
                        {{ $t("cli.commentCallFunction") }}
                    </div>
                    <div class="whitespace-pre">
                        aigcpanel tools --name SoundGenerate --param
                        '{"text":"你好"}'
                    </div>
                </div>
                <div class="mt-3">
                    <a-button @click="docVisible = true">
                        <template #icon><icon-file /></template>
                        {{ $t("cli.viewFullDoc") }}
                    </a-button>
                </div>
            </div>
        </div>

        <!-- 完整文档弹窗 -->
        <a-modal
            v-model:visible="docVisible"
            :width="'min(900px, 92vw)'"
            :footer="false"
            title-align="start"
            modal-class="modal-independent-scroll"
            :body-style="{ padding: '0', height: 'calc(100vh - 12rem)' }"
            :modal-style="{ 'max-height': 'calc(100vh - 4rem)' }"
        >
            <template #title>
                <div class="font-bold">{{ $t("cli.docTitle") }}</div>
            </template>
            <MarkdownDocViewer :content="cliDocContent" />
        </a-modal>
    </div>
</template>
