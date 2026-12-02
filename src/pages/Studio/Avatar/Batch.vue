<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import PageHeader from "../../../components/PageHeader.vue";
import MEmpty from "../../../components/common/MEmpty.vue";
import ParamForm from "../../../components/common/ParamForm.vue";
import AudioPlayer from "../../../components/common/AudioPlayer.vue";
import VideoPlayer from "../../../components/common/VideoPlayer.vue";
import TaskBizStatus from "../../../components/common/TaskBizStatus.vue";
import ServerNameVersion from "../../../components/Server/ServerNameVersion.vue";
import TaskBatchDownloadAction from "../../../components/Server/TaskBatchDownloadAction.vue";
import TaskCancelAction from "../../../components/Server/TaskCancelAction.vue";
import TaskDeleteAction from "../../../components/Server/TaskDeleteAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
import TaskDuration from "../../../components/Server/TaskDuration.vue";
import ServerSelector from "../../../components/Server/ServerSelector.vue";
import TextTruncateView from "../../../components/TextTruncateView.vue";
import { goImportModel } from "../../../lib/server-entry";
import { Dialog } from "../../../lib/dialog";
import { t } from "../../../lang";
import { SoundVoiceService } from "../../../service/VoiceService";
import { TaskRecord, TaskService } from "../../../service/TaskService";
import {
    VideoTemplateRecord,
    VideoTemplateService,
} from "../../../service/VideoTemplateService";
import { useServerStore } from "../../../store/modules/server";
import { useTaskStore } from "../../../store/modules/task";
import { EnumServerStatus } from "../../../types/Server";
import { testActionSet, testActionUnset } from "../../../utils/test";
import VideoGenFormViewBody from "./components/VideoGenFormViewBody.vue";
import SoundGenerateFormViewBody from "../Sound/components/SoundGenerateFormViewBody.vue";

const serverStore = useServerStore();
const taskStore = useTaskStore();

const mode = ref<"oneAvatarManyTexts" | "oneTextManyAvatars">(
    "oneAvatarManyTexts",
);
const avatars = ref<VideoTemplateRecord[]>([]);
const singleAvatarId = ref<number | undefined>(undefined);
const avatarIds = ref<number[]>([]);
/**
 * Each script gets a stable id so deleting one in the middle never shifts the
 * text of the rows below it (index keys would).
 */
type ScriptItem = { id: number; text: string };
let scriptSeq = 0;
const newScript = (text = ""): ScriptItem => ({ id: ++scriptSeq, text });
const textList = ref<ScriptItem[]>([newScript()]);
const listRef = ref<HTMLElement | null>(null);
const singleText = ref("");
const serverKey = ref("");
const param = ref<any[]>([]);
const paramForm = ref<InstanceType<typeof ParamForm>>();
const submitting = ref(false);
const loadingGroups = ref(false);
const groups = ref<any[]>([]);
const expanded = ref<Record<string, TaskRecord[]>>({});

/** Avatars taking part in this submission, depending on the mode. */
const participants = computed(() => {
    if (mode.value === "oneAvatarManyTexts") {
        return avatars.value.filter((a) => a.id === singleAvatarId.value);
    }
    return avatars.value.filter((a) => avatarIds.value.includes(a.id!));
});

const voiceMissing = computed(() =>
    participants.value
        .filter((a) => !Number(a.info?.voiceId))
        .map((a) => a.name),
);

/** Non-empty scripts; the first mode takes many, the second takes one. */
const scripts = computed(() => {
    if (mode.value === "oneAvatarManyTexts") {
        return textList.value.map((s) => s.text.trim()).filter(Boolean);
    }
    return singleText.value.trim() ? [singleText.value.trim()] : [];
});

const previewCount = computed(
    () => participants.value.length * scripts.value.length,
);

const loadAvatars = async () => {
    avatars.value = await VideoTemplateService.list();
};

