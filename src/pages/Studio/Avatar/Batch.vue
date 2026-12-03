<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import PageHeader from "../../../components/PageHeader.vue";
import MEmpty from "../../../components/common/MEmpty.vue";
import ParamForm from "../../../components/common/ParamForm.vue";
import AudioPlayer from "../../../components/common/AudioPlayer.vue";
import VideoPlayer from "../../../components/common/VideoPlayer.vue";
import ServerNameVersion from "../../../components/Server/ServerNameVersion.vue";
import TaskBatchDownloadAction from "../../../components/Server/TaskBatchDownloadAction.vue";
import TaskDownloadAction from "../../../components/Server/TaskDownloadAction.vue";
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
import TaskCard from "../../../components/common/TaskCard.vue";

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

/**
 * Why submit is still disabled, so the primary action never just sits greyed
 * out with no explanation. Mirrors the order of the checks in doSubmit.
 */
const submitHint = computed(() => {
    const hasAvatar = participants.value.length > 0;
    const hasScript = scripts.value.length > 0;
    if (!hasAvatar && !hasScript) {
        return t("batch.selectFirst");
    }
    if (!hasAvatar) {
        return t("batch.hintNoAvatar");
    }
    if (!hasScript) {
        return t("batch.hintNoScript");
    }
    return t("batch.hintNoModel");
});

