<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { t } from "../lang";
import Router from "../router";
import { GeneralApps, SoundApps, ToolApps } from "../apps/all";
import VideoGenFlow from "./Studio/OneClick/VideoGenFlow/VideoGenFlow.vue";
import Batch from "./Studio/Avatar/Batch.vue";
import SoundGenerate from "./Studio/Sound/SoundGenerate.vue";
import VideoGen from "./Studio/Avatar/VideoGen.vue";
import VideoTemplate from "./Studio/Avatar/Avatar.vue";
import Voice from "./Studio/Sound/Voice.vue";
import { testActionSet, testActionUnset } from "../utils/test";
import VoiceIcon from "~icons/mdi/microphone";
import SoundIcon from "~icons/mdi/waveform";
import AvatarIcon from "~icons/mdi/account-box";
import VideoGenIcon from "~icons/mdi/video-account";
import FlowIcon from "~icons/mdi/auto-fix";
import BatchIcon from "~icons/mdi/view-grid-plus";

type StudioApp = {
    name: string;
    titleKey?: string;
    title?: string;
    icon: any;
    color?: string;
    component: any;
};

/**
 * Studio (创作) sidebar groups. Tools that generate new media live here;
 * processing tools stay in /tool. Keeping one data source means adding a
 * menu item never requires another hand-written block in this file.
 */
const groups = computed<{ title: string; apps: StudioApp[] }[]>(() => [
    {
        title: t("voice.voice"),
        apps: [
            {
                name: "voice",
                titleKey: "soundVoice.title",
                icon: VoiceIcon,
                color: "#6366f1",
                component: Voice,
            },
            {
                name: "soundGenerate",
                titleKey: "voice.synthesis",
                icon: SoundIcon,
                color: "#6366f1",
                component: SoundGenerate,
            },
            ...(SoundApps as any),
        ],
    },
    {
        title: t("avatar.digitalHuman"),
        apps: [
            {
                name: "videoTemplate",
                titleKey: "avatar.avatar",
                icon: AvatarIcon,
                color: "#3b82f6",
                component: VideoTemplate,
            },
            {
                name: "videoGen",
                titleKey: "avatar.synthesis",
                icon: VideoGenIcon,
                color: "#3b82f6",
                component: VideoGen,
            },
            {
                name: "VideoGenFlow",
                titleKey: "avatar.oneClickSynthesis",
                icon: FlowIcon,
                color: "#f59e0b",
                component: VideoGenFlow,
            },
            {
                name: "batch",
                titleKey: "batch.title",
                icon: BatchIcon,
                color: "#0d9488",
                component: Batch,
            },
        ],
    },
    {
        title: t("tool.imageGeneration"),
        apps: ToolApps as any,
    },
    {
        title: t("general.model.group"),
        apps: GeneralApps as any,
    },
]);

const allApps = computed(() => groups.value.flatMap((g) => g.apps));

const tab = ref("");
const DEFAULT_TAB = "soundGenerate";

const syncTab = () => {
    const next = (Router.currentRoute.value.query.tab as string) || DEFAULT_TAB;
    tab.value = allApps.value.some((a) => a.name === next) ? next : DEFAULT_TAB;
};

const selectTab = (next: string) => {
    if (!allApps.value.some((a) => a.name === next)) {
        return;
    }
    tab.value = next;
    if (Router.currentRoute.value.query.tab === next) {
        return;
    }
    Router.push({ path: "/video", query: { tab: next } }).catch(() => {});
};

const dynamicComponent = computed(() => {
    return allApps.value.find((a) => a.name === tab.value)?.component || null;
});

onMounted(() => {
    syncTab();
    testActionSet("page.ready", () => {});
    testActionSet("page.tab", () => tab.value);
});

onUnmounted(() => {
    testActionUnset(["page.ready", "page.tab"]);
});

watch(() => Router.currentRoute.value.query.tab, syncTab);
</script>

<template>
    <div
        class="pb-device-container bg-white dark:bg-gray-900 h-full relative select-none flex"
    >
        <div
            class="w-52 flex-shrink-0 border-r border-solid border-gray-100 dark:border-gray-700 overflow-x-hidden overflow-y-auto"
        >
            <template v-for="group in groups" :key="group.title">
                <div class="px-4 pt-4 pb-1 text-xs text-gray-400">
                    {{ group.title }}
                </div>
                <div class="px-3">
                    <div
                        v-for="app in group.apps"
                        :key="app.name"
                        class="px-2 py-1.5 rounded-lg mb-1 cursor-pointer"
                        :class="
                            tab === app.name
                                ? 'menu-item-active'
                                : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                        "
                        @click="selectTab(app.name)"
                    >
                        <div class="text-base truncate flex items-center">
                            <component
                                :is="app.icon"
                                class="w-5 h-5 mr-1 flex-shrink-0"
                                :style="app.color ? { color: app.color } : {}"
                            />
                            {{ app.titleKey ? t(app.titleKey) : app.title }}
                        </div>
                    </div>
                </div>
            </template>
        </div>
        <div class="flex-grow h-full overflow-y-auto">
            <component :is="dynamicComponent" />
        </div>
    </div>
</template>