const loadGroups = async () => {
    loadingGroups.value = true;
    try {
        groups.value = await TaskService.listGroups("VideoGenFlow", 20);
    } finally {
        loadingGroups.value = false;
    }
};

const doExpand = async (groupId: string) => {
    if (expanded.value[groupId]) {
        delete expanded.value[groupId];
        return;
    }
    await reloadGroup(groupId);
};

/** Re-read one group after a row is deleted, keeping the group expanded. */
const reloadGroup = async (groupId: string) => {
    expanded.value[groupId] = await TaskService.listPage("VideoGenFlow", {
        groupId,
        pageSize: 200,
    });
};

const addText = async () => {
    textList.value.push(newScript());
    await nextTick();
    // New rows are appended below the fold in a long list: scroll to it and
    // focus so the user can keep typing without hunting for the field.
    listRef.value?.scrollTo({ top: listRef.value.scrollHeight });
    const areas = listRef.value?.querySelectorAll("textarea");
    areas?.[areas.length - 1]?.focus();
};

const removeText = (id: number) => {
    if (textList.value.length <= 1) {
        return;
    }
    const index = textList.value.findIndex((s) => s.id === id);
    if (index >= 0) {
        textList.value.splice(index, 1);
    }
};

const buildSoundConfig = async (record: VideoTemplateRecord) => {
    const voiceId = Number(record.info?.voiceId) || 0;
    const voice = await SoundVoiceService.get(voiceId);
    if (!voice?.content?.serverKey) {
        throw new Error(record.name);
    }
    const server = await serverStore.getByNameVersion(
        voice.content.serverName,
        voice.content.serverVersion,
    );
    if (!server) {
        throw new Error(record.name);
    }
    const config: any = SoundVoiceService.buildModelConfig(voice, "");
    return {
        ...config,
        voiceId,
        serverName: server.name,
        serverTitle: server.title,
        serverVersion: server.version,
        promptTitle: voice.title,
    };
};

const doSubmit = async () => {
    if (!participants.value.length) {
        Dialog.tipError(t("batch.selectFirst"));
        return;
    }
    if (!scripts.value.length) {
        Dialog.tipError(t("batch.selectFirst"));
        return;
    }
    if (voiceMissing.value.length) {
        Dialog.tipError(
            t("batch.needVoice", { names: voiceMissing.value.join("、") }),
        );
        return;
    }
    const server = await serverStore.getByKey(serverKey.value);
    if (!server) {
        Dialog.tipError(t("hint.selectAvatarModel"));
        return;
    }
    if (server.status !== EnumServerStatus.RUNNING) {
        Dialog.tipError(t("error.avatarModelNotStarted"));
        return;
    }
    const paramValue = paramForm.value ? paramForm.value.getValue() : {};
    const groupId = `batch-${Date.now()}`;
    submitting.value = true;
    let created = 0;
    try {
        for (const avatar of participants.value) {
            const soundConfig = await buildSoundConfig(avatar);
            for (const script of scripts.value) {
                const short = script.replace(/\s+/g, " ").slice(0, 12);
                await TaskService.submit({
                    biz: "VideoGenFlow",
                    title: `${avatar.name}_${short}`,
                    groupId,
                    serverName: server.name,
                    serverTitle: server.title,
                    serverVersion: server.version,
                    param: paramValue,
                    modelConfig: {
                        videoTemplateId: avatar.id,
                        videoTemplateName: avatar.name,
                        videoTemplateUrl: avatar.video,
                        soundGenerate: soundConfig,
                        text: script,
                    },
                } as TaskRecord);
                created++;
            }
        }
        Dialog.tipSuccess(t("task.videoGenSubmitted"));
        // Clear inputs so the next batch starts clean, then show the new group.
        if (mode.value === "oneAvatarManyTexts") {
            textList.value = [newScript()];
        } else {
            singleText.value = "";
        }
        await loadGroups();
        const first = groups.value.find((g) => g.groupId === groupId);
        if (first && !expanded.value[groupId]) {
            await doExpand(groupId);
        }
    } catch (e: any) {
        Dialog.tipError(t("batch.needVoice", { names: e?.message || "" }));
    } finally {
        submitting.value = false;
    }
    return created;
};

