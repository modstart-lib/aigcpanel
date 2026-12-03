<script setup lang="ts">
import TaskBatchDeleteAction from "../../../components/Server/TaskBatchDeleteAction.vue";
import TaskBatchDownloadAction from "../../../components/Server/TaskBatchDownloadAction.vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TextTruncateView from "../../../components/TextTruncateView.vue";
import AudioPlayer from "../../../components/common/AudioPlayer.vue";
import { useCheckAll } from "../../../components/common/check-all";
import { useTaskRecords } from "../../../hooks/taskRecords";
import SoundGenerateCreate from "./components/SoundGenerateCreate.vue";
import SoundGenerateFormViewBody from "./components/SoundGenerateFormViewBody.vue";
import ServerNameVersion from "../../../components/Server/ServerNameVersion.vue";
import ServerTaskResultParam from "../../../components/Server/ServerTaskResultParam.vue";
import TaskContinueAction from "../../../components/Server/TaskContinueAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import ListerTop from "../../../components/common/ListerTop.vue";
import PageHeader from "../../../components/PageHeader.vue";
import TaskCard from "../../../components/common/TaskCard.vue";

const {
    page,
    recordsForPage,
    total,
    reload: doRefresh,
} = useTaskRecords("SoundGenerate", {});

const { isIndeterminate, isAllChecked, onCheckAll, checkRecords } = useCheckAll(
    {
        records: recordsForPage,
    },
);
</script>

<template>
    <div class="p-5 page-content">
        <PageHeader
            :title="$t('voice.synthesis')"
            :desc="$t('intro.voiceClone')"
        />
        <div>
            <SoundGenerateCreate @submitted="doRefresh" />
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
                            <SoundGenerateFormViewBody :data="r.modelConfig" />
                            <ServerTaskResultParam :record="r as any" />
                        </div>
                        <div class="">
                            <div
                                class="bg-gray-100 dark:bg-white/5 rounded-lg p-2"
                            >
                                <TextTruncateView :text="r.modelConfig.text" />
                            </div>
                        </div>
                        <div class="" v-if="r.result && r.result.url">
                            <AudioPlayer
                                show-wave
                                :url="'file://' + r.result.url"
                            />
                        </div>
                        <template #actions>
                            <TaskDownloadAction :record="r" />
                            <TaskDeleteAction :record="r" @update="doRefresh" />
                            <TaskCancelAction :record="r" />
                            <TaskContinueAction
                                :record="r"
                                @update="doRefresh"
                            />
                            <TaskRetryAction :record="r" @update="doRefresh" />
                        </template>
                    </TaskCard>
                </div>
            </div>
            <m-empty v-else :text="$t('empty.noVoiceTask')" />
        </div>
    </div>
</template>

<style scoped></style>
