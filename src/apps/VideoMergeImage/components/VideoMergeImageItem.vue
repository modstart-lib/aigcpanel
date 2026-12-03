<script setup lang="ts">
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import { TaskRecord } from "../../../service/TaskService";
import VideoInfo from "../../common/VideoInfo.vue";
import {
    VideoMergeImageJobResultType,
    VideoMergeImageModelConfigType,
} from "../type";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<
        VideoMergeImageModelConfigType,
        VideoMergeImageJobResultType
    >;
    dialog: boolean;
    onRefresh: () => void;
}>();
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("common.parseVideo") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="flex flex-wrap gap-1">
                    <VideoInfo :data="record.jobResult?.Prepare!" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.mergeConfig") }}</template>
            <TaskJobResultStepView :record="record" step="Config">
                <div class="flex items-center gap-1 mb-2">
                    <a-tag
                        v-if="record.modelConfig?.position === 'start'"
                        class="rounded-lg"
                    >
                        {{ $t("common.positionStart") }}:
                        {{ record.modelConfig?.duration }}s
                    </a-tag>
                    <a-tag
                        v-else-if="record.modelConfig?.position === 'end'"
                        class="rounded-lg"
                    >
                        {{ $t("common.positionEnd") }}:
                        {{ record.modelConfig?.duration }}s
                    </a-tag>
                    <a-tag
                        v-if="record.modelConfig?.animation === 'zoom'"
                        class="rounded-lg"
                    >
                        {{ $t("common.zoomIn2") }}:
                        {{ record.modelConfig?.zoomPercent }}%
                    </a-tag>
                    <a-tag
                        v-else-if="record.modelConfig?.animation === 'none'"
                        class="rounded-lg"
                    >
                        {{ $t("common.noAnimation") }}
                    </a-tag>
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.videoRender") }}</template>
            <TaskJobResultStepView :record="record" step="Render">
                <div>
                    <VideoPreviewBox :url="record.jobResult?.Render.file!" />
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
