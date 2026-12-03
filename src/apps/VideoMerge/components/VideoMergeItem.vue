<script setup lang="ts">
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import { TaskRecord } from "../../../service/TaskService";
import VideoInfo from "../../common/VideoInfo.vue";
import { VideoMergeJobResultType, VideoMergeModelConfigType } from "../type";
import VideoMergeParamView from "./VideoMergeParamView.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<VideoMergeModelConfigType, VideoMergeJobResultType>;
    dialog: boolean;
    onRefresh: () => void;
}>();
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("app.parseFile") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div
                    v-for="(video, index) in record.jobResult?.Prepare?.videos"
                    :key="index"
                    class="flex flex-wrap gap-2 mb-2"
                >
                    <VideoInfo :data="video" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.mergeConfig") }}</template>
            <TaskJobResultStepView :record="record" step="Config">
                <div class="flex items-center gap-1 mb-2">
                    <a-tag class="rounded-lg"
                        >{{ $t("app.videoCount") }}
                        {{ record.modelConfig?.videos?.length || 0 }}</a-tag
                    >
                </div>
                <VideoMergeParamView :data="record.modelConfig!" />
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.videoRender") }}</template>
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
