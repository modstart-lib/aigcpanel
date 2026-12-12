<script setup lang="ts">
import { computed, ref } from "vue";
import { t } from "../../lang";
import type { AgentDisplayPart } from "./types";

const props = defineProps<{
    parts: AgentDisplayPart[];
}>();

type ToolPart = Extract<AgentDisplayPart, { type: "tool" }>;
type TextPart = Extract<AgentDisplayPart, { type: "text" }>;
type Block =
    | { kind: "text"; key: string; part: TextPart }
    | { kind: "tools"; key: string; parts: ToolPart[] };

const TOOL_LABELS: Record<string, string> = {
    apply_copywriting: "agentGen.tool.apply",
    get_copywriting_context: "agentGen.tool.context",
    read: "agentGen.tool.read",
    glob: "agentGen.tool.glob",
    grep: "agentGen.tool.grep",
    webfetch: "agentGen.tool.webfetch",
    websearch: "agentGen.tool.websearch",
};

const expanded = ref<Record<string, boolean>>({});
const toggle = (key: string) => {
    expanded.value = { ...expanded.value, [key]: !expanded.value[key] };
};

const blocks = computed<Block[]>(() => {
    const result: Block[] = [];
    for (const part of props.parts) {
        if (part.type === "reasoning") continue;
        if (part.type === "tool") {
            const last = result[result.length - 1];
            if (last?.kind === "tools") {
                last.parts.push(part);
            } else {
                result.push({
                    kind: "tools",
                    key: `tools-${part.key}`,
                    parts: [part],
                });
            }
        } else {
            result.push({ kind: "text", key: part.key, part });
        }
    }
    return result;
});

const toolLabel = (name: string) =>
    TOOL_LABELS[name] ? t(TOOL_LABELS[name]) : name;

const isFailure = (status: string) => status === "error" || status === "failed";
const isRunning = (status: string) =>
    status === "running" || status === "streaming";
const isCompleted = (status: string) => status === "completed";

const failedCount = (parts: ToolPart[]) =>
    parts.filter((part) => isFailure(part.status)).length;
const runningCount = (parts: ToolPart[]) =>
    parts.filter((part) => isRunning(part.status)).length;

const groupState = (parts: ToolPart[]) => {
    if (failedCount(parts)) return "error";
    if (runningCount(parts)) return "running";
    return "completed";
};

const groupDotClass = (parts: ToolPart[]) => {
    const state = groupState(parts);
    if (state === "error") return "bg-red-600";
    if (state === "running") return "bg-blue-600";
    return "bg-emerald-600";
};

const statusText = (status: string) => {
    if (isFailure(status)) return t("agentGen.failed");
    if (isRunning(status)) return t("agentGen.running");
    return t("agentGen.completed");
};

const formatDuration = (ms?: number) => {
    if (!ms || ms < 0) return "";
    return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
};

const firstLine = (text: string) => (text || "").split("\n")[0].slice(0, 100);

const toolSummary = (part: ToolPart) => {
    const input = part.input || {};
    if (part.name === "get_copywriting_context") {
        const output = String(part.output || "").trim();
        if (output) {
            try {
                const context = JSON.parse(output);
                const scene = String(
                    context.scene || context.businessId || "",
                ).trim();
                if (scene) return scene;
            } catch {
                // Fall through to the generic label for non-JSON output.
            }
            const line = firstLine(output);
            if (line && line !== "{") return line;
        }
        return t("agentGen.tool.context");
    }
    if (part.name === "apply_copywriting") {
        const value = String(input.text || "").trim();
        return value
            ? `text=${value.length > 60 ? `${value.slice(0, 60)}…` : value}`
            : t("agentGen.tool.apply");
    }
    for (const key of ["text", "path", "pattern", "query", "url", "glob"]) {
        const value = input[key];
        if (value !== undefined && value !== null && `${value}` !== "") {
            const text = String(value);
            return `${key}=${text.length > 60 ? `${text.slice(0, 60)}…` : text}`;
        }
    }
    if (part.output) return firstLine(part.output);
    return "";
};

const isKeyValueSummary = (summary: string) => /^[a-z_]+=/.test(summary);

const inputEntries = (part: ToolPart) =>
    Object.keys(part.input || {})
        .filter(
            (key) =>
                part.input[key] !== undefined &&
                part.input[key] !== null &&
                `${part.input[key]}` !== "",
        )
        .map((key) => ({ key, value: String(part.input[key]) }));
</script>

