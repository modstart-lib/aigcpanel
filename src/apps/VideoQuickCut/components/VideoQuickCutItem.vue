<script setup lang="ts">
import { ref } from "vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import { TaskRecord, TaskService } from "../../../service/TaskService";
import { useTaskStore } from "../../../store/modules/task";
import VideoInfo from "../../common/VideoInfo.vue";
import {
    VideoQuickCutJobResultType,
    VideoQuickCutModelConfigType,
} from "../type";
import VideoQuickCutConfirmDialog from "./VideoQuickCutConfirmDialog.vue";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<
        VideoQuickCutModelConfigType,
        VideoQuickCutJobResultType
    >;
    dialog: boolean;
    onRefresh: () => void;
}>();
const taskStore = useTaskStore();

const videoQuickCutConfirmDialog = ref<InstanceType<
    typeof VideoQuickCutConfirmDialog
> | null>(null);

const onConfirm = async (taskId: number, records: any[]) => {
    await TaskService.update(taskId, {
        statusMsg: "",
        jobResult: {
            step: "Merge",
            Confirm: { records },
        },
    });
    await taskStore.dispatch("VideoQuickCut", taskId + "");
    props.onRefresh();
};
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("common.convertAudio") }}</template>
            <TaskJobResultStepView :record="record" step="ToAudio">
                <div class="flex gap-1 flex-wrap">
                    <VideoInfo :data="record.jobResult?.ToAudio! as any" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.speechRecognition") }}</template>
            <TaskJobResultStepView :record="record" step="Asr">
                <div>
                    <a-tag class="rounded-lg">
                        {{
                            $t("common.recognizedSegments", {
                                count: (record.jobResult?.Asr.records || [])
                                    .length,
                            })
                        }}
                    </a-tag>
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.confirmEdit") }}</template>
            <TaskJobResultStepView :record="record" step="Confirm">
                <template #successPending>
                    <div class="mb-1">
                        <a-button
                            type="primary"
                            @click="
                                videoQuickCutConfirmDialog?.edit(
                                    record.id!,
                                    record.modelConfig!.video!,
                                    Math.floor(
                                        record.jobResult?.ToAudio!.duration! *
                                            1000,
                                    ),
                                    record.jobResult?.Confirm!.records!,
                                )
                            "
                        >
                            <template #icon>
                                <icon-pen />
                            </template>
                            {{ $t("common.manualEditSegment") }}
                        </a-button>
                    </div>
                </template>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.videoMerge") }}</template>
            <TaskJobResultStepView :record="record" step="Merge">
                <div>
                    <VideoPreviewBox :url="record.jobResult?.Merge.file!" />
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
    <VideoQuickCutConfirmDialog
        ref="videoQuickCutConfirmDialog"
        :save-title="$t('common.saveModify')"
        @save="onConfirm"
    />
</template>
