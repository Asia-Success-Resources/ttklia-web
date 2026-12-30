<script setup lang="ts">
// A bus company's logo with Change and Remove (user, 18 Dec 2026: "the bus operator companies cannot update their
// logo"). Used on the operator portal dashboard (POST/DELETE /operator-portal/companies/{id}/logo) and on the
// terminal's company page (POST/DELETE /ops/w/{ws}/bus/companies/{id}/logo). JPG, PNG, GIF or WEBP, 2 MB at most.
const props = withDefaults(defineProps<{
    logoUrl: string | null
    endpoint: string
    name?: string
    size?: string
    editable?: boolean
}>(), { name: '', size: 'size-16', editable: true })
const emit = defineEmits<{ updated: [url: string | null] }>()

const api = useApi()
const upload = useUpload()
const toast = useToast()
const input = ref<HTMLInputElement | null>(null)
const busy = ref(false)

async function choose(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0]
    if (input.value) input.value.value = ''
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
        toast.add({ title: 'The logo can be 2 MB at most.', color: 'error' })
        return
    }
    const fd = new FormData()
    fd.append('logo', file)
    busy.value = true
    try {
        const res = await upload.post<{ data: { logo_url: string | null } }>(props.endpoint, fd)
        emit('updated', res?.data?.logo_url ?? null)
        toast.add({ title: 'Logo updated.', color: 'success' })
    } catch (err) {
        const p = toProblem(err)
        toast.add({ title: p?.errors?.logo?.[0] ?? p?.detail ?? 'Unable to upload the logo.', color: 'error' })
    } finally {
        busy.value = false
    }
}

async function remove() {
    busy.value = true
    try {
        await api.del(props.endpoint)
        emit('updated', null)
        toast.add({ title: 'Logo removed.', color: 'success' })
    } catch (err) {
        toast.add({ title: toProblem(err)?.detail ?? 'Unable to remove the logo.', color: 'error' })
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <div class="flex items-center gap-3">
        <img v-if="logoUrl" :src="logoUrl" :alt="name" :class="size" class="rounded-xl border border-(--ops-border) bg-white object-contain">
        <div v-else :class="size" class="flex items-center justify-center rounded-xl bg-primary/10">
            <UIcon name="i-bx-buildings" class="size-1/2 text-primary" />
        </div>
        <div v-if="editable" class="flex flex-col gap-1">
            <input ref="input" type="file" accept="image/png,image/jpeg,image/gif,image/webp" class="hidden" @change="choose">
            <UButton size="xs" variant="outline" icon="i-bx-arrow-out-up-square-half" :loading="busy" :label="logoUrl ? 'Change logo' : 'Upload logo'" @click="input?.click()" />
            <UButton v-if="logoUrl" size="xs" variant="ghost" color="error" icon="i-bx-trash" label="Remove" :disabled="busy" @click="remove" />
        </div>
    </div>
</template>
