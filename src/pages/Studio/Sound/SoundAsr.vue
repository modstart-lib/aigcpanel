<script setup lang="ts">
import {
    IconCopy,
    IconDown,
    IconDownload,
    IconEdit,
} from "@arco-design/web-vue/es/icon";
import { computed, ref } from "vue";
import ServerNameVersion from "../../../components/Server/ServerNameVersion.vue";
import ServerTaskResultParam from "../../../components/Server/ServerTaskResultParam.vue";
import TaskBatchDeleteAction from "../../../components/Server/TaskBatchDeleteAction.vue";
import TaskBatchDownloadAction from "../../../components/Server/TaskBatchDownloadAction.vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TextTruncateView from "../../../components/TextTruncateView.vue";
import { useCheckAll } from "../../../components/common/check-all";
import { doCopy } from "../../../components/common/util";
import { useTaskRecords } from "../../../hooks/taskRecords";
import { t } from "../../../lang";
import { Dialog } from "../../../lib/dialog";
import { formatSRTTime } from "../../../lib/srt";
import { DownloadUtil } from "../../../lib/util";
import { ffprobeGetMediaDuration } from "../../../lib/ffprobe";
import { TaskRecord, TaskService } from "../../../service/TaskService";
import SoundAsrCreate from "./components/SoundAsrCreate.vue";
import SoundAsrRecordsEditDialog from "./components/SoundAsrRecordsEditDialog.vue";
import ListerTop from "../../../components/common/ListerTop.vue";
import PageHeader from "../../../components/PageHeader.vue";
import TaskCard from "../../../components/common/TaskCard.vue";

interface AsrRecord {
    start: number;
    end: number;
    text: string;
}

const soundAsrRecordsEditDialog = ref<InstanceType<
    typeof SoundAsrRecordsEditDialog
> | null>(null);

const {
    page,
    recordsForPage,
    total,
    reload: doRefresh,
} = useTaskRecords("SoundAsr", {
    decorate: (record) => {
        record.runtime = {
            text: computed(() => {
                if (
                    record.result &&
                    record.result.records &&
                    Array.isArray(record.result.records)
                ) {
                    return record.result.records.map((r) => r.text).join("");
                }
                return "";
            }),
        };
    },
});

const { isIndeterminate, isAllChecked, onCheckAll, checkRecords } = useCheckAll(
    {
        records: recordsForPage,
    },
);

const onDownloadResultSubtitle = (record: TaskRecord) => {
    if (record?.result?.records.length) {
        const srtContent = record.result.records
            .map(
                (asrRecord, index) =>
                    `${index + 1}\n${formatSRTTime(asrRecord.start)} --> ${formatSRTTime(asrRecord.end)}\n${
                        asrRecord.text
                    }\n`,
            )
            .join("\n");
        DownloadUtil.downloadFile(
            srtContent,
            `${record.title || "asr-result"}.srt`,
        );
    }
};
const onEditSave = async (taskId: number, records: AsrRecord[]) => {
    await TaskService.update(taskId, { result: { records } });
    Dialog.tipSuccess(t("common.saveSuccess"));
    await doRefresh();
};

// The editor needs the source audio and its length: the audio for playback, the
// length to fill the trailing blank segment. Neither is stored on the task, so
// probe the file the recognition ran on; a moved or deleted file only costs the
// playback, the editor still opens.
const onEditResult = async (record: TaskRecord) => {
    const audio = record.modelConfig?.audio || "";
    let duration = 0;
    if (audio && (await window.$mapi.file.exists(audio))) {
        try {
            duration = await ffprobeGetMediaDuration(audio, true);
        } catch (e) {
            duration = 0;
        }
    }
    soundAsrRecordsEditDialog.value?.edit(
        record.id as any,
        record.result?.records || [],
        audio,
        duration,
    );
};
</script>

<template>
    <div class="p-5 page-content">
        <PageHeader
            :title="$t('voice.recognition')"
            :desc="$t('desc.recognitionEdit')"
        />
        <div>
            <SoundAsrCreate @submitted="doRefresh" />
            <ListerTop class="mt-4" :total="total" @refresh="doRefresh">
                <a-checkbox
                    :model-value="isAllChecked"
                    :indeterminate="isIndeterminate"
                    @change="onCheckAll"
                >
                    {{ $t("common.selectAll") }}
                </a-checkbox>
                <TaskBatchDeleteAction
                    :records="checkRecords"
                    @update="doRefresh"
                />
                <TaskBatchDownloadAction :records="checkRecords" />
                <template #actions>
                    <a-pagination
                        v-model:current="page"
                        :total="total"
                        :page-size="10"
                        show-total
                        simple
                    />
                </template>
            </ListerTop>
            <div v-if="total > 0">
                <div v-for="r in recordsForPage" :key="r.id">
                    <TaskCard class="mt-3" :record="r">
                        <div class="flex gap-1 flex-wrap">
                            <ServerNameVersion :record="r" />
                            <ServerTaskResultParam :record="r as any" />
                        </div>
                        <div v-if="r.result && r.runtime?.text" class="">
                            <div
                                class="bg-gray-100 dark:bg-white/5 rounded-lg p-2"
                            >
                                <TextTruncateView :text="r.runtime?.text" />
                            </div>
                        </div>
                        <template #actions>
                            <a-tooltip
                                v-if="r.result && r.runtime?.text"
                                :content="$t('common.copyText')"
                                mini
                            >
                                <a-button
                                    class="mr-2"
                                    @click="doCopy(r.runtime?.text)"
                                    :title="$t('soundAsr.copyResult')"
                                >
                                    <template #icon>
                                        <icon-copy />
                                    </template>
                                </a-button>
                            </a-tooltip>
                            <a-tooltip
                                v-if="r.result && r.runtime?.text"
                                :content="$t('common.download')"
                                mini
                            >
                                <a-dropdown-button
                                    @click="
                                        DownloadUtil.downloadFile(
                                            r.runtime?.text,
                                            `${r.title || 'asr-result'}.txt`,
                                        )
                                    "
                                    class="mr-2"
                                >
                                    <icon-download />
                                    <template #icon>
                                        <icon-down />
                                    </template>
                                    <template #content>
                                        <a-doption
                                            @click="
                                                DownloadUtil.downloadFile(
                                                    r.runtime?.text,
                                                    `${r.title || 'asr-result'}.txt`,
                                                )
                                            "
                                        >
                                            {{ $t("download.textFile") }}
                                        </a-doption>
                                        <a-doption
                                            @click="onDownloadResultSubtitle(r)"
                                        >
                                            {{ $t("download.subtitleFile") }}
                                        </a-doption>
                                    </template>
                                </a-dropdown-button>
                            </a-tooltip>
                            <a-tooltip
                                v-if="r.result && r.result.records"
                                :content="$t('common.edit')"
                                mini
                            >
                                <a-button
                                    class="mr-2"
                                    @click="onEditResult(r)"
                                    :title="$t('task.editResult')"
                                >
                                    <template #icon>
                                        <icon-edit />
                                    </template>
                                </a-button>
                            </a-tooltip>
                            <TaskDeleteAction :record="r" @update="doRefresh" />
                            <TaskCancelAction :record="r" />
                        </template>
                    </TaskCard>
                </div>
            </div>
            <m-empty v-else :text="$t('empty.noRecognitionTask')" />
        </div>

        <!-- 编辑弹窗 -->
        <SoundAsrRecordsEditDialog
            ref="soundAsrRecordsEditDialog"
            @save="onEditSave"
        />
    </div>
</template>
