<script setup lang="ts">
import { computed } from "vue";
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
import { SubtitleTtsJobResultType, SubtitleTtsModelConfigType } from "../type";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";

const props = defineProps<{
    record: TaskRecord<SubtitleTtsModelConfigType, SubtitleTtsJobResultType>;
    dialog: boolean;
    onRefresh: () => void;
}>();

const subtitleText = computed(() => {
    if (
        props.record.jobResult?.ParseSrt &&
        props.record.jobResult?.ParseSrt.records
    ) {
        return props.record.jobResult?.ParseSrt.records
            .map((item) => item.text)
            .join(" ");
    }
    return "";
});
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("subtitleTts.parseSubtitle") }}</template>
            <TaskJobResultStepView :record="record" step="ParseSrt">
                <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                    <TextTruncateView :max-length="40" :text="subtitleText" />
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("subtitleTts.audioSynthesis") }}</template>
            <TaskJobResultStepView :record="record" step="SoundGenerate">
                <template #successRunning>
                    <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                        <ItemsLimitedView
                            toggle-biz="SubtitleTts"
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
            <template #label>{{ $t("subtitleTts.synthesizedAudio") }}</template>
            <TaskJobResultStepView :record="record" step="Combine">
                <div class="">
                    <AudioPlayer :url="record.jobResult?.Combine.audio" />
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
