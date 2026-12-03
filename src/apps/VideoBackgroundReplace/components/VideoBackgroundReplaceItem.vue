<script setup lang="ts">
import { computed } from "vue";
import { t } from "../../../lang";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskPercent from "../../../components/Server/TaskPercent.vue";
import { TaskRecord } from "../../../service/TaskService";
import VideoInfo from "../../common/VideoInfo.vue";
import {
    VideoBackgroundReplaceJobResultType,
    VideoBackgroundReplaceModelConfigType,
} from "../type";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<
        VideoBackgroundReplaceModelConfigType,
        VideoBackgroundReplaceJobResultType
    >;
    dialog: boolean;
    onRefresh: () => void;
}>();

const outputSizeText = computed(() => {
    const width = props.record.modelConfig?.outputWidth;
    const height = props.record.modelConfig?.outputHeight;
    if (width && height) {
        return `${width}x${height}`;
    }
    const prepared = props.record.jobResult?.Prepare;
    if (prepared?.width && prepared?.height) {
        return `${prepared.width}x${prepared.height}`;
    }
    return t("app.vbrOutputSizeAuto");
});
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <template #status-extra>
            <TaskPercent
                v-if="record.status === 'running'"
                :percent="record.result?.percent!"
            />
        </template>
        <TaskCardRow>
            <template #label>{{ $t("app.vbrParseVideo") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div
                    v-if="record.jobResult?.Prepare"
                    class="flex flex-wrap gap-1"
                >
                    <VideoInfo :data="record.jobResult.Prepare" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.vbrKeyConfig") }}</template>
            <div class="flex items-center gap-1 mb-2 flex-wrap">
                <a-tag class="rounded-lg">
                    <span
                        class="inline-block w-3 h-3 rounded-sm mr-1 align-middle border border-gray-300"
                        :style="{
                            background:
                                record.modelConfig?.keyColor || '#00FF00',
                        }"
                    />
                    {{ record.modelConfig?.keyColor || "#00FF00" }}
                </a-tag>
                <a-tag class="rounded-lg"
                    >{{ t("app.vbrSimilarity") }}
                    {{ record.modelConfig?.similarity ?? 0.3 }}</a-tag
                >
                <a-tag class="rounded-lg"
                    >{{ t("app.vbrBlend") }}
                    {{ record.modelConfig?.blend ?? 0.1 }}</a-tag
                >
                <a-tag class="rounded-lg">{{ outputSizeText }}</a-tag>
            </div>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.vbrVideoRender") }}</template>
            <TaskJobResultStepView :record="record" step="Render">
                <div v-if="record.jobResult?.Render">
                    <VideoPreviewBox :url="record.jobResult.Render.file!" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <template #actions>
            <TaskDownloadAction :record="record" />
            <TaskDeleteAction
                v-if="!dialog"
                :record="record"
                @update="onRefresh"
            />
            <TaskContinueAction :record="record" @update="onRefresh" />
            <TaskRetryAction :record="record" @update="onRefresh" />
            <TaskCancelAction :record="record" />
        </template>
    </TaskCard>
</template>
