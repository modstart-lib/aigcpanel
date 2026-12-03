<script setup lang="ts">
import { computed, ref } from "vue";
import ServerNameVersion from "../../../components/Server/ServerNameVersion.vue";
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
import VideoPreviewBox from "../../../components/common/VideoPreviewBox.vue";
import { TaskRecord, TaskService } from "../../../service/TaskService";
import { useTaskStore } from "../../../store/modules/task";
import SoundAsrRecordsEditDialog from "../../../pages/Studio/Sound/components/SoundAsrRecordsEditDialog.vue";
import SoundGenerateFormViewBody from "../../../pages/Studio/Sound/components/SoundGenerateFormViewBody.vue";
import TaskCard from "../../../components/common/TaskCard.vue";
import TaskCardRow from "../../../components/common/TaskCardRow.vue";
import {
    SoundReplaceJobResultType,
    SoundReplaceModelConfigType,
} from "../type";

const taskStore = useTaskStore();
const props = defineProps<{
    record: TaskRecord<SoundReplaceModelConfigType, SoundReplaceJobResultType>;
    dialog: boolean;
    onRefresh: () => void;
}>();

const soundAsrRecordsEditDialog = ref<InstanceType<
    typeof SoundAsrRecordsEditDialog
> | null>(null);
const soundAsrText = computed(() => {
    if (
        props.record.jobResult?.SoundAsr &&
        props.record.jobResult?.SoundAsr.records
    ) {
        return props.record.jobResult?.SoundAsr.records
            .map((item) => item.text)
            .join(" ");
    }
    return "";
});
const confirmText = computed(() => {
    if (
        props.record.jobResult?.Confirm &&
        props.record.jobResult?.Confirm.records
    ) {
        return props.record.jobResult?.Confirm.records
            .map((item) => item.text)
            .join(" ");
    }
    return "";
});

const onConfirm = async (taskId: number, records: any[]) => {
    await TaskService.update(taskId, {
        statusMsg: "",
        jobResult: {
            step: "SoundGenerate",
            Confirm: { records },
            SoundGenerate: { records: [] },
        },
    });
    await taskStore.dispatch("SoundReplace", taskId + "");
    props.onRefresh();
};

const doCombineConfirm = async () => {
    await TaskService.update(props.record.id!, {
        statusMsg: "",
        jobResult: {
            step: "End",
            CombineConfirm: {
                status: "success",
            },
        },
    });
    await taskStore.dispatch("SoundReplace", props.record.id + "");
    props.onRefresh();
};

const doDeleteConfirmRecordItem = async (index: number) => {
    const record = await TaskService.get(props.record.id!);
    record?.jobResult?.Confirm?.records?.splice(index, 1);
    record?.jobResult?.SoundGenerate?.records?.splice(index, 1);
    await TaskService.update(props.record.id!, {
        jobResult: {
            Confirm: { records: record?.jobResult?.Confirm?.records },
            SoundGenerate: {
                records: record?.jobResult?.SoundGenerate?.records,
            },
        },
    });
    props.onRefresh();
};

const doSaveConfirmRecordItem = async (index: number, text: string) => {
    const record = await TaskService.get(props.record.id!);
    console.log(
        "doSaveConfirmRecordItem",
        JSON.stringify({ index, text, jobResult: record?.jobResult }),
    );
    if (
        record?.jobResult?.Confirm?.records &&
        record?.jobResult?.Confirm?.records[index]
    ) {
        record.jobResult.Confirm.records[index].text = text;
    }
    if (
        record?.jobResult?.SoundGenerate?.records &&
        record?.jobResult?.SoundGenerate?.records[index]
    ) {
        record.jobResult.SoundGenerate.records[index].text = text;
        record.jobResult.SoundGenerate.records[index].audio = null;
    }
    await TaskService.update(props.record.id!, {
        jobResult: {
            Confirm: { records: record?.jobResult?.Confirm?.records },
            SoundGenerate: {
                records: record?.jobResult?.SoundGenerate?.records,
            },
        },
    });
    // console.log('doSaveConfirmRecordItem.end', JSON.stringify({index, text, jobResult: record?.jobResult}));
    props.onRefresh();
};
</script>

