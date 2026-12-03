<script setup lang="ts">
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskPercent from "../../../components/Server/TaskPercent.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import { TaskRecord } from "../../../service/TaskService";
import VideoInfo from "../../common/VideoInfo.vue";
import {
    VideoSizeConvertJobResultType,
    VideoSizeConvertModelConfigType,
} from "../type";
import { useI18n } from "vue-i18n";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const { t } = useI18n();

const props = defineProps<{
    record: TaskRecord<
        VideoSizeConvertModelConfigType,
        VideoSizeConvertJobResultType
    >;
    dialog: boolean;
    onRefresh: () => void;
}>();

const getFillModeText = (fillMode: string) => {
    switch (fillMode) {
        case "blur":
            return t("common.blurFill");
        case "black":
            return t("common.blackFill");
        case "crop":
            return t("common.cropFill");
        case "stretch":
            return t("common.stretchFill");
        default:
            return fillMode;
    }
};
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <template #status-extra>
            <TaskPercent
                v-if="record.status === 'running'"
                :percent="record.result?.percent"
            />
        </template>
        <TaskCardRow>
            <template #label>{{ $t("common.parseVideo") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="flex flex-wrap gap-1">
                    <VideoInfo :data="record.jobResult?.Prepare" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("common.sizeConfig") }}</template>
            <TaskJobResultStepView :record="record" step="Config">
                <div class="flex items-center gap-1 mb-2">
                    <a-tag class="rounded-lg"
                        >{{ $t("common.targetSize") }}
                        {{ record.modelConfig?.targetWidth }}x{{
                            record.modelConfig?.targetHeight
                        }}
                    </a-tag>
                    <a-tag class="rounded-lg"
                        >{{ $t("common.fillMode") }}
                        {{
                            getFillModeText(record.modelConfig?.fillMode || "")
                        }}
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
