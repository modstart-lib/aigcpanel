<script setup lang="ts">
import { ref } from "vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import { TimeUtil } from "../../../lib/util";
import VideoEditorTimeRangeListSelectorDialog, {
    VideoEditorTimeRangeRecord,
} from "../../../module/VideoEditor/VideoEditorTimeRangeListSelectorDialog.vue";
import { TaskRecord, TaskService } from "../../../service/TaskService";
import { useTaskStore } from "../../../store/modules/task";
import VideoInfo from "../../common/VideoInfo.vue";
import {
    VideoSpeedPartJobResultType,
    VideoSpeedPartModelConfigType,
} from "../type";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const taskStore = useTaskStore();
const props = defineProps<{
    record: TaskRecord<
        VideoSpeedPartModelConfigType,
        VideoSpeedPartJobResultType
    >;
    dialog: boolean;
    onRefresh: () => void;
}>();

const videoEditorTimeRangeListSelectorDialog = ref<InstanceType<
    typeof VideoEditorTimeRangeListSelectorDialog
> | null>(null);

const onSave = async (times: VideoEditorTimeRangeRecord[]) => {
    console.log("onSave", JSON.stringify(times, null, 2));
    await TaskService.update(props.record.id!, {
        statusMsg: "",
        jobResult: {
            step: "Render",
            Config: {
                times,
            },
        } as Partial<VideoSpeedPartJobResultType>,
    });
    await taskStore.dispatch("VideoSpeedPart", props.record.id + "");
    props.onRefresh();
};
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("common.parseVideo") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="flex flex-wrap gap-1">
                    <VideoInfo :data="record.jobResult?.Prepare" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.speedMark") }}</template>
            <TaskJobResultStepView :record="record" step="Config">
                <div
                    class="mb-1"
                    v-if="record.jobResult?.Config?.times?.length"
                >
                    <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                        <div
                            v-for="(time, index) in record.jobResult?.Config
                                ?.times"
                            :key="index"
                            class="mb-1 flex last:mb-0"
                        >
                            <div class="w-48 font-mono text-xs">
                                {{ TimeUtil.msToTime(time.startMs) }} -
                                {{ TimeUtil.msToTime(time.endMs) }}
                            </div>
                        </div>
                    </div>
                </div>
                <template #successPending>
                    <div class="mb-1">
                        <a-button
                            type="primary"
                            @click="
                                videoEditorTimeRangeListSelectorDialog?.show(
                                    record.modelConfig?.video!,
                                    record.jobResult?.Config?.times || [],
                                )
                            "
                        >
                            <template #icon>
                                <icon-check-circle />
                            </template>
                            {{ $t("common.setSpeedTimeRange") }}
                        </a-button>
                    </div>
                </template>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.videoSynthesis") }}</template>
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
    <VideoEditorTimeRangeListSelectorDialog
        ref="videoEditorTimeRangeListSelectorDialog"
        :save-title="$t('common.saveAndContinue')"
        @save="onSave"
    />
</template>
