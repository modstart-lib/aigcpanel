<script setup lang="ts">
import SoundAsrFormView from "../../../pages/Tools/Sound/components/SoundAsrFormView.vue";

const props = defineProps<{
    data: {
        soundAsr?: SoundAsrParamType;
    };
}>();
</script>

<template>
    <SoundAsrFormView :data="props.data.soundAsr" />
</template>
