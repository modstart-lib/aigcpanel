<script setup lang="ts">
import SoundAsrFormView from "../../../pages/Studio/Sound/components/SoundAsrFormView.vue";

const props = defineProps<{
    data: {
        soundAsr?: SoundAsrParamType;
    };
}>();
</script>

<template>
    <SoundAsrFormView :data="props.data.soundAsr" />
</template>
