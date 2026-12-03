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
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";
import {
    VideoCompressJobResultType,
    VideoCompressModelConfigType,
} from "../type";

const props = defineProps<{
    record: TaskRecord<
        VideoCompressModelConfigType,
        VideoCompressJobResultType
    >;
    dialog: boolean;
    onRefresh: () => void;
}>();
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("app.parseFile") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="flex flex-wrap gap-2 mb-2">
                    <VideoInfo :data="record.jobResult?.Prepare!" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.compressConfig") }}</template>
            <TaskJobResultStepView :record="record" step="Compress">
                <div class="flex items-center gap-1 mb-2">
                    <a-tag class="rounded-lg">{{
                        $t("app.codecValue", {
                            value: record.modelConfig?.codec,
                        })
                    }}</a-tag>
                    <a-tag class="rounded-lg">{{
                        $t("app.resolutionValue", {
                            value: record.modelConfig?.resolution,
                        })
                    }}</a-tag>
                    <a-tag class="rounded-lg">{{
                        $t("app.compressionLevelValue", {
                            value: record.modelConfig?.compressionLevel,
                        })
                    }}</a-tag>
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.compressDone") }}</template>
            <TaskJobResultStepView :record="record" step="Compress">
                <div>
                    <VideoPreviewBox :url="record.jobResult?.Compress.file!" />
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