const doCancelGroup = async (groupId: string) => {
    await Dialog.confirm(t("common.confirm"));
    const records = await TaskService.listPage("VideoGenFlow", {
        groupId,
        pageSize: 200,
    });
    for (const r of records) {
        if (r.status === "queue" || r.status === "running") {
            taskStore.requestCancel("VideoGenFlow", r.id as any);
        }
    }
    Dialog.tipSuccess(t("msg.stopRequested"));
    await loadGroups();
};

const onServerUpdate = (config: any) => {
    param.value = config.functions.videoGen?.param || [];
};

const statusText = (s: string) => {
    if (s === "success") return t("batch.statusSuccess");
    if (s === "fail") return t("batch.statusFail");
    return t("batch.statusRunning");
};

/**
 * While any batch is still running, keep the group counters and the expanded
 * result cards in sync with the database. Without this the card keeps showing
 * "进行中" until the user presses refresh.
 */
let liveTimer: any = null;
const refreshLive = async () => {
    if (!groups.value.some((g) => g.running > 0)) {
        return;
    }
    await loadGroups();
    for (const groupId of Object.keys(expanded.value)) {
        await reloadGroup(groupId);
    }
};

watch(mode, () => {
    // One-avatar mode only accepts a single avatar; drop extras so the
    // preview count always matches the form.
    if (mode.value === "oneAvatarManyTexts") {
        avatarIds.value = [];
    } else {
        singleAvatarId.value = undefined;
    }
});

onMounted(async () => {
    await loadAvatars();
    await loadGroups();
    // Open the latest batch by default so the user lands on the result cards
    // instead of an empty list of groups.
    if (groups.value.length && !expanded.value[groups.value[0].groupId]) {
        await reloadGroup(groups.value[0].groupId);
    }
    liveTimer = setInterval(refreshLive, 3000);
    testActionSet("page.ready", () => {});
    testActionSet("page.tab", () => "batch");
    testActionSet("Batch.submit", doSubmit);
    testActionSet("Batch.groups", () => groups.value);
});

onUnmounted(() => {
    if (liveTimer) {
        clearInterval(liveTimer);
        liveTimer = null;
    }
    testActionUnset(["page.ready", "page.tab", "Batch.submit", "Batch.groups"]);
});
</script>

