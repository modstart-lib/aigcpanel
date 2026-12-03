<script setup lang="ts">
import { ref } from "vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskPercent from "../../../components/Server/TaskPercent.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import { TimeUtil } from "../../../lib/util";
import VideoEditorRectListSelectorDialog, {
    VideoEditorRectRecord,
} from "../../../module/VideoEditor/VideoEditorRectListSelectorDialog.vue";
import { TaskRecord, TaskService } from "../../../service/TaskService";
import { useTaskStore } from "../../../store/modules/task";
import VideoInfo from "../../common/VideoInfo.vue";
import { VideoMarkJobResultType, VideoMarkModelConfigType } from "../type";
import VideoMarkParamView from "./VideoMarkParamView.vue";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const taskStore = useTaskStore();
const props = defineProps<{
    record: TaskRecord<VideoMarkModelConfigType, VideoMarkJobResultType>;
    dialog: boolean;
    onRefresh: () => void;
}>();

const videoEditorRectListSelectorDialog = ref<InstanceType<
    typeof VideoEditorRectListSelectorDialog
> | null>(null);

const onSave = async (times: VideoEditorRectRecord[]) => {
    // console.log('onSave', JSON.stringify(times, null, 2));
    await TaskService.update(props.record.id!, {
        statusMsg: "",
        jobResult: {
            step: "Render",
            Config: {
                times,
            },
        } as Partial<VideoMarkJobResultType>,
    });
    await taskStore.dispatch("VideoMark", props.record.id + "");
    props.onRefresh();
};

const doRenderConfirm = async () => {
    await TaskService.update(props.record.id!, {
        statusMsg: "",
        jobResult: {
            step: "End",
            RenderConfirm: {
                status: "success",
            },
        },
    });
    await taskStore.dispatch("VideoMark", props.record.id + "");
    props.onRefresh();
};
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <template #status-extra>
            <TaskPercent
                v-if="record.status === 'running'"
                :percent="record.result.percent"
            />
        </template>
        <TaskCardRow>
            <template #label>{{ $t("app.parseVideo") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="flex flex-wrap gap-1">
                    <VideoInfo :data="record.jobResult?.Prepare" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.markConfig") }}</template>
            <TaskJobResultStepView :record="record" step="Config">
                <template #successPending>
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
                                <div class="text-xs text-gray-500">
                                    {{
                                        $t("app.positionInfo", {
                                            x: time.x,
                                            y: time.y,
                                            width: time.width,
                                            height: time.height,
                                        })
                                    }}
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-1 flex-wrap">
                        <VideoMarkParamView :data="record.modelConfig!" />
                    </div>
                    <div class="mb-1">
                        <a-button
                            type="primary"
                            @click="
                                videoEditorRectListSelectorDialog?.show(
                                    record.modelConfig?.video!,
                                    record.jobResult?.Config?.times || [],
                                )
                            "
                        >
                            <template #icon>
                                <icon-pen />
                            </template>
                            {{ $t("app.manualSetMark") }}
                        </a-button>
                    </div>
                </template>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.videoSynthesis") }}</template>
            <TaskJobResultStepView :record="record" step="Render">
                <div>
                    <VideoPreviewBox :url="record.jobResult?.Render.file!" />
                </div>
                <div class="mt-1 flex gap-2">
                    <a-button
                        v-if="
                            record.jobResult?.RenderConfirm?.status ===
                            'pending'
                        "
                        type="primary"
                        @click="doRenderConfirm"
                    >
                        <template #icon>
                            <icon-check />
                        </template>
                        {{ $t("app.confirmComplete") }}
                    </a-button>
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
    <VideoEditorRectListSelectorDialog
        ref="videoEditorRectListSelectorDialog"
        :save-title="$t('app.saveAndContinue')"
        :default-duration="1"
        @save="onSave"
    />
</template>
