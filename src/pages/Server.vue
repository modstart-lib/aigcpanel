<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import ServerActionInfo from "../components/Server/ServerActionInfo.vue";
import ServerActionLog from "../components/Server/ServerActionLog.vue";
import ServerPrepareStatus from "../components/Server/ServerPrepareStatus.vue";
import ServerPrepareBatchBar from "../components/Server/ServerPrepareBatchBar.vue";
import ServerActionMore from "../components/Server/ServerActionMore.vue";
import ServerOfflineAuthTag from "../components/Server/ServerOfflineAuthTag.vue";
import ServerActionSetting from "../components/Server/ServerActionSetting.vue";
import ServerActionStartStop from "../components/Server/ServerActionStartStop.vue";
import ServerActionComfyUIView from "../components/Server/ServerActionComfyUIView.vue";
import ServerAddDialog from "../components/Server/ServerAddDialog.vue";
import ServerStartTime from "../components/Server/ServerStartTime.vue";
import ServerStatus from "../components/Server/ServerStatus.vue";
import { AppConfig } from "../config";
import { t } from "../lang";
import {
    allFunctions,
    functionToLabel,
    functionToLabels,
} from "../lib/aigcpanel";
import ModelSettingDialog from "../module/Model/ModelSettingDialog.vue";
import Router from "../router";
import { useServerStore } from "../store/modules/server";
import { EnumServerType } from "../types/Server";

import ServerRemoteAddDialog from "../components/Server/ServerRemoteAddDialog.vue";

import ListerTop from "../components/common/ListerTop.vue";
import PageHeader from "../components/PageHeader.vue";
import { testActionSet, testActionUnset } from "../utils/test";


const addDialog = ref<InstanceType<typeof ServerAddDialog> | null>(null);
const remoteAddDialog = ref<InstanceType<typeof ServerRemoteAddDialog> | null>(
    null,
);

const modelSettingDialog = ref<InstanceType<typeof ModelSettingDialog> | null>(
    null,
);
const serverStore = useServerStore();
const helpShow = ref(false);

// 直播控制台跳转过来的上下文：只能提示、不能替用户决定加载哪个模型。
// route query 是响应式的，用户从左侧导航重新进入 /server 时引导条会自然消失。
const fromLive = computed(
    () => Router.currentRoute.value.query.from === "live",
);
const liveGuideDismissed = ref(false);
watch(fromLive, (v) => {
    if (!v) {
        liveGuideDismissed.value = false;
    }
});
const liveModel = computed(() =>
    serverStore.records.find((r) => (r.functions || []).includes("live")),
);
const showLiveGuide = computed(
    () => fromLive.value && !liveGuideDismissed.value,
);
const goBackToLive = () => {
    // 不带 tab，由 Live 页的 nav memory 恢复用户离开时的二级菜单
    Router.push("/live").catch(() => {});
};

