<script setup lang="ts">
import { computed } from "vue";
import { t } from "../../lang";

interface Props {
    status: string | undefined;
    statusMsg: string | undefined;
}

const props = defineProps<Props>();

// Soft badge: tinted background + semantic text + solid dot.
// The former solid pill put white text on light semantic colors (≈2.6:1).
const statusColor = computed(() => {
    const colorMap = {
        queue: "bg-gray-100 text-gray-500 dark:bg-gray-500/15 dark:text-gray-400",
        wait: "bg-gray-100 text-gray-500 dark:bg-gray-500/15 dark:text-gray-400",
        running:
            "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
        success:
            "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-400",
        fail: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400",
        // 历史数据里出现过 status='error'，按失败处理，避免显示成灰色 Unknown
        error: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400",
        pause: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400",
    };
    return colorMap[props.status as string] || colorMap.wait;
});

const dotColor = computed(() => {
    const colorMap = {
        queue: "bg-gray-400",
        wait: "bg-gray-400",
        running: "bg-amber-500",
        success: "bg-green-500",
        fail: "bg-red-500",
        error: "bg-red-500",
        pause: "bg-blue-500",
    };
    return colorMap[props.status as string] || colorMap.wait;
});

const statusText = computed(() => {
    const textMap = {
        queue: t("status.queuing"),
        wait: t("status.waiting"),
        running: t("status.running"),
        success: t("common.success"),
        fail: t("common.failed"),
        error: t("common.failed"),
        pause: t("common.pause"),
    };
    return textMap[props.status as string] || "Unknown";
});

// Failures used to be hidden behind a tooltip on the status pill, so users only
// saw "failed" without the reason (e.g. the source video was moved away).
const statusMsgColor = computed(() => {
    if (props.status === "fail" || props.status === "error") {
        return "text-red-500";
    }
    if (props.status === "pause") {
        return "text-blue-500";
    }
    return "text-gray-500";
});
</script>

<template>
    <div class="inline-flex items-center gap-2 min-w-0">
        <a-tooltip
            v-if="!!statusMsg && statusMsg.length < 20"
            :content="statusMsg"
            position="left"
            mini
        >
            <div class="text-xs truncate max-w-[12rem]" :class="statusMsgColor">
                {{ statusMsg }}
            </div>
        </a-tooltip>
        <a-popover v-else-if="!!statusMsg" position="left">
            <div
                class="text-xs truncate max-w-[12rem] cursor-pointer"
                :class="statusMsgColor"
            >
                {{ statusMsg }}
            </div>
            <template #content>
                <div class="w-96 max-h-60 overflow-auto -m-3 p-3">
                    <pre class="text-xs whitespace-pre-wrap break-all">{{
                        statusMsg
                    }}</pre>
                </div>
            </template>
        </a-popover>
        <div
            class="px-2 h-5 rounded-full text-xs inline-flex items-center flex-shrink-0 whitespace-nowrap"
            :class="statusColor"
        >
            <div
                class="w-1.5 h-1.5 rounded-full mr-1.5"
                :class="dotColor"
            ></div>
            {{ statusText }}
        </div>
    </div>
</template>