<template>
    <TaskCard class="mb-3" :record="record" :dialog="dialog">
        <TaskCardRow>
            <template #label>{{ $t("soundReplace.extractAudio") }}</template>
            <TaskJobResultStepView :record="record" step="ToAudio">
                <AudioPlayer :url="record.jobResult?.ToAudio.file" show-wave />
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("voice.recognition") }}</template>
            <TaskJobResultStepView :record="record" step="SoundAsr">
                <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                    <TextTruncateView :max-length="40" :text="soundAsrText" />
                </div>
            </TaskJobResultStepView>
            <div class="mt-1">
                <ServerNameVersion
                    v-if="record.modelConfig?.soundAsr?.serverTitle"
                    :record="record.modelConfig?.soundAsr!"
                />
            </div>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("soundReplace.reorderConfirm") }}</template>
            <TaskJobResultStepView :record="record" step="Confirm">
                <div class="mb-1">
                    <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                        <TextTruncateView
                            :max-length="40"
                            :text="confirmText"
                        />
                    </div>
                </div>
                <template #successPending>
                    <div class="mb-1">
                        <a-button
                            type="primary"
                            @click="
                                soundAsrRecordsEditDialog?.edit(
                                    record.id!,
                                    record.jobResult?.Confirm.records! || [],
                                    record.jobResult?.ToAudio.file!,
                                    record.jobResult?.SoundAsr.duration || 0,
                                )
                            "
                        >
                            <template #icon>
                                <icon-pen />
                            </template>
                            {{ $t("soundReplace.manualConfirmText") }}
                        </a-button>
                    </div>
                </template>
            </TaskJobResultStepView>
        </TaskCardRow>
        <TaskCardRow>
            <template #label>{{ $t("voice.synthesis") }}</template>
            <TaskJobResultStepView :record="record" step="SoundGenerate">
                <template #successRunning>
                    <div class="bg-gray-100 dark:bg-white/5 rounded-lg p-2">
                        <ItemsLimitedView
                            toggle-biz="SoundReplace"
                            :toggle-id="record.id!"
                            :records="
                                record.jobResult?.SoundGenerate?.records || []
                            "
                        >
                            <template #default="{ item, index }">
                                <div class="flex items-start mb-1">
                                    <div class="w-6 flex-shrink-0 -mt-0.5">
                                        <AudioPlayerButton
                                            v-if="item.audio"
                                            :source="item.audio"
                                        />
                                        <icon-info-circle
                                            v-else
                                            class="text-gray-400 text-xs"
                                        />
                                    </div>
                                    <div class="w-6 flex-shrink-0 -mt-0.5">
                                        <a-popover
                                            :title="
                                                $t('soundReplace.modifyText')
                                            "
                                            placement="right"
                                            trigger="click"
                                        >
                                            <a href="javascript:;">
                                                <icon-pen-fill
                                                    class="text-gray-500"
                                                />
                                            </a>
                                            <template #content>
                                                <a-input
                                                    :default-value="item.text"
                                                    class="w-96"
                                                    size="small"
                                                    :placeholder="
                                                        $t('hint.inputContent')
                                                    "
                                                    @keydown.enter.prevent="
                                                        doSaveConfirmRecordItem(
                                                            index,
                                                            $event.target.value,
                                                        )
                                                    "
                                                />
                                            </template>
                                        </a-popover>
                                    </div>
                                    <div class="w-6 flex-shrink-0 -mt-0.5">
                                        <a
                                            href="javascript:;"
                                            @click="
                                                doDeleteConfirmRecordItem(index)
                                            "
                                        >
                                            <icon-delete class="text-red-500" />
                                        </a>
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
            <template #label>{{ $t("soundReplace.videoSynthesis") }}</template>
            <TaskJobResultStepView :record="record" step="Combine">
                <div>
                    <VideoPreviewBox :url="record.jobResult?.Combine.file!" />
                </div>
                <div class="mt-1 flex gap-2">
                    <a-button
                        type="primary"
                        @click="
                            soundAsrRecordsEditDialog?.edit(
                                record.id!,
                                record.jobResult?.Confirm.records! || [],
                                record.jobResult?.Combine.file!,
                                record.jobResult?.SoundAsr.duration || 0,
                            )
                        "
                    >
                        <template #icon>
                            <icon-pen />
                        </template>
                        {{ $t("soundReplace.reverifyText") }}
                    </a-button>
                    <a-button
                        v-if="
                            record.jobResult?.CombineConfirm?.status ===
                            'pending'
                        "
                        type="primary"
                        @click="doCombineConfirm"
                    >
                        <template #icon>
                            <icon-check />
                        </template>
                        {{ $t("soundReplace.confirmComplete") }}
                    </a-button>
                </div>
            </TaskJobResultStepView>
        </TaskCardRow>
        <template #actions>
            <TaskDownloadAction :record="record" />
            <TaskDownloadAction
                :record="record"
                name="srt"
                :title="$t('download.subtitleFile')"
            >
                <template #icon>
                    <icon-file />
                </template>
            </TaskDownloadAction>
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
    <SoundAsrRecordsEditDialog
        ref="soundAsrRecordsEditDialog"
        :sound-generate="record.modelConfig?.soundGenerate!"
        :save-title="$t('soundReplace.saveAndSynthesize')"
        @save="onConfirm"
    />
</template>