// 创作页模型下拉里点「去导入模型」跳过来的上下文。能力名与来源页都从
// query 读取，来源页显式写进 query，因此不依赖浏览器历史（刷新后仍可用）。
const fromSelector = computed(
    () => Router.currentRoute.value.query.from === "selector",
);
const selectorFunc = computed(() => {
    const func = Router.currentRoute.value.query.func;
    if (typeof func !== "string") {
        return "";
    }
    // 未知能力名不拼进文案，避免出现「为「undefined」添加模型」
    return allFunctions.some((f) => f.value === func) ? func : "";
});
const selectorFuncLabel = computed(() =>
    selectorFunc.value ? functionToLabel(selectorFunc.value) : "",
);
// 页面名（如「数字人合成」「通用ComfyUI」）比能力分类名更好认，宿主没给时退回能力名
const selectorSource = computed(() => {
    const src = Router.currentRoute.value.query.src;
    if (typeof src !== "string") {
        return "";
    }
    const clean = src.trim();
    return clean.length > 0 && clean.length <= 30 ? clean : "";
});
const selectorName = computed(
    () => selectorSource.value || selectorFuncLabel.value,
);
const selectorGuideDismissed = ref(false);
watch(fromSelector, (v) => {
    if (!v) {
        selectorGuideDismissed.value = false;
    }
});
const showSelectorGuide = computed(
    () => fromSelector.value && !selectorGuideDismissed.value,
);
const selectorModel = computed(() => {
    if (!selectorFunc.value) {
        return null;
    }
    return (
        serverStore.records.find(
            (r) =>
                (r.functions || []).includes(selectorFunc.value) &&
                serverStore.serverAvailability(r).available,
        ) || null
    );
});
const selectorBack = computed(() => {
    const back = Router.currentRoute.value.query.back;
    if (typeof back === "string" && back.startsWith("/")) {
        return back;
    }
    return "/";
});
const selectorTitle = computed(() => {
    if (selectorModel.value) {
        return selectorName.value
            ? t("model.fromSelectorReadyTitle", { source: selectorName.value })
            : t("model.fromSelectorTitleGeneric");
    }
    return selectorName.value
        ? t("model.fromSelectorTitle", { source: selectorName.value })
        : t("model.fromSelectorTitleGeneric");
});
const selectorDesc = computed(() => {
    if (selectorModel.value) {
        return t("model.fromSelectorReady", {
            title: selectorModel.value.title,
        });
    }
    return selectorFunc.value
        ? t("model.fromSelectorDesc", { capability: selectorFuncLabel.value })
        : t("model.fromSelectorDescGeneric");
});
const goBackFromSelector = () => {
    Router.push(selectorBack.value).catch(() => {});
};
const openMarket = () => {
    window.$mapi.app.openExternal(AppConfig.marketUrl);
};

const doHelp = () => {
    window.$mapi.app.openExternal(AppConfig.helpUrl);
};

const doRefresh = async () => {
    await serverStore.refresh();
};

const typeName = (type: string) => {
    if (EnumServerType.LOCAL === type) {
        return t("model.localModel");
    } else if (EnumServerType.LOCAL_DIR === type) {
        return t("setting.localModelDir");
    } else if (EnumServerType.CLOUD === type) {
        return t("model.cloudModel");
    } else if (EnumServerType.REMOTE === type) {
        return t("model.remoteModel");
    }
};

