<script setup lang="ts">
/**
 * TaskCardRow — one labelled row inside TaskCard.
 * Left: short muted label (same width for every row of every task card).
 * Right: the page specific content.
 */
</script>

<template>
    <div class="flex gap-3 items-start">
        <div
            class="w-20 flex-shrink-0 pt-0.5 text-xs leading-5 text-gray-500 dark:text-gray-400"
        >
            <slot name="label" />
        </div>
        <div class="flex-grow min-w-0 text-sm">
            <slot />
        </div>
    </div>
</template>
