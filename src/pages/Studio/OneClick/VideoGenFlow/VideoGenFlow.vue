<script setup lang="ts">
import { ref } from "vue";
import ServerNameVersion from "../../../../components/Server/ServerNameVersion.vue";
import TaskBatchDeleteAction from "../../../../components/Server/TaskBatchDeleteAction.vue";
import TaskBatchDownloadAction from "../../../../components/Server/TaskBatchDownloadAction.vue";
import TaskCancelAction from "../../../../components/Server/TaskCancelAction.vue";
import TaskDeleteAction from "../../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../../components/Server/TaskDownloadAction.vue";
import TextTruncateView from "../../../../components/TextTruncateView.vue";
import AudioPlayer from "../../../../components/common/AudioPlayer.vue";
import VideoPlayer from "../../../../components/common/VideoPlayer.vue";
import { useCheckAll } from "../../../../components/common/check-all";
import { useTaskRecords } from "../../../../hooks/taskRecords";
import SoundGenerateFormViewBody from "../../../../pages/Studio/Sound/components/SoundGenerateFormViewBody.vue";
import VideoGenFormViewBody from "../../../../pages/Studio/Avatar/components/VideoGenFormViewBody.vue";
import VideoGenFlowCreate from "./components/VideoGenFlowCreate.vue";
import ListerTop from "../../../../components/common/ListerTop.vue";
import PageHeader from "../../../../components/PageHeader.vue";
import TaskCard from "../../../../components/common/TaskCard.vue";

const videoGenFlowCreate = ref<InstanceType<typeof VideoGenFlowCreate> | null>(
    null,
);

const {
    page,
    recordsForPage,
    total,
    reload: doRefresh,
} = useTaskRecords("VideoGenFlow", {
    // Batch submissions belong to the batch page: keep them out of this list
    onlyUngrouped: true,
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
            :title="$t('app.videoGen')"
            :desc="$t('app.videoGenDesc')"
        />
        <div>
            <VideoGenFlowCreate
                ref="videoGenFlowCreate"
                @submitted="doRefresh"
            />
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
                        </div>
                        <div
                            class="flex gap-1 flex-wrap"
                            v-if="r.modelConfig.soundGenerate"
                        >
                            <SoundGenerateFormViewBody
                                :data="r.modelConfig.soundGenerate"
                            />
                        </div>
                        <div class="flex">
                            <div class="flex-grow">
                                <div
                                    class="bg-gray-100 dark:bg-white/5 rounded-lg p-2 mb-3"
                                >
                                    <TextTruncateView
                                        :text="r.modelConfig.text"
                                    />
                                </div>
                                <!-- The sound is generated before the video, so show it as
                                                                 soon as it exists: if the video step fails the sound
                                                                 is still a valid result the user can keep. -->
                                <div
                                    v-if="r.result && r.result.urlSound"
                                    class="flex items-center gap-2"
                                >
                                    <div class="flex-grow min-w-0">
                                        <AudioPlayer
                                            show-wave
                                            :url="'file://' + r.result.urlSound"
                                        />
                                    </div>
                                    <TaskDownloadAction
                                        :record="r"
                                        name="urlSound"
                                        :title="$t('download.audio')"
                                        allow-partial
                                    />
                                </div>
                            </div>
                            <div class="flex-shrink-0 ml-8">
                                <div
                                    class="p-2 rounded-lg bg-gray-100 dark:bg-white/5"
                                    v-if="
                                        r.status === 'success' && r.result.url
                                    "
                                >
                                    <div class="w-48 h-48" v-if="r.result.url">
                                        <VideoPlayer
                                            :url="'file://' + r.result.url"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                        <template #actions>
                            <TaskDownloadAction :record="r" />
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
