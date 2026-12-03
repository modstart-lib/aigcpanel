<script setup lang="ts">
import { ref } from "vue";
import AudioPlayer from "../../../components/common/AudioPlayer.vue";
import { useCheckAll } from "../../../components/common/check-all";
import VideoPlayer from "../../../components/common/VideoPlayer.vue";
import ServerTaskResultParam from "../../../components/Server/ServerTaskResultParam.vue";
import TaskBatchDeleteAction from "../../../components/Server/TaskBatchDeleteAction.vue";
import TaskBatchDownloadAction from "../../../components/Server/TaskBatchDownloadAction.vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import { useTaskRecords } from "../../../hooks/taskRecords";
import VideoGenCreate from "./components/VideoGenCreate.vue";
import VideoGenFormViewBody from "./components/VideoGenFormViewBody.vue";
import ServerNameVersion from "../../../components/Server/ServerNameVersion.vue";
import TextTruncateView from "../../../components/TextTruncateView.vue";
import ListerTop from "../../../components/common/ListerTop.vue";
import PageHeader from "../../../components/PageHeader.vue";
import TaskCard from "../../../components/common/TaskCard.vue";

const videoGenCreate = ref<InstanceType<typeof VideoGenCreate> | null>(null);

const {
    page,
    recordsForPage,
    total,
    reload: doRefresh,
} = useTaskRecords("VideoGen", {
    // Keep the previous one second wait before re-reading the row
    patchDelay: 1000,
});

const { isIndeterminate, isAllChecked, onCheckAll, checkRecords } = useCheckAll(
    {
        records: recordsForPage,
    },
);
</script>

<template>
    <div class="p-5 page-content">
        <PageHeader
            :title="$t('avatar.synthesis')"
            :desc="$t('intro.lipSync')"
        />
        <div>
            <VideoGenCreate ref="videoGenCreate" @submitted="doRefresh" />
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
                            <VideoGenFormViewBody :data="r.modelConfig" />
                            <ServerTaskResultParam :record="r as any" />
                        </div>
                        <div class="flex">
                            <div class="flex-grow">
                                <div
                                    v-if="
                                        r.modelConfig.soundType ===
                                        'soundGenerate'
                                    "
                                >
                                    <div class="mb-2">
                                        <a-tag class="rounded-lg">
                                            <i-mdi-volume-high
                                                class="w-5 h-5"
                                            />
                                            {{ $t("voice.synthesis") }}
                                        </a-tag>
                                    </div>
                                    <div
                                        class="bg-gray-100 dark:bg-white/5 rounded-lg p-2 mb-3"
                                    >
                                        <TextTruncateView
                                            :text="
                                                r.modelConfig.soundGenerateText
                                            "
                                        />
                                    </div>
                                </div>
                                <div
                                    v-if="
                                        r.modelConfig.soundType ===
                                        'soundCustom'
                                    "
                                >
                                    <div class="mb-2">
                                        <a-tag class="rounded-lg">
                                            <icon-file />
                                            {{ $t("common.localFile") }}
                                        </a-tag>
                                    </div>
                                    <div class="flex-grow">
                                        <AudioPlayer
                                            :url="`file://${r.modelConfig.soundCustomFile}`"
                                        />
                                    </div>
                                </div>
                            </div>
                            <div class="flex-shrink-0 ml-8">
                                <div
                                    class="p-2 rounded-lg bg-gray-100 dark:bg-white/5"
                                    v-if="r.result.url"
                                >
                                    <div class="w-48 h-48">
                                        <VideoPlayer
                                            :url="'file://' + r.result.url"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                        <template #actions>
                            <TaskDownloadAction :record="r" />
                            <TaskRetryAction :record="r" @update="doRefresh" />
                            <TaskDeleteAction :record="r" @update="doRefresh" />
                            <TaskCancelAction :record="r" />
                        </template>
                    </TaskCard>
                </div>
            </div>
            <m-empty v-else />
        </div>
    </div>
</template>
