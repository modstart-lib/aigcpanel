<script setup lang="ts">
import { onBeforeUnmount, onMounted, onUnmounted, ref } from "vue";
import DataConfigDialogButton from "../components/common/DataConfigDialogButton.vue";
import PageHeader from "../components/PageHeader.vue";
import SettingAbout from "../components/Setting/SettingAbout.vue";
import SettingBasic from "../components/Setting/SettingBasic.vue";
import SettingCli from "../components/Setting/SettingCli.vue";
import SettingApi from "../components/Setting/SettingApi.vue";
import SettingEnv from "../components/Setting/SettingEnv.vue";
import { t } from "../lang";
import { TabContentScroller } from "../lib/ui";
import ModelPromptDataConfigButton from "../module/Model/ModelPromptDataConfigButton.vue";

import {
    SoundAsrResultOptimizedPrompt,
    SoundGenerateTextFormItems,
    SoundGenerateTextPrompt,
} from "./Studio/Sound/components/config/prompt";
import { SoundGenerateReplaceContent } from "./Studio/Sound/components/config/replaceContent";
import { testActionSet, testActionUnset, testRegistry } from "../utils/test";

let tabContentScroller: TabContentScroller | null = null;
const contentContainer = ref<HTMLElement | null>(null);
const tabContainer = ref<HTMLElement | null>(null);
onMounted(() => {
    tabContentScroller = new TabContentScroller(
        tabContainer.value as HTMLElement,
        contentContainer.value as HTMLElement,
        {
            activeClass: "menu-item-active",
        },
    );
    testActionSet("page.ready", () => {});
    // 截图钩子：对本地路径等隐私信息脱敏（截图脚本按截图名 setting.prepare 调用）
    testActionSet("setting.prepare", async () => {
        const demoHome = "/Users/demo";
        const actions = [
            "Setting.setHubRootDemo",
            "Setting.setCliPathDemo",
            "Setting.setDataRootDemo",
        ];
        for (const action of actions) {
            try {
                await testRegistry.callAction(action, { home: demoHome });
            } catch {
                // 子组件未挂载时忽略
            }
        }
    });
});
onBeforeUnmount(() => {
    tabContentScroller?.destroy();
});
onUnmounted(() => {
    testActionUnset(["page.ready", "setting.prepare"]);
});
</script>

<template>
    <div class="flex select-none bg-white dark:bg-gray-900">
        <div
            ref="tabContainer"
            class="py-2 w-52 flex-shrink-0 border-r border-solid border-gray-100 dark:border-gray-600"
        >
            <div
                data-section="basic"
                class="mx-3 px-2 py-1.5 rounded-lg mb-1 cursor-pointer menu-item-active"
            >
                <div class="text-base truncate">
                    <icon-settings />
                    {{ t("setting.basic") }}
                </div>
            </div>
            <div
                data-section="data"
                class="mx-3 px-2 py-1.5 rounded-lg mb-1 cursor-pointer"
            >
                <div class="text-base truncate">
                    <icon-tool />
                    {{ t("setting.dataConfig") }}
                </div>
            </div>
            <div
                data-section="env"
                class="mx-3 px-2 py-1.5 rounded-lg mb-1 cursor-pointer"
            >
                <div class="text-base truncate">
                    <icon-code />
                    {{ t("setting.env") }}
                </div>
            </div>
            <div
                data-section="cli"
                class="mx-3 px-2 py-1.5 rounded-lg mb-1 cursor-pointer"
            >
                <div class="text-base truncate">
                    <icon-computer />
                    {{ t("setting.cli") }}
                </div>
            </div>
            <div
                data-section="api"
                class="mx-3 px-2 py-1.5 rounded-lg mb-1 cursor-pointer"
            >
                <div class="text-base truncate">
                    <icon-cloud />
                    {{ t("setting.api") }}
                </div>
            </div>

            <div
                data-section="about"
                class="mx-3 px-2 py-1.5 rounded-lg mb-1 cursor-pointer"
            >
                <div class="text-base truncate">
                    <icon-user />
                    {{ t("about.software") }}
                </div>
            </div>
        </div>
        <div class="flex-grow">
            <div
                ref="contentContainer"
                class="overflow-y-auto"
                style="height: calc(100vh - var(--window-header-height))"
            >
                <div class="page-content p-5 leading-6">
                    <PageHeader :title="t('common.setting')" />
                    <div
                        data-section="basic"
                        class="scroll-mt-4 setting-section"
                    >
                        <div class="text-base font-bold mb-4">
                            {{ t("setting.basic") }}
                        </div>
                        <div>
                            <SettingBasic />
                        </div>
                    </div>
                    <div
                        class="border-b border-solid border-gray-200 my-6"
                    ></div>
                    <div
                        data-section="data"
                        class="scroll-mt-4 setting-section"
                    >
                        <div class="text-base font-bold mb-4">
                            {{ t("setting.dataConfig") }}
                        </div>
                        <div>
                            <div class="flex flex-wrap gap-1">
                                
                                <ModelPromptDataConfigButton
                                    :title="t('sound.asrOptimizePrompt')"
                                    name="SoundReplaceAsrResultOptimizedPrompt"
                                    :prompt-placeholder="
                                        t('hint.supportVariableContent')
                                    "
                                    :default-prompt="
                                        SoundAsrResultOptimizedPrompt
                                    "
                                    :param="{
                                        content: t(
                                            'sound.recognitionResultContent',
                                        ),
                                    }"
                                />
                                <DataConfigDialogButton
                                    :title="t('sound.synthesisOptimization')"
                                    name="SoundGenerateReplaceContent"
                                    :help="t('sound.synthesisReplaceDesc')"
                                    :default-value="SoundGenerateReplaceContent"
                                />
                                <ModelPromptDataConfigButton
                                    :title="t('sound.contentGeneration')"
                                    name="SoundGenerateTextPrompt"
                                    :param="
                                        SoundGenerateTextFormItems.map((i) => ({
                                            name: i.name,
                                            label: i.label,
                                        }))
                                    "
                                    :default-prompt="SoundGenerateTextPrompt"
                                />
                            </div>
                        </div>
                    </div>
                    <div
                        class="border-b border-solid border-gray-200 my-6"
                    ></div>
                    <div data-section="env" class="scroll-mt-4 setting-section">
                        <div class="text-base font-bold mb-4">
                            {{ t("setting.env") }}
                        </div>
                        <div>
                            <SettingEnv />
                        </div>
                    </div>
                    <div
                        class="border-b border-solid border-gray-200 my-6 dark:border-gray-700"
                    ></div>
                    <div data-section="cli" class="scroll-mt-4 setting-section">
                        <div class="text-base font-bold mb-4">
                            {{ t("setting.cli") }}
                        </div>
                        <div>
                            <SettingCli />
                        </div>
                    </div>
                    <div
                        class="border-b border-solid border-gray-200 my-6 dark:border-gray-700"
                    ></div>
                    <div data-section="api" class="scroll-mt-4 setting-section">
                        <div class="text-base font-bold mb-4">
                            {{ t("setting.api") }}
                        </div>
                        <div>
                            <SettingApi />
                        </div>
                    </div>
                    <div
                        class="border-b border-solid border-gray-200 my-6 dark:border-gray-700"
                    ></div>
                    <div
                        data-section="about"
                        class="scroll-mt-4 setting-section"
                    >
                        <div class="text-base font-bold mb-4">
                            {{ t("about.software") }}
                        </div>
                        <div class="">
                            <SettingAbout />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>