onMounted(() => {
    testActionSet("page.ready", () => {});
    // 直播控制台跳转引导（供 UI 测试断言）
    testActionSet("Server.liveGuide", () => ({
        fromLive: fromLive.value,
        visible: showLiveGuide.value,
        hasLiveModel: !!liveModel.value,
        empty: serverStore.records.length === 0,
    }));
    testActionSet("Server.liveGuide.back", () => {
        goBackToLive();
        return { ok: true };
    });
    // 创作页模型下拉跳转引导（供 UI 测试断言）
    testActionSet("Server.selectorGuide", () => ({
        fromSelector: fromSelector.value,
        visible: showSelectorGuide.value,
        func: selectorFunc.value,
        label: selectorFuncLabel.value,
        source: selectorSource.value,
        title: selectorTitle.value,
        desc: selectorDesc.value,
        hasModel: !!selectorModel.value,
        back: selectorBack.value,
    }));
    testActionSet("Server.selectorGuide.back", () => {
        goBackFromSelector();
        return { ok: true };
    });
    testActionSet("Server.selectorGuide.market", () => {
        openMarket();
        return { ok: true };
    });
    testActionSet("Server.modelSetting.show", () => {
        modelSettingDialog.value?.show();
    });
    // 添加本地模型（目录）测试流程：show → fill(configPath) → resolve → submit
    testActionSet("Server.addLocal.show", () => {
        addDialog.value?.show();
    });
    testActionSet("Server.addLocal.fill", async (params: any) => {
        const ok = await addDialog.value?.parseLocalDir(params.configPath);
        return { ok: !!ok };
    });
    testActionSet("Server.addLocal.resolve", () => {
        addDialog.value?.resolveManual();
    });
    testActionSet("Server.addLocal.submit", async () => {
        await addDialog.value?.doSubmit();
        return { ok: true };
    });
    // 模型列表与状态查询（供测试断言）
    testActionSet("Server.list", () => {
        return serverStore.records.map((r) => ({
            key: r.key,
            name: r.name,
            title: r.title,
            version: r.version,
            type: r.type,
            status: r.status,
            configType: r.config?.type,
            localPath: r.localPath,
            // spread 为普通数组，避免响应式代理数组经 CDP 序列化后变成对象
            functions: [...(r.functions || [])],
        }));
    });
    // 测试专用：清空全部本地模型记录（供 UI 导入测试前置清理，避免版本已存在）
    testActionSet("Server.clearAllForTest", async () => {
        serverStore.records.splice(0);
        await serverStore.sync();
        await serverStore.refresh();
        return { ok: true };
    });
    // 测试专用：新建一条不与音色关联的模型记录（验证正常删除仍可用）
    testActionSet("Server.addForTest", async (params: any) => {
        const name = `test-model-${params?.suffix || Date.now()}`;
        await serverStore.add({
            key: `${name}|1.0.0`,
            name,
            title: params?.title || "测试模型",
            version: "1.0.0",
            type: EnumServerType.LOCAL_DIR,
            functions: [],
            autoStart: false,
        } as any);
        return { ok: true, key: `${name}|1.0.0` };
    });
    // 测试专用：走与界面相同的删除逻辑，返回是否删除及拦截原因
    testActionSet("Server.delete", async (params: any) => {
        const record = serverStore.records.find(
            (r) =>
                r.key === params?.key ||
                (r.name === params?.name &&
                    (!params?.version || r.version === params.version)),
        );
        if (!record) {
            return { deleted: false, error: "ModelNotFound" };
        }
        try {
            await serverStore.delete(record);
            return { deleted: true };
        } catch (e: any) {
            return {
                deleted: false,
                code: e?.code || "",
                error: String(e?.message || e),
            };
        }
    });
    // comfyui 类型模型：启动 / 停止 / 查看（供测试与外部调用）
    testActionSet("Server.comfyui.start", async (params: any) => {
        const record = serverStore.records.find(
            (r) => r.name === (params?.name || "server-ComfyUI"),
        );
        if (!record) throw new Error("comfyui server not found");
        await serverStore.start(record);
        return { ok: true };
    });
    testActionSet("Server.comfyui.stop", async (params: any) => {
        const record = serverStore.records.find(
            (r) => r.name === (params?.name || "server-ComfyUI"),
        );
        if (!record) throw new Error("comfyui server not found");
        await serverStore.stop(record);
        return { ok: true };
    });
    // 权重按需下载：暂停 / 继续（供测试与外部调用）
    const findByName = (name?: string) => {
        const record = serverStore.records.find(
            (r) => r.name === (name || "server-IndexTTS25"),
        );
        if (!record) throw new Error(`server not found: ${name}`);
        return record;
    };
    testActionSet("Server.prepare.pause", async (params: any) => {
        await serverStore.pausePrepare(findByName(params?.name));
        return { ok: true };
    });
    testActionSet("Server.prepare.resume", async (params: any) => {
        await serverStore.prepare(findByName(params?.name));
        return { ok: true };
    });
    // 权重按需下载：待下载汇总与启动确认（供测试断言）
    testActionSet("Server.prepare.pending", () => {
        const idle = serverStore.idlePrepareRecords();
        const prompt = serverStore.preparePrompt;
        return {
            count: idle.length,
            bytes: serverStore.pendingPrepareBytes(idle),
            names: idle.map((r) => r.name),
            prompt: !!prompt,
            promptCount: prompt?.count || 0,
            promptFreeBytes: prompt?.freeBytes ?? null,
        };
    });
    testActionSet("Server.prepare.confirm", async () => {
        await serverStore.confirmPreparePrompt();
        return { ok: true };
    });
    testActionSet("Server.prepare.later", async () => {
        await serverStore.dismissPreparePrompt();
        return { ok: true };
    });
    testActionSet("Server.prepare.downloadAll", async () => {
        await serverStore.startPendingPrepare();
        return { ok: true };
    });
    
});

