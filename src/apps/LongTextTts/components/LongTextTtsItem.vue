<script setup lang="ts">
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TextTruncateView from "../../../components/TextTruncateView.vue";
import AudioPlayer from "../../../components/common/AudioPlayer.vue";
import AudioPlayerButton from "../../../components/common/AudioPlayerButton.vue";
import ItemsLimitedView from "../../../components/common/ItemsLimitedView.vue";
import TaskJobResultStepView from "../../../components/common/TaskJobResultStepView.vue";
import { TaskRecord } from "../../../service/TaskService";
import SoundGenerateFormViewBody from "../../../pages/Studio/Sound/components/SoundGenerateFormViewBody.vue";
import { LongTextTtsJobResultType, LongTextTtsModelConfigType } from "../type";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<LongTextTtsModelConfigType, LongTextTtsJobResultType>;
    dialog: boolean;
    onRefresh: () => void;
}>();
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("app.splitText") }}</template>
            <TaskJobResultStepView :record="record" step="SplitText">
                <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                    <TextTruncateView :text="record.modelConfig.text" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.audioSynthesis") }}</template>
            <TaskJobResultStepView :record="record" step="SoundGenerate">
                <template #successRunning>
                    <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                        <ItemsLimitedView
                            toggle-biz="LongTextTts"
                            :toggle-id="record.id!"
                            :records="
                                record.jobResult?.SoundGenerate?.records || []
                            "
                        >
                            <template #default="{ item }">
                                <div class="flex items-start mb-1">
                                    <div class="w-6 flex-shrink-0">
                                        <AudioPlayerButton
                                            v-if="item.audio"
                                            :source="item.audio"
                                        />
                                        <icon-info-circle
                                            v-else
                                            class="text-gray-400 text-xs"
                                        />
                                    </div>
                                    <div class="text-xs">
                                        {{ item.text }}
                                    </div>
                                </div>
                            </template>
                        </ItemsLimitedView>
                    </div>
                </template>
            </TaskJobResultStepView>
            <div class="mt-1 flex gap-1 flex-wrap">
                <SoundGenerateFormViewBody
                    :data="record.modelConfig?.soundGenerate!"
                />
            </div>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("app.mergeAudio") }}</template>
            <TaskJobResultStepView :record="record" step="Combine">
                <div>
                    <AudioPlayer :url="record.result?.url" />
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
