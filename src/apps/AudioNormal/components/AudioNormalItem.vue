<script setup lang="ts">
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import AudioPlayer from "../../../components/common/AudioPlayer.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import { TaskRecord } from "../../../service/TaskService";
import AudioInfo from "../../common/AudioInfo.vue";
import VideoInfo from "../../common/VideoInfo.vue";
import { AudioNormalJobResultType, AudioNormalModelConfigType } from "../type";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<AudioNormalModelConfigType, AudioNormalJobResultType>;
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
                    class="flex flex-wrap gap-2 mb-2"
                    v-if="record.jobResult?.Prepare.isVideo"
                >
                    <VideoInfo :data="record.jobResult?.Prepare!" />
                </div>
                <div class="flex flex-wrap gap-2">
                    <AudioInfo :data="record.jobResult?.Prepare!" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.normalizationConfig") }}</template>
            <TaskJobResultStepView :record="record" step="Config">
                <div class="flex items-center gap-1 mb-2">
                    <a-tag class="rounded-lg"
                        >{{ $t("app.normalizationLevel") }}:
                        {{
                            record.modelConfig?.normalizationPercentage
                        }}%</a-tag
                    >
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.fileRender") }}</template>
            <TaskJobResultStepView :record="record" step="Render">
                <div v-if="record.jobResult?.Prepare.isVideo">
                    <VideoPreviewBox :url="record.jobResult?.Render.file!" />
                </div>
                <div v-else>
                    <AudioPlayer :url="record.jobResult?.Render.file" />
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
