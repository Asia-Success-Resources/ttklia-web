<script setup lang="ts">
// A fleet report's top card, as the bus reports': the days, the report's own filters (the default slot), Generate, Save as Excel and Print.
const from = defineModel<string>('from', { required: true })
const to = defineModel<string>('to', { required: true })
defineProps<{ note?: string; loading: boolean; ready: boolean; error: string | null }>()
const emit = defineEmits<{ run: []; excel: [] }>()
const print = () => window.print()
</script>

<template>
    <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) print:hidden">
        <div class="flex flex-wrap items-end gap-3 px-4 py-4">
            <UFormField label="Start date"><AppDateInput v-model="from" :max="to" class="w-40" /></UFormField>
            <UFormField label="End date"><AppDateInput v-model="to" :min="from" class="w-40" /></UFormField>
            <slot />
            <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="emit('run')" />
            <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!ready || loading" @click="emit('excel')" />
            <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!ready || loading" @click="print" />
        </div>
        <p v-if="note" class="px-4 pb-4 text-xs text-muted">{{ note }}</p>
        <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
    </div>
</template>
