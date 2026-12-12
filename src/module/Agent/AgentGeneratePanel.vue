<script setup lang="ts">
import { computed, nextTick, onUnmounted, reactive, ref, watch } from "vue";
import { t } from "../../lang";
import { Dialog } from "../../lib/dialog";
import { StorageUtil } from "../../lib/storage";
import ModelSelector from "../Model/ModelSelector.vue";
import { useModelStore } from "../Model/store/model";
import AgentParts from "./AgentParts.vue";
import {
    AGENT_MODEL_KEY,
    buildAgentProvider,
    firstEnabledModel,
    isUsableAgentModel,
    savedAgentModel,
} from "./agentProvider";
import {
    buildDisplayMessages,
    buildLiveParts,
    stripCodeFence,
    type AgentDisplayImage,
    type AgentDisplayMessage,
    type AgentDisplayPart,
} from "./types";

const props = withDefaults(
    defineProps<{
        modelValue: boolean;
        biz: string;
        title?: string;
        promptDefault?: string;
        systemPrompt?: string;
        formItems?: Array<{ name: string; label: string; type?: string }>;
        contextValue?: string;
        placeholder?: string;
    }>(),
    {
        title: "",
        promptDefault: "",
        systemPrompt: "",
        formItems: () => [],
        contextValue: "",
        placeholder: t("agentGen.placeholder"),
    },
);

const emit = defineEmits<{
    (e: "update:modelValue", value: boolean): void;
    (e: "result", value: string): void;
}>();

type SessionItem = {
    id: string;
    title: string;
    created?: number;
    updated?: number;
};

const messages = ref<AgentDisplayMessage[]>([]);
const liveMessage = ref<AgentDisplayMessage | null>(null);
const sessions = ref<SessionItem[]>([]);
const activeSessionId = ref("");
const inputText = ref("");
const images = ref<AgentDisplayImage[]>([]);
const loading = ref(false);
const sessionLoading = ref(false);
const lastApplied = ref("");
const currentClientId = ref("");
const selectedModel = ref(savedAgentModel());
const listRef = ref<HTMLDivElement | null>(null);
const bottomAnchor = ref<HTMLDivElement | null>(null);
const activeUnsubscribe = ref<(() => void) | null>(null);
let appliedTimer: ReturnType<typeof setTimeout> | null = null;

const IMAGE_MAX = 3;
const IMAGE_MAX_EDGE = 1280;
const IMAGE_MAX_BYTES = 1.5 * 1024 * 1024;
let imageProcessing = 0;

const modelStore = useModelStore();

const activeSessionValue = computed({
    get: () => activeSessionId.value || undefined,
    set: (value: string | undefined) => {
        if (!value || value === activeSessionId.value) return;
        void selectSession(value);
    },
});

const hasModel = computed(() => {
    const [providerId, modelId] = (selectedModel.value || "|").split("|");
    return Boolean(providerId && modelId);
});

const canSend = computed(
    () =>
        Boolean(inputText.value.trim() || images.value.length) &&
        hasModel.value &&
        !loading.value,
);

/** The selected model record, used for the image/vision warning. */
const selectedModelCaps = computed(() => {
    const [providerId, modelId] = (selectedModel.value || "|").split("|");
    if (!providerId || !modelId) return undefined;
    const provider = modelStore.providers.find(
        (item) => item.id === providerId,
    );
    return provider?.data.models.find((item) => item.id === modelId)?.caps;
});

const modelLacksVision = computed(
    () => images.value.length > 0 && selectedModelCaps.value?.vision === false,
);

/** Tool calling is required, so hide models explicitly marked without it. */
const agentModelFilter = (model: { caps?: { tools?: boolean } }) =>
    model.caps?.tools !== false;

const runningModelName = computed(() => {
    const [providerId, modelId] = (selectedModel.value || "|").split("|");
    if (!providerId || !modelId) return "";
    return modelId;
});

const hasTextPart = (parts: AgentDisplayPart[]) =>
    parts.some(
        (part) => part.type === "text" && String(part.text || "").trim(),
    );

