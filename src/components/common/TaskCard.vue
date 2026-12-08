<script setup lang="ts">
/**
 * TaskCard — shared lightweight shell for every task list entry.
 *
 * Owns: outer boundary, title row (checkbox + inline title + duration + status),
 * row container and the footer (id / createdAt + action buttons).
 * Page-specific content goes into the default slot (TaskCardRow children),
 * page-specific buttons go into the `actions` slot.
 */
import TaskBizStatus from "./TaskBizStatus.vue";
import TaskDuration from "../Server/TaskDuration.vue";
import TaskTitleField from "../Server/TaskTitleField.vue";

const props = defineProps<{
    record: any;
    // dialog / batch previews: no check box, no inline rename
    dialog?: boolean;
    // read-only title (batch groups): no check box, no inline rename
    plain?: boolean;
}>();
</script>

<template>
    <div class="task-card" :class="record?._check ? 'task-card-checked' : ''">
        <!--
            The title absorbs all shrinking (`flex-1`), while duration / status
            keep their size as one tail group. Before, duration and status were
            separate shrinkable items: on a narrow card they were squeezed below
            their content width and the nowrap badge painted outside the card.
        -->
        <div class="flex flex-wrap items-center gap-2 min-w-0">
            <a-checkbox
                v-if="!dialog && !plain"
                v-model="record['_check']"
                class="flex-shrink-0"
            />
            <div class="flex-1 min-w-0 text-sm font-medium">
                <div v-if="plain" class="truncate">{{ record.title }}</div>
                <TaskTitleField
                    v-else
                    :record="record"
                    :disabled="dialog"
                    @title-click="record['_check'] = !record['_check']"
                    @update="(v) => (record.title = v)"
                />
            </div>
            <div
                class="flex flex-wrap items-center justify-end gap-2 flex-shrink-0 ml-auto max-w-full"
            >
                <TaskDuration
                    v-if="record.startTime"
                    :start="record.startTime"
                    :end="record.endTime"
                />
                <slot name="status-extra" />
                <TaskBizStatus
                    :status="record.status"
                    :status-msg="record.statusMsg"
                />
            </div>
        </div>
        <div v-if="$slots.default" class="mt-2 space-y-2">
            <slot />
        </div>
        <div
            class="mt-2.5 pt-2 flex items-center gap-2 border-t border-gray-100 dark:border-gray-700/60"
        >
            <div
                class="flex items-center gap-2 text-xs text-gray-400 flex-grow min-w-0"
            >
                <span v-if="record.id" class="tabular-nums flex-shrink-0"
                    >#{{ record.id }}</span
                >
                <span v-if="record.createdAt" class="truncate flex-shrink-0">
                    <timeago :datetime="record.createdAt * 1000" />
                </span>
            </div>
            <div class="flex items-center flex-shrink-0">
                <slot name="actions" />
            </div>
        </div>
    </div>
</template>
