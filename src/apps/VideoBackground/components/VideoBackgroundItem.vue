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
    VideoBackgroundJobResultType,
    VideoBackgroundModelConfigType,
} from "../type";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<
        VideoBackgroundModelConfigType,
        VideoBackgroundJobResultType
    >;
    dialog: boolean;
    onRefresh: () => void;
}>();

const imageModeMap = {
    cover: "app.modeCover",
    contain: "app.modeContainItem",
};

const imageModeText = computed(() => {
    const mode = props.record.modelConfig?.imageMode;
    return t(imageModeMap[mode as keyof typeof imageModeMap] || mode || "");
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
            <template #label>{{ $t("app.parseVideo") }}</template>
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
            <template #label>{{ $t("app.backgroundConfig") }}</template>
            <div>
                <div class="flex-grow">
                    <div class="flex items-center gap-1 mb-2 flex-wrap">
                        <a-tag class="rounded-lg">{{ imageModeText }}</a-tag>
                        <a-tag class="rounded-lg"
                            >{{ record.modelConfig?.outputWidth }}x{{
                                record.modelConfig?.outputHeight
                            }}
                        </a-tag>
                    </div>
                </div>
            </div>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.videoRender") }}</template>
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