const timeText = (value?: number) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const now = new Date();
    const sameDay =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate();
    const hm = `${String(date.getHours()).padStart(2, "0")}:${String(
        date.getMinutes(),
    ).padStart(2, "0")}`;
    if (sameDay) return hm;
    return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate(),
    ).padStart(2, "0")} ${hm}`;
};

/** Bytes of the decoded payload of a data URL (base64 is 4 chars per 3 bytes). */
const dataUrlBytes = (url: string) => {
    const comma = url.indexOf(",");
    const body = comma >= 0 ? url.slice(comma + 1) : url;
    return Math.ceil((body.length * 3) / 4);
};

/** Shrink to the given longest edge and re-encode as JPEG; keeps the request small. */
const compressImage = (
    dataUrl: string,
    maxEdge = IMAGE_MAX_EDGE,
): Promise<string> =>
    new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
            const scale = Math.min(
                1,
                maxEdge / Math.max(image.width, image.height),
            );
            const width = Math.max(1, Math.round(image.width * scale));
            const height = Math.max(1, Math.round(image.height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
                reject(new Error("canvas unavailable"));
                return;
            }
            // Screenshots are opaque; a transparent PNG would turn black in JPEG.
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(image, 0, 0, width, height);
            resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        image.onerror = () => reject(new Error("image load failed"));
        image.src = dataUrl;
    });

const readImageFile = (file: File) =>
    new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });

const mimeOf = (name: string) => {
    const ext = name.split(".").pop()?.toLowerCase() || "";
    if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
    if (ext === "webp") return "image/webp";
    if (ext === "gif") return "image/gif";
    return "image/png";
};

const addImageDataUrl = async (raw: string, name?: string) => {
    if (!raw) return false;
    if (images.value.length + imageProcessing >= IMAGE_MAX) {
        Dialog.tipError(t("agentGen.imageMax", { count: IMAGE_MAX }));
        return false;
    }
    imageProcessing++;
    try {
        const url = await compressImage(raw);
        if (dataUrlBytes(url) > IMAGE_MAX_BYTES) {
            Dialog.tipError(t("agentGen.imageTooLarge"));
            return false;
        }
        images.value.push({
            key: `img_${Date.now()}_${images.value.length}`,
            url,
            name:
                String(name || "").trim() ||
                `image-${images.value.length + 1}.jpg`,
        });
        return true;
    } catch {
        Dialog.tipError(t("agentGen.imageFailed"));
        return false;
    } finally {
        imageProcessing--;
    }
};

const pickImages = async () => {
    const picked = await $mapi.file.openFile({
        filters: [
            {
                name: t("agentGen.imageFilter"),
                extensions: ["png", "jpg", "jpeg", "webp", "gif"],
            },
        ],
        properties: ["multiSelections"],
    });
    const paths: string[] = Array.isArray(picked)
        ? picked
        : picked
          ? [picked]
          : [];
    for (const path of paths) {
        if (images.value.length >= IMAGE_MAX) {
            Dialog.tipError(t("agentGen.imageMax", { count: IMAGE_MAX }));
            return;
        }
        try {
            const buffer = await $mapi.file.readBuffer(path);
            const bytes =
                buffer instanceof Uint8Array
                    ? buffer
                    : new Uint8Array(buffer?.data || buffer || []);
            const name = String(path).split(/[\\/]/).pop() || "image.png";
            const file = new File([bytes as BlobPart], name, {
                type: mimeOf(name),
            });
            await addImageDataUrl(await readImageFile(file), name);
        } catch {
            Dialog.tipError(t("agentGen.imageFailed"));
        }
    }
};

const pasteFromClipboard = async () => {
    const url = await $mapi.app.getClipboardImage();
    if (!url) {
        Dialog.tipError(t("agentGen.noClipboardImage"));
        return;
    }
    await addImageDataUrl(String(url));
};

const onPaste = async (event: ClipboardEvent) => {
    const files: File[] = [];
    for (const item of Array.from(event.clipboardData?.items || [])) {
        if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
        const file = item.getAsFile();
        if (file) files.push(file);
    }
    if (files.length === 0) return;
    event.preventDefault();
    for (const file of files) {
        await addImageDataUrl(await readImageFile(file), file.name);
    }
};

const removeImage = (index: number) => {
    images.value.splice(index, 1);
};

watch(selectedModel, (value) => {
    if (value) StorageUtil.set(AGENT_MODEL_KEY, value);
});

watch(
    () => props.modelValue,
    (visible) => {
        if (!visible) return;
        if (!isUsableAgentModel(selectedModel.value)) {
            const sceneModel = StorageUtil.get(
                `ModelGenerator.${props.biz}`,
                "",
            );
            selectedModel.value = isUsableAgentModel(sceneModel)
                ? sceneModel
                : firstEnabledModel(agentModelFilter);
        }
        void openPanel();
    },
);

const close = () => {
    if (loading.value) {
        Dialog.tipWarning(t("agentGen.generating"));
        return;
    }
    emit("update:modelValue", false);
};

const scrollToBottom = () => {
    void nextTick(() => {
        bottomAnchor.value?.scrollIntoView({ block: "end" });
    });
};

const sessionLabel = (item: SessionItem) =>
    item.title || t("agentGen.newSession");

const loadSessions = async () => {
    const ret = await $mapi.opencodeAgent.sessionList({
        businessId: props.biz,
    });
    sessions.value = (ret?.sessions || [])
        .map((item) => ({
            id: item.id,
            title: item.title || "",
            created: item.created,
            updated: item.updated,
        }))
        .sort((a, b) => Number(b.updated || 0) - Number(a.updated || 0));
};

const loadContext = async (opencodeSessionId: string) => {
    if (!opencodeSessionId) {
        messages.value = [];
        return;
    }
    sessionLoading.value = true;
    try {
        const ret = await $mapi.opencodeAgent.sessionContext({
            opencodeSessionId,
        });
        messages.value = buildDisplayMessages(ret?.messages || []);
        scrollToBottom();
    } finally {
        sessionLoading.value = false;
    }
};

const selectSession = async (opencodeSessionId: string) => {
    if (loading.value) return;
    activeSessionId.value = opencodeSessionId;
    await loadContext(opencodeSessionId);
};

const openPanel = async () => {
    try {
        await loadSessions();
        if (activeSessionId.value) {
            const exists = sessions.value.some(
                (item) => item.id === activeSessionId.value,
            );
            if (!exists) activeSessionId.value = "";
        }
        if (!activeSessionId.value && sessions.value.length > 0) {
            await selectSession(sessions.value[0].id);
        } else if (activeSessionId.value) {
            await loadContext(activeSessionId.value);
        }
        scrollToBottom();
    } catch (error: any) {
        Dialog.tipError(
            `${t("agentGen.loadFailed")}: ${error?.message || error}`,
        );
    }
};

const newSession = () => {
    if (loading.value) return;
    activeSessionId.value = "";
    messages.value = [];
    lastApplied.value = "";
    inputText.value = "";
    images.value = [];
    Dialog.tipSuccess(t("agentGen.newSessionHint"));
    scrollToBottom();
};

const deleteSession = async () => {
    if (!activeSessionId.value || loading.value) return;
    const confirmed = await Dialog.confirmAction(
        t("agentGen.deleteConfirm"),
        t("agentGen.delete"),
    );
    if (!confirmed) return;
    const removed = await $mapi.opencodeAgent.sessionRemove({
        opencodeSessionId: activeSessionId.value,
    });
    if (!removed?.removed) {
        Dialog.tipError(t("agentGen.deleteFailed"));
        return;
    }
    activeSessionId.value = "";
    messages.value = [];
    lastApplied.value = "";
    await loadSessions();
    if (sessions.value.length > 0) {
        await selectSession(sessions.value[0].id);
    }
};

const applyText = (raw: string, toast = true) => {
    const text = stripCodeFence(raw);
    if (!text) return;
    lastApplied.value = text;
    emit("result", text);
    if (toast) Dialog.tipSuccess(t("agentGen.applySuccess"));
    if (appliedTimer) clearTimeout(appliedTimer);
    appliedTimer = setTimeout(() => {
        lastApplied.value = "";
    }, 4000);
};

const stop = async () => {
    if (!currentClientId.value) return;
    await $mapi.opencodeAgent
        .interrupt({ clientId: currentClientId.value })
        .catch(() => {});
};

const send = async () => {
    const text = inputText.value.trim();
    const sentImages = images.value.map((image) => image.url);
    if ((!text && sentImages.length === 0) || loading.value) return;
    if (!hasModel.value) {
        Dialog.tipError(t("agentGen.noModel"));
        return;
    }
    const [providerId, modelId] = selectedModel.value.split("|");
    const { provider } = buildAgentProvider(providerId, modelId);
    if (!provider.apiHost && !provider.apiUrl) {
        Dialog.tipError(t("agentGen.noModel"));
        return;
    }

    const startedAt = Date.now();
    messages.value.push({
        id: `local-user-${startedAt}`,
        role: "user",
        content: text,
        parts: [],
        images: images.value.map((image) => ({ ...image })),
        createdAt: startedAt,
    });
    inputText.value = "";
    images.value = [];
    lastApplied.value = "";
    const live = reactive<AgentDisplayMessage>({
        id: `live-${startedAt}`,
        role: "assistant",
        content: "",
        parts: [],
        createdAt: startedAt,
    });
    liveMessage.value = live;
    const clientId = `agent_${startedAt}_${Math.random().toString(36).slice(2, 8)}`;
    currentClientId.value = clientId;
    const unsubscribe = $mapi.opencodeAgent.onProgress((data) => {
        if (!data || data.clientId !== clientId) return;
        live.parts = buildLiveParts(data.messages || []);
        live.content = live.parts
            .filter((part) => part.type === "text")
            .map((part) => (part as { text: string }).text)
            .join("\n");
        scrollToBottom();
    });
    activeUnsubscribe.value = unsubscribe;

    loading.value = true;
    scrollToBottom();
    try {
        const result = await $mapi.opencodeAgent.generate({
            provider,
            text,
            images: sentImages,
            businessId: props.biz,
            sceneTitle: props.title,
            promptDefault: props.promptDefault,
            systemPrompt: props.systemPrompt,
            currentValue: props.contextValue,
            formItems: props.formItems,
            opencodeSessionId: activeSessionId.value,
            clientId,
            timeoutMs: 3600000,
        });
        if (result.opencodeSessionId) {
            activeSessionId.value = result.opencodeSessionId;
        }
        await loadSessions();
        if (result.opencodeSessionId) {
            await loadContext(result.opencodeSessionId);
        }
        const reply = String(result.message || "").trim();
        // Only the explicit tool result is safe to auto-apply. A prose reply may
        // be an explanation or a question and must not overwrite the user's draft.
        if (result.appliedText) {
            applyText(result.appliedText, false);
        }
        if (!result.ok && !result.appliedText) {
            Dialog.tipError(reply || t("agentGen.failed"));
        }
    } catch (error: any) {
        Dialog.tipError(`${t("agentGen.failed")}: ${error?.message || error}`);
    } finally {
        unsubscribe();
        if (activeUnsubscribe.value === unsubscribe) {
            activeUnsubscribe.value = null;
        }
        currentClientId.value = "";
        liveMessage.value = null;
        loading.value = false;
        scrollToBottom();
    }
};

onUnmounted(() => {
    activeUnsubscribe.value?.();
    activeUnsubscribe.value = null;
    if (appliedTimer) {
        clearTimeout(appliedTimer);
        appliedTimer = null;
    }
});

const onComposerKeydown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void send();
};

const canApplyMessage = (item: AgentDisplayMessage) => {
    if (
        item.parts.some(
            (part) =>
                part.type === "tool" &&
                part.name === "apply_copywriting" &&
                String(part.input?.text || "").trim(),
        )
    ) {
        return true;
    }
    // A turn that called apply_copywriting already has the copy in the tool call.
    if (
        item.parts.some(
            (part) => part.type === "tool" && part.name === "apply_copywriting",
        )
    ) {
        return false;
    }
    // Other tool turns can still end with a plain-text draft; short replies are
    // usually confirmations or follow-up questions, not copy.
    return String(item.content || "").trim().length >= 20;
};

const applyMessage = (item: AgentDisplayMessage) => {
    let text = item.content;
    for (const part of item.parts) {
        if (part.type === "tool" && part.name === "apply_copywriting") {
            const value = String(part.input?.text || "").trim();
            if (value) {
                text = value;
                break;
            }
        }
    }
    if (!text) {
        Dialog.tipWarning(t("agentGen.noContent"));
        return;
    }
    applyText(text);
};
</script>

<template>
    <a-modal
        :visible="modelValue"
        :width="'min(920px, 96vw)'"
        :closable="false"
        :footer="false"
        :mask-closable="false"
        :esc-to-close="false"
        :align-center="true"
        unmount-on-close
        modal-class="agent-gen-modal"
        @cancel="close"
    >
        <template #title>
            <div class="flex w-full items-center gap-2 pr-1">
                <icon-robot class="text-lg text-[var(--color-primary)]" />
                <span class="shrink-0 font-semibold">{{
                    t("agentGen.title")
                }}</span>
                <span
                    v-if="props.title"
                    class="max-w-[8rem] truncate rounded bg-black/5 px-1.5 py-0.5 text-[11px] text-gray-500 dark:bg-white/10 dark:text-gray-300"
                    >{{ props.title }}</span
                >
                <div class="ml-auto flex items-center gap-1">
                    <a-select
                        v-model="activeSessionValue"
                        size="small"
                        class="w-44"
                        data-testid="agent-gen-session-select"
                        :placeholder="t('agentGen.session')"
                        :loading="sessionLoading"
                        :disabled="loading"
                    >
                        <a-option
                            v-for="item in sessions"
                            :key="item.id"
                            :value="item.id"
                        >
                            {{ sessionLabel(item) }}
                        </a-option>
                    </a-select>
                    <a-tooltip :content="t('agentGen.newSession')">
                        <a-button
                            size="small"
                            data-testid="agent-gen-new-session"
                            :disabled="loading"
                            @click="newSession"
                        >
                            <template #icon>
                                <icon-plus />
                            </template>
                        </a-button>
                    </a-tooltip>
                    <a-tooltip
                        v-if="activeSessionId"
                        :content="t('agentGen.deleteSession')"
                    >
                        <a-button
                            size="small"
                            status="danger"
                            data-testid="agent-gen-delete-session"
                            :disabled="loading"
                            @click="deleteSession"
                        >
                            <template #icon>
                                <icon-delete />
                            </template>
                        </a-button>
                    </a-tooltip>
                    <a-button
                        size="small"
                        type="text"
                        data-testid="agent-gen-close"
                        @click="close"
                    >
                        <template #icon>
                            <icon-close />
                        </template>
                    </a-button>
                </div>
            </div>
        </template>

        <div
            class="agent-panel flex flex-col bg-gray-50 dark:bg-gray-900"
            data-testid="agent-gen-panel"
        >
            <div
                ref="listRef"
                class="agent-messages flex-1 overflow-y-auto px-5 pb-4 pt-5"
            >
                <div
                    v-if="messages.length === 0 && !liveMessage"
                    class="flex h-full flex-col items-center justify-center px-6 text-center select-none"
                >
                    <i-mdi-robot-outline
                        class="mb-3 h-12 w-12 text-gray-300 dark:text-gray-600"
                    />
                    <div
                        class="text-base font-semibold text-gray-700 dark:text-gray-100"
                    >
                        {{ t("agentGen.emptyTitle") }}
                    </div>
                    <div
                        class="mt-1 max-w-md text-xs leading-5 text-gray-500 dark:text-gray-400"
                    >
                        {{ t("agentGen.emptyHint") }}
                    </div>
                </div>

                <div v-else class="mx-auto w-full max-w-[44rem] space-y-4">
                    <div v-for="item in messages" :key="item.id">
                        <div
                            v-if="item.role === 'user'"
                            class="border-l-2 border-[var(--color-primary)] pl-6"
                        >
                            <div class="mb-1 text-[11px] text-gray-400">
                                {{ t("agentGen.you") }}
                                <span
                                    v-if="item.createdAt"
                                    class="ml-1.5 tabular-nums"
                                    >{{ timeText(item.createdAt) }}</span
                                >
                            </div>
                            <div
                                v-if="item.images?.length"
                                class="mb-1.5 flex flex-wrap gap-1.5"
                            >
                                <img
                                    v-for="image in item.images"
                                    :key="image.key"
                                    :src="image.url"
                                    :alt="image.name"
                                    :title="image.name"
                                    class="h-16 w-16 rounded-lg border border-black/5 object-cover dark:border-white/10"
                                />
                            </div>
                            <div
                                v-if="item.content"
                                class="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-800 dark:text-gray-100"
                            >
                                {{ item.content }}
                            </div>
                        </div>
                        <div v-else>
                            <AgentParts
                                v-if="item.parts.length"
                                :parts="item.parts"
                            />
                            <div
                                v-if="!hasTextPart(item.parts) && item.content"
                                class="whitespace-pre-wrap pl-[26px] pr-2 text-sm leading-relaxed text-gray-800 dark:text-gray-100"
                            >
                                {{ item.content }}
                            </div>
                            <div
                                v-if="canApplyMessage(item)"
                                class="mt-1 flex justify-end opacity-70 transition-opacity hover:opacity-100"
                            >
                                <a-button
                                    size="mini"
                                    type="text"
                                    data-testid="agent-gen-apply"
                                    @click="applyMessage(item)"
                                >
                                    <template #icon>
                                        <i-mdi-content-save />
                                    </template>
                                    {{ t("agentGen.apply") }}
                                </a-button>
                            </div>
                        </div>
                    </div>

                    <div v-if="liveMessage">
                        <AgentParts
                            v-if="liveMessage.parts.length"
                            :parts="liveMessage.parts"
                        />
                        <div
                            v-if="
                                !hasTextPart(liveMessage.parts) &&
                                liveMessage.content
                            "
                            class="whitespace-pre-wrap pl-[26px] pr-2 text-sm leading-relaxed text-gray-800 dark:text-gray-100"
                        >
                            {{ liveMessage.content }}
                        </div>
                        <div
                            class="mt-1 flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500"
                        >
                            <icon-loading class="animate-spin" />
                            {{ t("agentGen.thinking") }}
                            <span v-if="runningModelName" class="truncate"
                                >· {{ runningModelName }}</span
                            >
                        </div>
                    </div>
                </div>
                <div ref="bottomAnchor"></div>
            </div>

            <div class="shrink-0 px-4 pb-4 pt-2">
                <div class="mx-auto w-full max-w-[44rem]">
                    <div
                        v-if="lastApplied"
                        class="mb-2 flex items-center gap-1 rounded-lg bg-green-50 px-2 py-1 text-xs text-green-700 dark:bg-green-900/30 dark:text-green-300"
                    >
                        <icon-check-circle />
                        {{ t("agentGen.applied") }}
                    </div>
                    <div
                        class="agent-composer rounded-2xl border border-gray-200 bg-white px-3 pb-2.5 pt-3 shadow-sm transition-colors focus-within:border-[var(--color-primary)] dark:border-gray-700 dark:bg-gray-800"
                        @paste="onPaste"
                    >
                        <div
                            v-if="images.length"
                            class="mb-2 flex flex-wrap gap-2"
                            data-testid="agent-gen-images"
                        >
                            <div
                                v-for="(image, index) in images"
                                :key="image.key"
                                class="inline-flex h-7 max-w-[14rem] items-center gap-1.5 rounded-lg border border-gray-200 bg-white pl-2 pr-1 text-xs text-gray-700 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
                                data-testid="agent-gen-image-chip"
                            >
                                <i-mdi-image
                                    class="h-3.5 w-3.5 shrink-0 text-emerald-500"
                                    aria-hidden="true"
                                />
                                <span class="min-w-0 truncate">{{
                                    image.name
                                }}</span>
                                <button
                                    type="button"
                                    class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] dark:hover:bg-gray-700 dark:hover:text-gray-200"
                                    :aria-label="t('agentGen.removeImage')"
                                    :title="t('agentGen.removeImage')"
                                    data-testid="agent-gen-image-remove"
                                    @click="removeImage(index)"
                                >
                                    <i-mdi-close
                                        class="h-3 w-3"
                                        aria-hidden="true"
                                    />
                                </button>
                            </div>
                            <span
                                class="self-center text-[11px] tabular-nums text-gray-500 dark:text-gray-400"
                            >
                                {{ images.length }}/{{ IMAGE_MAX }}
                            </span>
                        </div>
                        <a-textarea
                            v-model="inputText"
                            data-testid="agent-gen-composer"
                            class="agent-composer-input"
                            :auto-size="{ minRows: 2, maxRows: 6 }"
                            :placeholder="props.placeholder"
                            :disabled="loading"
                            @keydown="onComposerKeydown"
                        />
                        <div class="mt-1.5 flex items-center gap-2">
                            <a-dropdown trigger="click" position="tl">
                                <button
                                    type="button"
                                    class="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 text-gray-600 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                                    :aria-label="t('agentGen.addImage')"
                                    :title="t('agentGen.addImage')"
                                    data-testid="agent-gen-add-image"
                                >
                                    <i-mdi-plus
                                        class="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                </button>
                                <template #content>
                                    <a-doption @click="pickImages">
                                        <template #icon>
                                            <i-mdi-image-plus />
                                        </template>
                                        {{ t("agentGen.pickImage") }}
                                    </a-doption>
                                    <a-doption @click="pasteFromClipboard">
                                        <template #icon>
                                            <i-mdi-clipboard-text-outline />
                                        </template>
                                        {{ t("agentGen.pasteImage") }}
                                    </a-doption>
                                </template>
                            </a-dropdown>
                            <span
                                v-if="modelLacksVision"
                                class="min-w-0 truncate text-[11px] text-amber-600 dark:text-amber-400"
                                data-testid="agent-gen-no-vision"
                            >
                                {{ t("agentGen.noVision") }}
                            </span>
                            <span
                                v-else
                                class="min-w-0 truncate text-[11px] text-gray-400 dark:text-gray-500"
                            >
                                {{ t("agentGen.applyHint") }}
                            </span>
                            <div
                                class="ml-auto flex shrink-0 items-center gap-2"
                            >
                                <ModelSelector
                                    v-model="selectedModel"
                                    class="agent-model"
                                    :filter="agentModelFilter"
                                />
                                <button
                                    v-if="loading"
                                    type="button"
                                    class="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] dark:bg-gray-100 dark:text-gray-900"
                                    data-testid="agent-gen-stop"
                                    :aria-label="t('agentGen.stop')"
                                    :title="t('agentGen.stop')"
                                    @click="stop"
                                >
                                    <i-mdi-stop class="h-3.5 w-3.5" />
                                </button>
                                <button
                                    v-else
                                    type="button"
                                    class="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-primary)] text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400 dark:disabled:bg-gray-700 dark:disabled:text-gray-500"
                                    data-testid="agent-gen-send"
                                    :disabled="!canSend"
                                    :aria-label="t('agentGen.send')"
                                    :title="t('agentGen.send')"
                                    @click="send"
                                >
                                    <i-mdi-arrow-up class="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </a-modal>
</template>

<style scoped>
.agent-panel {
    height: min(72vh, 720px);
    min-height: 420px;
}

@media (max-width: 640px) {
    .agent-panel {
        height: 78vh;
        min-height: 360px;
    }
}

.agent-messages {
    min-height: 0;
}

.agent-model :deep(.arco-select-view) {
    min-width: 170px;
}

.agent-composer-input {
    border: none !important;
    background: transparent !important;
    padding: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
}

.agent-composer-input :deep(.arco-textarea) {
    padding: 2px 2px 6px !important;
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    resize: none;
    font-size: 14px;
    line-height: 1.6;
}
</style>

<style>
/* Modal content is teleported to body, so these rules cannot be scoped. */
.agent-gen-modal {
    border-radius: 14px;
    overflow: hidden;
}

.agent-gen-modal .arco-modal-header {
    height: auto;
    min-height: 48px;
    padding: 12px 16px;
}

.agent-gen-modal .arco-modal-body {
    padding: 0;
    overflow: hidden;
}
</style>
