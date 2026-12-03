<script setup lang="ts">
import { onMounted, ref } from "vue";
import ServerNameVersion from "../../../components/Server/ServerNameVersion.vue";
import ServerTaskResultParam from "../../../components/Server/ServerTaskResultParam.vue";
import TaskBatchDeleteAction from "../../../components/Server/TaskBatchDeleteAction.vue";
import TaskBatchDownloadAction from "../../../components/Server/TaskBatchDownloadAction.vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskRetryAction from "../../../components/Server/TaskRetryAction.vue";
import { useCheckAll } from "../../../components/common/check-all";
import { useTaskRecords } from "../../../hooks/taskRecords";
import { TaskService } from "../../../service/TaskService";
import GeneralResultView from "../../../components/common/GeneralResultView.vue";
import GeneralModelCreate from "./components/GeneralModelCreate.vue";
import ListerTop from "../../../components/common/ListerTop.vue";
import PageHeader from "../../../components/PageHeader.vue";
import { t } from "../../../lang";
import TaskCard from "../../../components/common/TaskCard.vue";

const serverFilter = ref<string>("");
const { page, recordsForPage, total, reload } = useTaskRecords("GeneralModel", {
    serverName: () => serverFilter.value,
});

const { isIndeterminate, isAllChecked, onCheckAll, checkRecords } = useCheckAll(
    {
        records: recordsForPage,
    },
);

// Models seen in the history; the list itself is filtered in SQL, so the
// dropdown must not be derived from the loaded page.
const serverOptions = ref<{ name: string; title: string }[]>([]);

const loadServerOptions = async () => {
    serverOptions.value = await TaskService.serverNames("GeneralModel");
};

const doRefresh = async () => {
    await reload();
    await loadServerOptions();
};

onMounted(() => {
    loadServerOptions();
});

const onFilterChange = () => {
    page.value = 1;
    doRefresh();
};
</script>

<template>
    <div class="p-5 page-content">
        <PageHeader
            :title="t('general.model.title')"
            :desc="t('general.model.desc')"
        />
        <div>
            <GeneralModelCreate @submitted="doRefresh" />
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
                    <a-select
                        v-if="serverOptions.length > 1"
                        v-model="serverFilter"
                        :placeholder="t('general.filterModel')"
                        size="small"
                        allow-clear
                        style="min-width: 140px"
                        @change="onFilterChange"
                    >
                        <a-option value="">{{ t("general.all") }}</a-option>
                        <a-option
                            v-for="s in serverOptions"
                            :key="s.name"
                            :value="s.name"
                        >
                            {{ s.title }}
                        </a-option>
                    </a-select>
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
                        <div v-if="r.result" class="">
                            <GeneralResultView
                                :result="r.result"
                                :result-def="(r as any).modelConfig?.resultDef"
                            />
                        </div>
                        <template #actions>
                            <TaskDeleteAction :record="r" @update="doRefresh" />
                            <TaskRetryAction :record="r" @update="doRefresh" />
                            <TaskCancelAction :record="r" />
                        </template>
                    </TaskCard>
                </div>
            </div>
            <m-empty v-else :text="t('general.noTask')" />
        </div>
    </div>
</template>
