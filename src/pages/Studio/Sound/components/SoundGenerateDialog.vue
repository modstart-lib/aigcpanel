<script setup lang="ts">
import { ref } from "vue";
import AudioPlayer from "../../../../components/common/AudioPlayer.vue";
import { t } from "../../../../lang";
import { TaskRecord, TaskService } from "../../../../service/TaskService";
import { useTaskRecords } from "../../../../hooks/taskRecords";
import { doCopy } from "../../../../components/common/util";
import ServerTaskResultParam from "../../../../components/Server/ServerTaskResultParam.vue";
import TaskCard from "../../../../components/common/TaskCard.vue";

const visible = ref(false);

const {
    page,
    recordsForPage,
    total,
    reload: doRefresh,
} = useTaskRecords("SoundGenerate", {
    // Only successful recordings can be picked as a voice prompt
    statusList: ["success"],
});

const emit = defineEmits<{
    (e: "select", record: TaskRecord): void;
}>();

const doSelect = (record: TaskRecord) => {
    visible.value = false;
    emit("select", record);
};

const show = () => {
    visible.value = true;
    // Reopen with fresh rows: the dialog stays mounted while the page changes
    doRefresh();
};

const load = async (id: number) => {
    return await TaskService.get(id);
};

defineExpose({
    show,
    load,
});
</script>

<template>
    <a-modal
        v-model:visible="visible"
        width="min(900px, 95vw)"
        :footer="false"
        title-align="start"
    >
        <template #title>
            <div class="flex items-center">
                <div class="font-bold mr-2">
                    {{ $t("voice.select") }}
                </div>
                <div class="flex items-center"></div>
            </div>
        </template>
        <div>
            <div>
                <div class="task-card flex items-center">
                    <div class="flex-grow flex items-center">
                        <!--                        <div class="mr-3">-->
                        <!--                            <a-checkbox :model-value="isAllChecked" :indeterminate="isIndeterminate"-->
                        <!--                                        @change="onCheckAll">-->
                        <!--                                {{ $t('common.selectAll') }}-->
                        <!--                            </a-checkbox>-->
                        <!--                        </div>-->
                        <!--                        <TaskBatchDeleteAction :records="checkRecords" @update="doRefresh"/>-->
                        <!--                        <TaskBatchDownloadAction :records="checkRecords"/>-->
                    </div>
                    <div>
                        <a-pagination
                            v-model:current="page"
                            :total="total"
                            :page-size="10"
                            show-total
                            simple
                        />
                    </div>
                </div>
                <div v-for="r in recordsForPage" :key="r.id">
                    <TaskCard class="mt-3" :record="r">
                        <div class="">
                            <div
                                v-if="r.modelConfig.type === 'SoundTts'"
                                class="inline-block mr-2 bg-gray-100 dark:bg-white/5 rounded-lg px-1 leading-6 h-6"
                            >
                                <i-mdi-text-to-speech
                                    class="w-4 h-4 inline-block align-middle"
                                />
                                {{ $t("voice.synthesis") }}
                            </div>
                            <div
                                v-else-if="r.modelConfig.type === 'SoundClone'"
                                class="inline-block mr-2 bg-gray-100 dark:bg-white/5 rounded-lg px-1 leading-6 h-6"
                            >
                                <i-mdi-account-voice
                                    class="w-4 h-4 inline-block align-middle"
                                />
                                {{ $t("voice.clone") }}
                            </div>
                            <div
                                class="inline-block mr-2 bg-gray-100 dark:bg-white/5 rounded-lg px-1 leading-6 h-6"
                            >
                                <i-mdi-server-outline
                                    class="w-4 h-4 inline-block align-middle mr-1"
                                />
                                {{ r.serverTitle }}
                                v{{ r.serverVersion }}
                            </div>
                            <div
                                v-if="
                                    r.modelConfig.type === 'SoundTts' &&
                                    r.modelConfig?.ttsParam?.speakerTitle
                                "
                                class="inline-block mr-2 bg-gray-100 dark:bg-white/5 rounded-lg px-2 leading-6 h-6"
                            >
                                <i-mdi-speaker
                                    class="w-4 h-4 inline-block align-middle mr-1"
                                />
                                {{ r.modelConfig?.ttsParam?.speakerTitle }}
                            </div>
                            <div
                                v-if="
                                    r.modelConfig.type === 'SoundTts' &&
                                    r.param?.ttsParam?.speed
                                "
                                class="inline-block mr-2 bg-blue-100 rounded-lg px-2 leading-6 h-6"
                            >
                                <i-mdi-speedometer
                                    class="w-4 h-4 inline-block align-middle mr-1"
                                />
                                <span class=""
                                    >x{{ r.param?.ttsParam?.speed }}</span
                                >
                            </div>
                            <div
                                v-if="r.modelConfig.type === 'SoundClone'"
                                class="inline-block mr-2 bg-gray-100 dark:bg-white/5 rounded-lg px-2 leading-6 h-6"
                            >
                                <i-mdi-comment-text-outline
                                    class="w-4 h-4 inline-block align-middle mr-1"
                                />
                                {{ r.modelConfig.promptTitle }}
                            </div>
                            <div
                                v-if="
                                    r.modelConfig.type === 'SoundClone' &&
                                    r.modelConfig?.cloneParam?.speed
                                "
                                class="inline-block mr-2 bg-gray-100 dark:bg-white/5 rounded-lg px-2 leading-6 h-6"
                            >
                                <i-mdi-speedometer
                                    class="w-4 h-4 inline-block align-middle mr-1"
                                />
                                <span class=""
                                    >x{{
                                        r.modelConfig?.cloneParam?.speed
                                    }}</span
                                >
                            </div>
                            <div
                                v-if="
                                    r.modelConfig.type === 'SoundClone' &&
                                    r.modelConfig?.cloneParam?.crossLingual
                                "
                                class="inline-block mr-2 bg-gray-100 dark:bg-white/5 rounded-lg px-2 leading-6 h-6"
                            >
                                <i-mdi-web
                                    class="w-4 h-4 inline-block align-middle mr-1"
                                />
                                <span class="">{{
                                    $t("voice.crossLanguage")
                                }}</span>
                            </div>
                            <ServerTaskResultParam :record="r as any" />
                        </div>
                        <a-tooltip
                            :content="$t('common.clickTextToCopy')"
                            position="left"
                            mini
                        >
                            <div
                                class="cursor-pointer"
                                @click="doCopy(r.modelConfig.text)"
                            >
                                {{ r.modelConfig.text }}
                            </div>
                        </a-tooltip>
                        <div class="" v-if="r.result && r.result.url">
                            <AudioPlayer
                                show-wave
                                :url="'file://' + r.result.url"
                            />
                        </div>
                        <template #actions>
                            <a-button @click="doSelect(r)" type="primary">
                                <template #icon>
                                    <icon-check />
                                </template>
                                {{ t("common.select") }}
                            </a-button>
                            <!--                                <TaskDownloadAction :record="r"/>-->
                            <!--                                <TaskDeleteAction :record="r" @update="doRefresh"/>-->
                            <!--                                <TaskCancelAction :record="r"/>-->
                        </template>
                    </TaskCard>
                </div>
            </div>
        </div>
    </a-modal>
</template>
