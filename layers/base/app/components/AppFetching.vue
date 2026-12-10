<script setup lang="ts">
// What a list, table or page shows while its data is still coming: a spinning circle and "Fetching data…", never
// an empty-list message such as "No data" (user, 10 Dec 2026: "For loading data, don't show no data, show fetching
// data ... Or put a loading circle"). `inline` sits in a line of text; otherwise it is centred with some room.
const props = withDefaults(defineProps<{ label?: string; inline?: boolean }>(), { label: 'Fetching data…', inline: false })
</script>

<template>
    <span v-if="props.inline" class="inline-flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400" role="status">
        <UIcon name="i-bx-loader-lines" class="size-4 animate-spin" />{{ props.label }}
    </span>
    <div v-else class="flex items-center justify-center gap-2 py-6 text-sm text-gray-500 dark:text-gray-400" role="status">
        <UIcon name="i-bx-loader-lines" class="size-5 animate-spin" />{{ props.label }}
    </div>
</template>