<template>
    <div class="space-y-1.5 select-text">
        <template v-for="block in blocks" :key="block.key">
            <div v-if="block.kind === 'tools'">
                <div
                    class="flex items-center gap-1.5 pb-0.5 pl-[26px] pr-2 text-[11px] text-gray-400"
                >
                    <span
                        class="h-1.5 w-1.5 rounded-full"
                        :class="groupDotClass(block.parts)"
                    ></span>
                    <span>{{ t("agentGen.process") }}</span>
                    <span>·</span>
                    <span>{{
                        t("agentGen.steps", { count: block.parts.length })
                    }}</span>
                    <span
                        v-if="failedCount(block.parts)"
                        class="text-red-600 dark:text-red-400"
                    >
                        · {{ t("agentGen.failed") }}
                    </span>
                    <span
                        v-else-if="runningCount(block.parts)"
                        class="text-blue-600 dark:text-blue-400"
                    >
                        · {{ t("agentGen.running") }}
                    </span>
                    <span v-else class="text-emerald-600 dark:text-emerald-400">
                        · {{ t("agentGen.completed") }}
                    </span>
                </div>
                <div v-for="part in block.parts" :key="part.key">
                    <button
                        type="button"
                        class="group flex w-full flex-wrap items-center gap-1.5 rounded-md py-1.5 pl-1.5 pr-2 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                        :class="
                            isFailure(part.status)
                                ? 'bg-red-50/70 hover:bg-red-50 dark:bg-red-900/20 dark:hover:bg-red-900/30'
                                : 'hover:bg-gray-100/70 dark:hover:bg-gray-800/60'
                        "
                        :aria-expanded="!!expanded[part.key]"
                        @click="toggle(part.key)"
                    >
                        <span class="relative h-3.5 w-3.5 shrink-0">
                            <span
                                class="absolute inset-0 transition-opacity"
                                :class="
                                    expanded[part.key]
                                        ? 'opacity-0'
                                        : 'group-hover:opacity-0 group-focus-visible:opacity-0'
                                "
                            >
                                <i-mdi-content-save-check-outline
                                    v-if="part.name === 'apply_copywriting'"
                                    class="h-3.5 w-3.5"
                                    :class="
                                        isFailure(part.status)
                                            ? 'text-red-500'
                                            : 'text-gray-400'
                                    "
                                    aria-hidden="true"
                                />
                                <i-mdi-text-box-search-outline
                                    v-else-if="
                                        part.name === 'get_copywriting_context'
                                    "
                                    class="h-3.5 w-3.5"
                                    :class="
                                        isFailure(part.status)
                                            ? 'text-red-500'
                                            : 'text-gray-400'
                                    "
                                    aria-hidden="true"
                                />
                                <i-mdi-file-document-outline
                                    v-else-if="part.name === 'read'"
                                    class="h-3.5 w-3.5"
                                    :class="
                                        isFailure(part.status)
                                            ? 'text-red-500'
                                            : 'text-gray-400'
                                    "
                                    aria-hidden="true"
                                />
                                <i-mdi-folder-search-outline
                                    v-else-if="part.name === 'glob'"
                                    class="h-3.5 w-3.5"
                                    :class="
                                        isFailure(part.status)
                                            ? 'text-red-500'
                                            : 'text-gray-400'
                                    "
                                    aria-hidden="true"
                                />
                                <i-mdi-magnify
                                    v-else-if="
                                        part.name === 'grep' ||
                                        part.name === 'websearch'
                                    "
                                    class="h-3.5 w-3.5"
                                    :class="
                                        isFailure(part.status)
                                            ? 'text-red-500'
                                            : 'text-gray-400'
                                    "
                                    aria-hidden="true"
                                />
                                <i-mdi-web
                                    v-else-if="part.name === 'webfetch'"
                                    class="h-3.5 w-3.5"
                                    :class="
                                        isFailure(part.status)
                                            ? 'text-red-500'
                                            : 'text-gray-400'
                                    "
                                    aria-hidden="true"
                                />
                                <i-mdi-wrench
                                    v-else
                                    class="h-3.5 w-3.5"
                                    :class="
                                        isFailure(part.status)
                                            ? 'text-red-500'
                                            : 'text-gray-400'
                                    "
                                    aria-hidden="true"
                                />
                            </span>
                            <i-mdi-chevron-right
                                class="absolute inset-0 h-3.5 w-3.5 text-gray-400 transition-all"
                                :class="
                                    expanded[part.key]
                                        ? 'rotate-90 opacity-100'
                                        : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                                "
                                aria-hidden="true"
                            />
                        </span>
                        <span
                            class="w-[4.5rem] shrink-0 truncate font-medium"
                            :class="
                                isFailure(part.status)
                                    ? 'text-red-700 dark:text-red-300'
                                    : 'text-gray-700 dark:text-gray-200'
                            "
                        >
                            {{ toolLabel(part.name) }}
                        </span>
                        <span class="flex w-10 shrink-0 items-center">
                            <span
                                v-if="isRunning(part.status)"
                                class="rounded bg-blue-50 px-1 text-[10px] text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
                            >
                                {{ t("agentGen.running") }}
                            </span>
                            <span
                                v-else-if="isFailure(part.status)"
                                class="rounded bg-red-100 px-1 text-[10px] text-red-600 dark:bg-red-900/40 dark:text-red-300"
                            >
                                {{ t("agentGen.failed") }}
                            </span>
                            <i-mdi-check
                                v-else-if="isCompleted(part.status)"
                                class="h-3 w-3 text-emerald-500"
                                :aria-label="t('agentGen.completed')"
                            />
                        </span>
                        <span
                            v-if="toolSummary(part)"
                            class="min-w-0 flex-1 truncate max-md:order-last max-md:min-w-full max-md:pl-[1.25rem]"
                            :class="[
                                isFailure(part.status)
                                    ? 'text-red-600 dark:text-red-300'
                                    : 'text-gray-500 dark:text-gray-300',
                                isKeyValueSummary(toolSummary(part))
                                    ? 'font-mono'
                                    : '',
                            ]"
                            :title="toolSummary(part)"
                        >
                            {{ toolSummary(part) }}
                        </span>
                        <span v-else class="flex-1"></span>
                        <span
                            class="w-12 shrink-0 text-right text-[11px] tabular-nums text-gray-400 dark:text-gray-300 max-md:hidden"
                        >
                            {{ formatDuration(part.durationMs) }}
                        </span>
                    </button>
                    <div
                        v-if="expanded[part.key]"
                        class="mb-2 ml-[26px] mr-2 overflow-hidden rounded-md border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/60"
                    >
                        <div
                            class="flex items-center gap-2 border-b border-gray-200/70 px-3 py-1.5 text-[11px] text-gray-500 dark:border-gray-700/60"
                        >
                            <span
                                class="font-medium text-gray-700 dark:text-gray-200"
                                >{{ toolLabel(part.name) }}</span
                            >
                            <span>{{ statusText(part.status) }}</span>
                            <span v-if="part.durationMs">{{
                                formatDuration(part.durationMs)
                            }}</span>
                            <span class="flex-1"></span>
                            <button
                                type="button"
                                class="rounded text-gray-400 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] dark:hover:text-gray-200"
                                @click="toggle(part.key)"
                            >
                                {{ t("agentGen.collapse") }}
                            </button>
                        </div>
                        <div class="space-y-1.5 px-3 py-2 text-xs">
                            <div class="text-gray-500">
                                <span class="text-gray-400">{{
                                    t("agentGen.toolLabel")
                                }}</span
                                >{{ toolLabel(part.name) }}
                                <span class="text-gray-400"
                                    >（{{ part.name }}）</span
                                >
                            </div>
                            <div
                                v-if="inputEntries(part).length"
                                class="break-words text-gray-500"
                            >
                                <span class="text-gray-400">{{
                                    t("agentGen.toolParams")
                                }}</span>
                                <span
                                    v-for="entry in inputEntries(part)"
                                    :key="entry.key"
                                    class="mr-2 inline-block"
                                >
                                    {{ entry.key }}={{
                                        entry.value.length > 80
                                            ? `${entry.value.slice(0, 80)}…`
                                            : entry.value
                                    }}
                                </span>
                            </div>
                            <div>
                                <div class="mb-0.5 text-gray-400">
                                    {{ t("agentGen.toolResult") }}
                                </div>
                                <pre
                                    v-if="part.output"
                                    class="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded border border-gray-200 bg-white p-2 text-gray-500 dark:border-gray-700 dark:bg-gray-900"
                                    >{{ part.output }}</pre>
                                <div v-else class="text-gray-400">
                                    {{ t("agentGen.toolNoOutput") }}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <div
                v-else
                class="whitespace-pre-wrap pl-[26px] pr-2 text-sm leading-relaxed text-gray-800 dark:text-gray-100"
            >
                {{ block.part.text }}
            </div>
        </template>
    </div>
</template>
