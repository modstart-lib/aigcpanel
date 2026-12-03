<script setup lang="ts">
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import AudioPlayer from "../../../components/common/AudioPlayer.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import VideoPlayer from "../../../components/common/VideoPlayer.vue";
import { TaskRecord } from "../../../service/TaskService";
import { FfmpegJobResultType, FfmpegModelConfigType } from "../type";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<FfmpegModelConfigType, FfmpegJobResultType>;
    dialog: boolean;
    onRefresh: () => void;
}>();
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("app.prepareFiles") }}</template>
            <TaskJobResultStepView :record="record" step="Prepare">
                <div class="flex items-center gap-1 flex-wrap">
                    <a-tag
                        v-for="(v, k) in record.jobResult?.Prepare.inputsMap"
                        :key="k"
                        class="rounded-lg"
                    >
                        {{
                            $t("app.inputFileLabel", {
                                i: k.replace(/[{}(input)]/g, ""),
                            })
                        }}
                        {{ v }}
                    </a-tag>
                    <a-tag
                        v-for="(v, k) in record.jobResult?.Prepare.outputsMap"
                        :key="k"
                        class="rounded-lg"
                    >
                        {{
                            $t("app.outputFileLabel", {
                                i: k.replace(/[{}(output)]/g, ""),
                            })
                        }}
                        {{ v }}
                    </a-tag>
                </div>
                <div class="mb-2">
                    <pre
                        class="rounded-lg text-xs bg-gray-100 dark:bg-white/5 p-1 break-all whitespace-break-spaces leading-5"
                        >{{ $t("app.commandPrefix") }} {{
                            record.jobResult?.Prepare.commands.join(" ")
                        }}</pre>
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.stepExecute") }}</template>
            <TaskJobResultStepView :record="record" step="Execute">
                <div>
                    <div
                        v-for="(v, k) in record.jobResult?.Prepare.outputsMap"
                        class="mb-2"
                    >
                        <div v-if="v.match(/\.(mp3|wav)$/)">
                            <AudioPlayer :url="v" />
                        </div>
                        <div v-else-if="v.match(/\.(mp4)$/)">
                            <VideoPlayer :url="v" />
                        </div>
                    </div>
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <template #actions>
            <TaskDownloadAction :record="record" name="output1" />
            <TaskDownloadAction :record="record" name="output2" />
            <TaskDownloadAction :record="record" name="output3" />
            <TaskDownloadAction :record="record" name="output4" />
            <TaskDownloadAction :record="record" name="output5" />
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