<template>
    <div class="p-5">
        <PageHeader :title="t('batch.title')" :desc="t('batch.desc')" />

        <div class="rounded-xl border p-4 mb-4">
            <a-radio-group v-model="mode" type="button" class="mb-3">
                <a-radio value="oneAvatarManyTexts">
                    {{ t("batch.modeOneAvatar") }}
                </a-radio>
                <a-radio value="oneTextManyAvatars">
                    {{ t("batch.modeOneText") }}
                </a-radio>
            </a-radio-group>

            <div class="flex items-start gap-2 mb-3">
                <span class="w-20 flex-shrink-0 pt-2 text-gray-500">{{
                    mode === "oneAvatarManyTexts"
                        ? t("batch.selectAvatar")
                        : t("batch.selectAvatars")
                }}</span>
                <a-select
                    v-if="mode === 'oneAvatarManyTexts'"
                    v-model="singleAvatarId"
                    allow-search
                    class="flex-grow"
                    :placeholder="t('batch.selectAvatar')"
                >
                    <a-option v-for="a in avatars" :key="a.id" :value="a.id">
                        {{ a.name }}
                        <span class="text-gray-400">
                            ·
                            {{
                                a.info?.voiceId
                                    ? t("avatar.voiceBoundShort")
                                    : t("avatar.voiceUnbound")
                            }}
                        </span>
                    </a-option>
                </a-select>
                <a-select
                    v-else
                    v-model="avatarIds"
                    multiple
                    allow-search
                    class="flex-grow"
                    :max-tag-count="3"
                    :placeholder="t('batch.selectAvatars')"
                >
                    <a-option v-for="a in avatars" :key="a.id" :value="a.id">
                        {{ a.name }}
                        <span class="text-gray-400">
                            ·
                            {{
                                a.info?.voiceId
                                    ? t("avatar.voiceBoundShort")
                                    : t("avatar.voiceUnbound")
                            }}
                        </span>
                    </a-option>
                </a-select>
            </div>

            <div v-if="voiceMissing.length" class="mb-3 text-red-500 text-sm">
                {{ t("batch.needVoice", { names: voiceMissing.join("、") }) }}
            </div>

            <template v-if="mode === 'oneAvatarManyTexts'">
                <div class="flex items-start gap-2 mb-2">
                    <span class="w-20 flex-shrink-0 pt-2 text-gray-500">{{
                        t("batch.textsLabel")
                    }}</span>
                    <div
                        ref="listRef"
                        class="flex-grow max-h-80 overflow-y-auto pr-1"
                    >
                        <div
                            v-for="(item, index) in textList"
                            :key="item.id"
                            class="flex items-start gap-2 mb-2"
                        >
                            <span
                                class="w-8 flex-shrink-0 pt-2 text-gray-400 text-sm text-right"
                                >{{ index + 1 }}</span
                            >
                            <a-textarea
                                v-model="item.text"
                                :auto-size="{ minRows: 1, maxRows: 4 }"
                                :placeholder="t('batch.textPlaceholder')"
                                class="flex-grow"
                            />
                            <a-tooltip
                                v-if="textList.length > 1"
                                :content="t('common.delete')"
                                mini
                            >
                                <a-button
                                    size="small"
                                    type="text"
                                    status="danger"
                                    @click="removeText(item.id)"
                                >
                                    <template #icon>
                                        <i-mdi-close />
                                    </template>
                                </a-button>
                            </a-tooltip>
                        </div>
                    </div>
                </div>
                <div class="mb-3 pl-20 flex items-center gap-2">
                    <a-button size="small" @click="addText">
                        <template #icon>
                            <icon-plus />
                        </template>
                        {{ t("batch.addText") }}
                    </a-button>
                    <span class="text-gray-400 text-sm">
                        {{ t("batch.scriptCount", { count: textList.length }) }}
                    </span>
                </div>
            </template>
            <template v-else>
                <div class="flex items-start gap-2 mb-3">
                    <span class="w-20 flex-shrink-0 pt-2 text-gray-500">{{
                        t("batch.textPlaceholder")
                    }}</span>
                    <a-textarea
                        v-model="singleText"
                        :auto-size="{ minRows: 2, maxRows: 6 }"
                        :placeholder="t('batch.textPlaceholder')"
                        class="flex-grow"
                    />
                </div>
            </template>

            <div class="flex items-center gap-2 mb-2">
                <span class="w-20 text-gray-500">{{ t("batch.model") }}</span>
                <div class="w-96">
                    <ServerSelector
                        v-model="serverKey"
                        functionName="videoGen"
                        @update="onServerUpdate"
                        @need-model="goImportModel('videoGen')"
                    />
                </div>
            </div>
            <ParamForm v-if="param.length" ref="paramForm" :param="param" />

            <div class="mt-3 flex items-center gap-3">
                <a-button
                    type="primary"
                    :loading="submitting"
                    :disabled="previewCount === 0"
                    @click="doSubmit"
                >
                    {{ t("batch.submit") }}
                </a-button>
                <span v-if="previewCount > 0" class="text-gray-400 text-sm">
                    {{ t("batch.willGenerate", { count: previewCount }) }}
                </span>
            </div>
        </div>

        <div class="flex items-center mb-2">
            <div class="text-base font-semibold flex-grow">
                {{ t("batch.results") }}
            </div>
            <a-button size="small" :loading="loadingGroups" @click="loadGroups">
                {{ t("batch.refresh") }}
            </a-button>
        </div>

        <MEmpty
            v-if="!groups.length && !loadingGroups"
            :text="t('batch.emptyGroups')"
        />
        <div
            v-for="g in groups"
            :key="g.groupId"
            class="rounded-xl border p-3 mb-3"
        >
            <div class="flex items-center gap-3">
                <div class="flex-grow text-sm">
                    <span class="font-medium">{{
                        t("batch.groupTotal", { count: g.total })
                    }}</span>
                    <span class="text-gray-400 ml-2">
                        <timeago :datetime="g.createdAt * 1000" />
                    </span>
                    <span class="text-green-600 ml-2"
                        >{{ t("batch.statusSuccess") }} {{ g.success }}</span
                    >
                    <span class="text-red-500 ml-2"
                        >{{ t("batch.statusFail") }} {{ g.fail }}</span
                    >
                    <span class="text-gray-500 ml-2"
                        >{{ t("batch.statusRunning") }} {{ g.running }}</span
                    >
                </div>
                <TaskBatchDownloadAction :records="expanded[g.groupId] || []" />
                <a-button size="small" @click="doExpand(g.groupId)">
                    {{
                        expanded[g.groupId]
                            ? t("batch.collapse")
                            : t("batch.expand")
                    }}
                </a-button>
                <a-button
                    v-if="g.running > 0"
                    size="small"
                    status="danger"
                    @click="doCancelGroup(g.groupId)"
                >
                    {{ t("batch.cancelGroup") }}
                </a-button>
            </div>

            <div v-if="expanded[g.groupId]" class="mt-3">
                <div
                    v-for="r in expanded[g.groupId]"
                    :key="r.id"
                    class="rounded-xl shadow border p-4 mb-3"
                >
                    <div class="flex items-center gap-2">
                        <div class="flex-grow truncate font-medium">
                            {{ r.title }}
                        </div>
                        <TaskDuration :start="r.startTime" :end="r.endTime" />
                        <TaskBizStatus
                            :status="r.status"
                            :status-msg="r.statusMsg"
                        />
                    </div>

                    <div class="mt-2 flex gap-1 flex-wrap">
                        <ServerNameVersion :record="r" />
                        <VideoGenFormViewBody :data="r.modelConfig" />
                    </div>
                    <div
                        v-if="r.modelConfig?.soundGenerate"
                        class="mt-2 flex gap-1 flex-wrap"
                    >
                        <SoundGenerateFormViewBody
                            :data="r.modelConfig.soundGenerate"
                        />
                    </div>

                    <div class="mt-3 flex">
                        <div class="flex-grow min-w-0">
                            <div
                                v-if="r.modelConfig?.text"
                                class="bg-gray-100 dark:bg-gray-800 rounded-lg p-2 mb-2"
                            >
                                <TextTruncateView :text="r.modelConfig.text" />
                            </div>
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
                                    :title="t('batch.audio')"
                                    allow-partial
                                />
                            </div>
                        </div>
                        <div class="flex-shrink-0 ml-6">
                            <div
                                class="p-1 rounded shadow bg-gray-300"
                                v-if="r.status === 'success' && r.result?.url"
                            >
                                <div class="w-48 h-48">
                                    <VideoPlayer
                                        :url="'file://' + r.result.url"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="pt-3 flex items-center">
                        <div class="text-gray-400 flex-grow">
                            <timeago :datetime="r['createdAt'] * 1000" />
                        </div>
                        <TaskDownloadAction :record="r" />
                        <TaskDeleteAction
                            :record="r"
                            @update="reloadGroup(g.groupId)"
                        />
                        <TaskCancelAction :record="r" />
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>
