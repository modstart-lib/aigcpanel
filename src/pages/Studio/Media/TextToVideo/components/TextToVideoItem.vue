<script setup lang="ts">
import TaskCancelAction from "../../../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../../../components/Server/TaskDownloadAction.vue";
import TextTruncateView from "../../../../../components/TextTruncateView.vue";
import VideoPreviewBox from "../../../../../components/common/VideoPreviewBox.vue";
import TaskJobResultStepView from "../../../../../components/common/TaskJobResultStepView.vue";
import { TaskRecord } from "../../../../../service/TaskService";
import TextToVideoFormViewBody from "../../../../../apps/common/TextToVideoFormViewBody.vue";
import { TextToVideoJobResultType, TextToVideoModelConfigType } from "../type";
import TaskCard from "../../../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<TextToVideoModelConfigType, TextToVideoJobResultType>;
    dialog: boolean;
    onRefresh: () => void;
}>();
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("app.processImage") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                    <TextTruncateView :text="record.modelConfig?.prompt!" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.imageGeneration") }}</template>
            <TaskJobResultStepView :record="record" step="Generate">
                <div>
                    <VideoPreviewBox
                        :url="record.jobResult?.Generate?.video!"
                    />
                </div>
            </TaskJobResultStepView>
            <div class="mt-1 flex gap-1 flex-wrap">
                <TextToVideoFormViewBody
                    :data="record.modelConfig?.textToVideo"
                />
            </div>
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
