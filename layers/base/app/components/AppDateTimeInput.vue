<script setup lang="ts">
// Date and time: AppDateInput with a time box beside it. The model is YYYY-MM-DDTHH:MM, as <input type="datetime-local">,
// and stays empty until both are filled.
defineOptions({ inheritAttrs: false })
const model = defineModel<string | null>({ default: '' })
const props = defineProps<{ clearable?: boolean; disabled?: boolean; min?: string; max?: string }>()
const attrs = useAttrs()
const date = ref('')
const time = ref('')

watch(model, (v) => {
    const [d = '', t = ''] = (v ?? '').split('T')
    // Empty because only one half is filled: keep that half.
    if (!v && !!date.value !== !!time.value) return
    date.value = d
    time.value = t.slice(0, 5)
}, { immediate: true })

function set(d: string, t: string) {
    date.value = d
    time.value = d ? t : ''
    const next = date.value && time.value ? `${date.value}T${time.value}` : ''
    if (next !== (model.value ?? '')) model.value = next
}
</script>

<template>
    <div class="flex gap-2" :class="attrs.class ?? 'w-full'">
        <AppDateInput :model-value="date" :clearable="props.clearable" :disabled="props.disabled" :min="props.min" :max="props.max" class="min-w-0 flex-1" @update:model-value="(v) => set(v ?? '', time)" />
        <UInput :model-value="time" type="time" :disabled="props.disabled" aria-label="Time" class="w-32 shrink-0" @update:model-value="(v) => set(date, String(v ?? ''))" />
    </div>
</template>