/** Avatar, script and model must all be ready before a batch can start. */
const canSubmit = computed(() => previewCount.value > 0 && !!serverKey.value);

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
    <div class="p-5 page-content">
        <PageHeader :title="t('batch.title')" :desc="t('batch.desc')" />

        <div class="surface-card p-4 mb-4">
            <a-radio-group v-model="mode" type="button" class="mb-3">
                <a-radio value="oneAvatarManyTexts">
                    {{ t("batch.modeOneAvatar") }}
                </a-radio>
                <a-radio value="oneTextManyAvatars">
                    {{ t("batch.modeOneText") }}
                </a-radio>
            </a-radio-group>

            <!--
              Avatar and model sit in one row so every field shares the same
              5rem label column and one control edge; below lg they stack.
            -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-x-4 gap-y-3 mb-3">
                <div class="flex items-start gap-2 min-w-0">
                    <span
                        class="w-24 flex-shrink-0 pt-2 text-gray-500 dark:text-gray-400 whitespace-nowrap"
                        >{{ t("batch.selectAvatar") }}</span
                    >
                    <a-select
                        v-if="mode === 'oneAvatarManyTexts'"
                        v-model="singleAvatarId"
                        allow-search
                        class="flex-grow min-w-0"
                        :placeholder="t('batch.selectAvatar')"
                    >
                        <a-option
                            v-for="a in avatars"
                            :key="a.id"
                            :value="a.id"
                        >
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
                        class="flex-grow min-w-0"
                        :max-tag-count="3"
                        :placeholder="t('batch.selectAvatars')"
                    >
                        <a-option
                            v-for="a in avatars"
                            :key="a.id"
                            :value="a.id"
                        >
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
                <div class="flex items-start gap-2 min-w-0">
                    <span
                        class="w-24 flex-shrink-0 pt-2 text-gray-500 dark:text-gray-400 whitespace-nowrap"
                        >{{ t("batch.model") }}</span
                    >
                    <div class="flex-grow min-w-0">
                        <ServerSelector
                            v-model="serverKey"
                            functionName="videoGen"
                            @update="onServerUpdate"
                            @need-model="goImportModel('videoGen')"
                        />
                    </div>
                </div>
            </div>

            <!-- Field-level error: sits on the control column, not the label column -->
            <div v-if="voiceMissing.length" class="mb-3 flex items-start gap-2">
                <span class="w-24 flex-shrink-0"></span>
                <div
                    class="flex-grow min-w-0 flex items-start gap-1 text-sm text-red-600 dark:text-red-400"
                >
                    <i-mdi-alert-circle-outline
                        class="w-4 h-4 flex-shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <span>{{
                        t("batch.needVoice", { names: voiceMissing.join("、") })
                    }}</span>
                </div>
            </div>

            <template v-if="mode === 'oneAvatarManyTexts'">
                <div class="flex items-start gap-2 mb-2">
                    <span
                        class="w-24 flex-shrink-0 pt-2 text-gray-500 dark:text-gray-400 whitespace-nowrap"
                        >{{ t("batch.textsLabel") }}</span
                    >
                    <div
                        ref="listRef"
                        class="flex-grow min-w-0 max-h-80 overflow-y-auto pr-1"
                    >
                        <div
                            v-for="item in textList"
                            :key="item.id"
                            class="flex items-start gap-2 mb-2 last:mb-0"
                        >
                            <a-textarea
                                v-model="item.text"
                                :auto-size="{ minRows: 1, maxRows: 4 }"
                                :placeholder="t('batch.textPlaceholder')"
                                class="flex-grow min-w-0"
                            />
                            <!-- The slot always exists: adding the second script
                                 must not shrink the fields above it. -->
                            <div class="w-7 flex-shrink-0">
                                <a-tooltip
                                    v-if="textList.length > 1"
                                    :content="t('common.delete')"
                                    mini
                                >
                                    <a-button
                                        size="small"
                                        type="text"
                                        status="danger"
                                        class="mt-0.5"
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
                </div>
                <div class="mb-3 flex items-center gap-2">
                    <span class="w-24 flex-shrink-0"></span>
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
                    <span
                        class="w-24 flex-shrink-0 pt-2 text-gray-500 dark:text-gray-400 whitespace-nowrap"
                        >{{ t("batch.textsLabel") }}</span
                    >
                    <a-textarea
                        v-model="singleText"
                        :auto-size="{ minRows: 2, maxRows: 6 }"
                        :placeholder="t('batch.textPlaceholder')"
                        class="flex-grow min-w-0"
                    />
                </div>
            </template>

            <div v-if="param.length" class="flex gap-2 mb-3">
                <span class="w-24 flex-shrink-0"></span>
                <!-- Two columns: the model's params fill the control column
                     instead of leaving an empty third slot. -->
                <ParamForm
                    ref="paramForm"
                    :param="param"
                    class="flex-grow min-w-0 lg:!grid-cols-2"
                />
            </div>

            <div class="mt-3 flex items-center gap-3">
                <a-button
                    type="primary"
                    :loading="submitting"
                    :disabled="!canSubmit"
                    @click="doSubmit"
                >
                    {{ t("batch.submit") }}
                </a-button>
                <span v-if="canSubmit" class="text-gray-400 text-sm">
                    {{ t("batch.willGenerate", { count: previewCount }) }}
                </span>
                <span v-else class="text-gray-400 text-sm">
                    {{ submitHint }}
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
                <TaskCard
                    v-for="r in expanded[g.groupId]"
                    :key="r.id"
                    class="mb-3"
                    plain
                    :record="r"
                >
                    <div class="flex gap-1 flex-wrap">
                        <ServerNameVersion :record="r" />
                        <VideoGenFormViewBody :data="r.modelConfig" />
                    </div>
                    <div
                        v-if="r.modelConfig?.soundGenerate"
                        class="flex gap-1 flex-wrap"
                    >
                        <SoundGenerateFormViewBody
                            :data="r.modelConfig.soundGenerate"
                        />
                    </div>
                    <div class="flex">
                        <div class="flex-grow min-w-0">
                            <div
                                v-if="r.modelConfig?.text"
                                class="bg-gray-100 dark:bg-white/5 rounded-lg p-2 mb-2"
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
                                class="p-1 rounded-lg bg-gray-100 dark:bg-white/5"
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
                    <template #actions>
                        <TaskDownloadAction :record="r" />
                        <TaskDeleteAction
                            :record="r"
                            @update="reloadGroup(g.groupId)"
                        />
                        <TaskCancelAction :record="r" />
                    </template>
                </TaskCard>
            </div>
        </div>
    </div>
</template>
