<script setup lang="ts">
import { ref } from "vue";
import { t } from "../../lang";
import AgentGeneratePanel from "./AgentGeneratePanel.vue";

const props = withDefaults(
    defineProps<{
        biz: string;
        sceneTitle?: string;
        promptDefault?: string;
        systemPrompt?: string;
        formItems?: Array<{ name: string; label: string; type?: string }>;
        contextValue?: string;
        placeholder?: string;
    }>(),
    {
        sceneTitle: "",
        promptDefault: "",
        systemPrompt: "",
        formItems: () => [],
        contextValue: "",
        placeholder: t("agentGen.placeholder"),
    },
);

const emit = defineEmits<{
    (e: "result", value: string): void;
}>();

const visible = ref(false);

const open = () => {
    visible.value = true;
};

const onResult = (value: string) => {
    emit("result", value);
};

defineExpose({ open });
</script>

<template>
    <a-tooltip :content="t('agentGen.tooltip')">
        <a-button
            class="agent-gen-button mr-1"
            data-testid="agent-gen-button"
            @click="open"
        >
            <template #icon>
                <icon-robot />
            </template>
            {{ t("agentGen.title") }}
        </a-button>
    </a-tooltip>
    <AgentGeneratePanel
        v-model="visible"
        :biz="props.biz"
        :title="props.sceneTitle"
        :prompt-default="props.promptDefault"
        :system-prompt="props.systemPrompt"
        :form-items="props.formItems"
        :context-value="props.contextValue"
        :placeholder="props.placeholder"
        @result="onResult"
    />
</template>

<style scoped>
.agent-gen-button {
    color: var(--color-primary);
}
</style>