onUnmounted(() => {
    testActionUnset([
        "page.ready",
        "Server.liveGuide",
        "Server.liveGuide.back",
        "Server.selectorGuide",
        "Server.selectorGuide.back",
        "Server.selectorGuide.market",
        "Server.modelSetting.show",
        "Server.comfyui.start",
        "Server.comfyui.stop",
        "Server.prepare.pause",
        "Server.prepare.resume",
        "Server.prepare.pending",
        "Server.prepare.confirm",
        "Server.prepare.later",
        "Server.prepare.downloadAll",
        "Server.addLocal.show",
        "Server.addLocal.fill",
        "Server.addLocal.resolve",
        "Server.addLocal.submit",
        "Server.list",
        "Server.clearAllForTest",
        "Server.addForTest",
        "Server.delete",
    ]);
    
});
</script>

<template>
    <div
        class="pb-device-container bg-white dark:bg-gray-900 min-h-full relative select-none"
    >
        <div class="page-content p-6">
            <PageHeader title="AI模型" />
            <!-- 权重按需下载：待下载汇总（数量、合计体积、磁盘剩余）与「全部下载」 -->
            <ServerPrepareBatchBar />
            <a-alert
                v-if="showLiveGuide"
                class="mb-4"
                :type="liveModel ? 'success' : 'info'"
                show-icon
            >
                <template #title>
                    {{ $t("model.fromLiveTitle") }}
                </template>
                <div class="flex flex-wrap items-center gap-2">
                    <div class="flex-grow min-w-0">
                        {{
                            liveModel
                                ? $t("model.fromLiveReady", {
                                      title: liveModel.title,
                                  })
                                : $t("model.fromLiveDesc", {
                                      capability: $t("avatar.smartLive"),
                                  })
                        }}
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <a-button type="primary" @click="addDialog?.show()">
                            <template #icon>
                                <icon-plus />
                            </template>
                            {{ $t("model.fromLiveImport") }}
                        </a-button>
                        <a-button @click="goBackToLive()">
                            {{ $t("model.fromLiveBack") }}
                        </a-button>
                        <a-tooltip :content="$t('common.close')">
                            <a-button
                                type="text"
                                :aria-label="$t('common.close')"
                                @click="liveGuideDismissed = true"
                            >
                                <template #icon>
                                    <icon-close />
                                </template>
                            </a-button>
                        </a-tooltip>
                    </div>
                </div>
            </a-alert>
            <a-alert
                v-if="showSelectorGuide"
                class="mb-4 dark:[&_.arco-alert-content]:!text-gray-300 dark:[&_.arco-alert-title]:!text-gray-100"
                :class="
                    selectorModel
                        ? 'dark:!bg-green-950/40'
                        : 'dark:!bg-blue-950/40'
                "
                :type="selectorModel ? 'success' : 'info'"
                show-icon
            >
                <template #title>
                    <div class="flex items-start gap-2">
                        <span class="min-w-0 flex-1 text-sm sm:text-base">{{
                            selectorTitle
                        }}</span>
                        <a-tooltip :content="$t('common.close')">
                            <a-button
                                type="text"
                                size="mini"
                                :aria-label="$t('common.close')"
                                class="-mt-1 flex-shrink-0"
                                @click="selectorGuideDismissed = true"
                            >
                                <template #icon>
                                    <icon-close />
                                </template>
                            </a-button>
                        </a-tooltip>
                    </div>
                </template>
                <div class="flex flex-wrap items-center gap-2">
                    <div class="flex-grow min-w-0">
                        {{ selectorDesc }}
                    </div>
                    <div
                        class="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center"
                    >
                        <a-button
                            :type="selectorModel ? 'secondary' : 'primary'"
                            class="w-full sm:w-auto"
                            @click="addDialog?.show()"
                        >
                            <template #icon>
                                <icon-plus />
                            </template>
                            {{ $t("model.fromSelectorImport") }}
                        </a-button>
                        <a-button
                            :type="selectorModel ? 'primary' : 'outline'"
                            class="w-full sm:w-auto"
                            @click="goBackFromSelector()"
                        >
                            {{ $t("model.fromSelectorBack") }}
                        </a-button>
                        <a-button
                            type="text"
                            class="col-span-2 w-full justify-start sm:col-span-1 sm:w-auto"
                            @click="openMarket()"
                        >
                            <template #icon>
                                <icon-cloud />
                            </template>
                            {{ $t("model.fromSelectorMarket") }}
                        </a-button>
                    </div>
                </div>
            </a-alert>
            <ListerTop
                :total="serverStore.records.length"
                :hint="showSelectorGuide ? $t('model.listAllModelsHint') : ''"
                @refresh="doRefresh"
            >
                <template #actions>
                    <a-button
                        v-if="serverStore.records.length > 0"
                        @click="addDialog?.show()"
                    >
                        <template #icon>
                            <icon-plus />
                        </template>
                        {{ $t("model.addLocal") }}
                    </a-button>
                    
                    <a-dropdown trigger="click">
                        <a-button>
                            <template #icon>
                                <icon-apps />
                            </template>
                            {{ $t("model.otherModel") }}
                        </a-button>
                        <template #content>
                            <a-doption @click="remoteAddDialog?.show()">
                                <template #icon>
                                    <icon-cloud />
                                </template>
                                {{ $t("model.remoteModel") }}
                            </a-doption>
                            
                        </template>
                    </a-dropdown>
                    <a-button @click="modelSettingDialog?.show()">
                        <template #icon>
                            <icon-command />
                        </template>
                        {{ $t("setting.llm") }}
                    </a-button>
                </template>
            </ListerTop>
            <div>
                <div v-if="!serverStore.records.length" class="py-20">
                    <div class="text-center">
                        <img
                            class="h-32 m-auto opacity-50"
                            src="./../assets/image/server-empty.svg"
                        />
                    </div>
                    <div class="mt-5 text-center text-gray-400">
                        <div>
                            {{
                                fromLive
                                    ? $t("model.fromLiveEmptyTitle")
                                    : $t("empty.noModelAdd")
                            }}
                        </div>
                    </div>
                    <div class="mt-5 text-center">
                        <a-button class="ml-1" @click="addDialog?.show()">
                            <template #icon>
                                <icon-plus />
                            </template>
                            {{ $t("model.addLocal") }}
                        </a-button>
                        <a-dropdown trigger="click">
                            <a-button class="ml-1">
                                <template #icon>
                                    <icon-apps />
                                </template>
                                {{ $t("model.otherModel") }}
                            </a-button>
                            <template #content>
                                <a-doption @click="remoteAddDialog?.show()">
                                    {{ $t("model.remoteModel") }}
                                </a-doption>
                                
                            </template>
                        </a-dropdown>
                        <a-button class="mx-1" @click="helpShow = true">
                            <template #icon>
                                <icon-book class="mr-1" />
                            </template>
                            {{ $t("help.howToAddModel") }}
                        </a-button>
                    </div>
                    <div v-if="helpShow" class="pt-5 text-center">
                        <div
                            class="inline-block bg-gray-100 dark:bg-white/5 text-left rounded-lg p-6 leading-8"
                        >
                            <div>
                                ①
                                <a
                                    href="javascript:;"
                                    class="text-link"
                                    @click="openMarket()"
                                >
                                    {{ $t("model.marketTip") }}
                                </a>
                            </div>
                            <div>② {{ $t("model.unzipTip") }}</div>
                            <div class="pt-3">
                                {{ $t("msg.moreContent") }}
                                <a
                                    href="javascript:;"
                                    class="text-link"
                                    @click="doHelp"
                                >
                                    <icon-book />
                                    {{ $t("common.onlineDocs") }}
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
                <div v-else class="flex flex-wrap -mx-2">
                    <div
                        v-for="record in serverStore.records"
                        :key="record.key"
                        class="w-full lg:w-1/2 2xl:w-1/3 p-2 mb-1"
                    >
                        <div class="surface-card p-4">
                            <div class="flex items-center">
                                <div class="flex-grow">
                                    <div class="inline-block mr-4">
                                        <a-tooltip
                                            :content="
                                                typeName(record.type as string)
                                            "
                                            mini
                                        >
                                            <div class="inline-block">
                                                <icon-cloud
                                                    v-if="
                                                        record.type ===
                                                        EnumServerType.REMOTE
                                                    "
                                                    class="text-lg"
                                                ></icon-cloud>
                                                <icon-apps
                                                    v-else-if="
                                                        record.config?.type ===
                                                        'comfyui'
                                                    "
                                                    class="text-lg text-blue-600"
                                                ></icon-apps>
                                                <i-mdi-folder-outline v-else />
                                            </div>
                                        </a-tooltip>
                                    </div>
                                    <div class="inline-block mr-4">
                                        {{ record.title }}
                                        <div
                                            v-if="
                                                record.type !==
                                                EnumServerType.CLOUD
                                            "
                                            class="inline-block rounded-3xl bg-gray-100 dark:bg-white/5 px-3"
                                        >
                                            v{{ record.version }}
                                        </div>
                                        <ServerOfflineAuthTag
                                            :record="record"
                                        />
                                    </div>
                                </div>
                                <div class="flex items-center gap-1">
                                    <a-tooltip
                                        v-if="
                                            record.config?.mode?.type ===
                                            'watch'
                                        "
                                        :content="$t('model.accelerationOn')"
                                    >
                                        <icon-thunderbolt />
                                    </a-tooltip>
                                    <ServerStatus
                                        :status="record.status"
                                        :auto-start="record.autoStart!"
                                        :runtime="record.runtime"
                                    />
                                </div>
                            </div>
                            <div class="h-12 pt-4">
                                <div
                                    class="text-gray-400 text-sm overflow-hidden whitespace-nowrap text-ellipsis"
                                >
                                    <a-tag
                                        v-for="label in functionToLabels(
                                            record.functions,
                                        )"
                                        :key="label"
                                        class="mr-1 rounded-lg"
                                    >
                                        {{ label }}
                                    </a-tag>
                                </div>
                            </div>
                            <div class="pt-4 flex items-center">
                                <div
                                    class="flex-grow flex items-center min-w-0"
                                >
                                    <!-- 普通模型：启动/停止按钮保持原位置（最左） -->
                                    <ServerActionStartStop
                                        v-if="
                                            !record.config?.prepare &&
                                            !record.autoStart &&
                                            (record.type ===
                                                EnumServerType.LOCAL_DIR ||
                                                record.config?.type ===
                                                    'comfyui')
                                        "
                                        :record="record"
                                    />
                                    <ServerActionComfyUIView :record="record" />
                                    <ServerActionLog :record="record" />
                                    <ServerActionInfo :record="record" />
                                    <!-- 权重按需下载：状态描述在左，下载/暂停/重试按钮紧随其右 -->
                                    <ServerPrepareStatus :record="record" />
                                    <ServerActionStartStop
                                        v-if="
                                            !!record.config?.prepare &&
                                            record.runtime?.prepareReady ===
                                                false
                                        "
                                        :record="record"
                                    />
                                    <ServerActionSetting
                                        v-if="
                                            record.settings &&
                                            Object.keys(record.settings)
                                                .length > 0
                                        "
                                        :record="record"
                                    />
                                </div>
                                <div class="flex items-center">
                                    <ServerStartTime :record="record" />
                                    <ServerActionMore
                                        :record="record"
                                        @update="doRefresh"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    <ServerAddDialog ref="addDialog" @update="doRefresh" />
    <ServerRemoteAddDialog ref="remoteAddDialog" @update="doRefresh" />
    
    <ModelSettingDialog ref="modelSettingDialog" />
    
</template>

<style scoped></style>
