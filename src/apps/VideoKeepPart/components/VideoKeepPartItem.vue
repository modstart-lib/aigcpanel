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
    VideoKeepPartJobResultType,
    VideoKeepPartModelConfigType,
} from "../type";
import VideoKeepPartParamView from "./VideoKeepPartParamView.vue";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const taskStore = useTaskStore();
const props = defineProps<{
    record: TaskRecord<
        VideoKeepPartModelConfigType,
        VideoKeepPartJobResultType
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
        jobResult: {
            step: "Render",
            Config: {
                times,
            },
        },
    });
    await taskStore.dispatch("VideoKeepPart", props.record.id! + "");
    props.onRefresh();
};

const doTimeSelectorShow = () => {
    videoEditorTimeRangeListSelectorDialog.value?.show(
        props.record.modelConfig?.video || "",
        props.record.jobResult?.Config?.times || [],
    );
};
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("app.analyzeVideo") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="flex flex-wrap gap-1">
                    <VideoInfo :data="record.jobResult?.Prepare" />
                </div>
                <div class="mt-2">
                    <VideoKeepPartParamView :data="record.modelConfig" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.configSegments") }}</template>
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
                        <a-button type="primary" @click="doTimeSelectorShow">
                            <template #icon>
                                <icon-pen />
                            </template>
                            {{ $t("app.manualSelectSegments") }}
                        </a-button>
                    </div>
                </template>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.renderVideo") }}</template>
            <TaskJobResultStepView :record="record" step="Render">
                <div>
                    <VideoPreviewBox :url="record.jobResult?.Render.file!" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <template #actions>
            <a-button
                v-if="record.jobResult?.step === 'Config'"
                size="small"
                type="primary"
                @click="doTimeSelectorShow"
            >
                <template #icon>
                    <icon-edit />
                </template>
                {{ $t("app.selectSegments") }}
            </a-button>
            <TaskContinueAction
                v-if="record.status === 'pause'"
                :record="record"
                @update="onRefresh"
            />
            <TaskRetryAction :record="record" @update="onRefresh" />
            <TaskCancelAction :record="record" />
            <TaskDownloadAction :record="record" size="small" />
            <TaskDeleteAction
                :record="record"
                size="small"
                @deleted="onRefresh"
            />
        </template>
    </TaskCard>
    <VideoEditorTimeRangeListSelectorDialog
        ref="videoEditorTimeRangeListSelectorDialog"
        @save="onSave"
    />
</template>
