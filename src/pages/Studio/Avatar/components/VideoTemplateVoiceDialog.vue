<script setup lang="ts">
import { ref } from "vue";
import { t } from "../../../../lang";
import {
    SoundVoiceService,
    VoiceRecord,
} from "../../../../service/VoiceService";
import {
    VideoTemplateRecord,
    VideoTemplateService,
} from "../../../../service/VideoTemplateService";

const visible = ref(false);
const record = ref<VideoTemplateRecord | null>(null);
const voiceId = ref(0);
const voices = ref<VoiceRecord[]>([]);

const open = async (r: VideoTemplateRecord) => {
    record.value = r;
    voiceId.value = Number(r.info?.voiceId) || 0;
    voices.value = await SoundVoiceService.list();
    visible.value = true;
};

const doSave = async () => {
    if (!record.value?.id) {
        return;
    }
    // voiceId lives in info so no schema migration is needed; other info keys
    // (codec, size, sourceType) must be preserved.
    await VideoTemplateService.update(record.value.id, {
        info: { ...(record.value.info || {}), voiceId: voiceId.value || 0 },
    });
    visible.value = false;
    emit("update");
};

const emit = defineEmits({ update: () => true });

defineExpose({ open });
</script>

<template>
    <a-modal
        v-model:visible="visible"
        :width="'min(520px, 95vw)'"
        title-align="start"
    >
        <template #title>
            {{ t("avatar.voiceBindTitle") }}
        </template>
        <div class="mb-3 text-gray-500 text-sm">
            {{ t("avatar.voiceBindDesc") }}
        </div>
        <a-select
            v-model="voiceId"
            allow-search
            :placeholder="t('soundVoice.select')"
        >
            <a-option :value="0">
                {{ t("avatar.voiceUnbound") }}
            </a-option>
            <a-option v-for="v in voices" :key="v.id" :value="v.id">
                {{ v.title }}
            </a-option>
        </a-select>
        <template #footer>
            <a-button type="primary" @click="doSave">
                {{ t("common.save") }}
            </a-button>
        </template>
    </a-modal>
</template>
