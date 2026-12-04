<script setup lang="ts">
import type { IncidentDraft } from '~/components/IncidentFields.vue'

// New incident report (user, 4 Dec 2026): the bus and what happened, with photos and videos. The report is saved
// first (POST /bus/incidents), then each file is uploaded on its own with a progress bar (POST …/{uuid}/media), so a
// failed upload never loses the report: the report page can add it again. Permission: bus.incidents.write.
useHead({ title: 'New Incident Report' })

const api = useApi()
const upload = useUpload()
const toast = useToast()
const { slug } = useWorkspace()
const { resolveTo } = useOpsShell()
const options = useBusOptions()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

const limits = ref({ image_mb: 15, video_mb: 200, files: 20 })
const categories = ref<{ value: string; label: string }[]>([])
onMounted(async () => {
    options.load('operators')
    try {
        const o = (await api.get<{ data: { categories: { value: string; label: string }[]; limits: typeof limits.value } }>(path('/bus/incidents/options'))).data
        categories.value = o.categories
        limits.value = o.limits
    } catch {
        categories.value = []
    }
})

/** Now, in Malaysia time, for the datetime-local input. */
function nowLocal(): string {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((x) => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}
const draft = ref<IncidentDraft>({ occurred_at: nowLocal(), plate_no: '', company_id: undefined, driver_name: '', category: '', location: '', description: '' })
const errors = ref<Record<string, string[]>>({})
const fieldError = (f: string) => errors.value[f]?.[0] ?? null

// ---------------------------------------------------------------- files picked
interface Picked { file: File; preview: string; kind: 'image' | 'video'; progress: number; error: string | null; done: boolean }
const picked = ref<Picked[]>([])
function tooBig(f: File): string | null {
    const mb = f.size / 1024 / 1024
    if (f.type.startsWith('video/') && mb > limits.value.video_mb) return `Videos can be up to ${limits.value.video_mb} MB`
    if (f.type.startsWith('image/') && mb > limits.value.image_mb) return `Photos can be up to ${limits.value.image_mb} MB`
    if (!f.type.startsWith('video/') && !f.type.startsWith('image/')) return 'Only photos and videos'
    return null
}
function pick(e: Event) {
    const input = e.target as HTMLInputElement
    for (const file of Array.from(input.files ?? [])) {
        if (picked.value.length >= limits.value.files) {
            toast.add({ title: `Up to ${limits.value.files} photos and videos per report`, color: 'warning' })
            break
        }
        picked.value.push({ file, preview: URL.createObjectURL(file), kind: file.type.startsWith('video/') ? 'video' : 'image', progress: 0, error: tooBig(file), done: false })
    }
    input.value = ''
}
function unpick(i: number) {
    URL.revokeObjectURL(picked.value[i]!.preview)
    picked.value.splice(i, 1)
}
onBeforeUnmount(() => picked.value.forEach((p) => URL.revokeObjectURL(p.preview)))
const sizeText = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

// ---------------------------------------------------------------- save
const saving = ref(false)
const formError = ref<string | null>(null)
async function save() {
    if (picked.value.some((p) => p.error)) {
        formError.value = 'Remove the files marked in red first.'
        return
    }
    saving.value = true
    errors.value = {}
    formError.value = null
    let uuid = ''
    try {
        const d = draft.value
        uuid = (await api.post<{ data: { uuid: string } }>(path('/bus/incidents'), {
            occurred_at: d.occurred_at.replace('T', ' '), plate_no: d.plate_no, company_id: d.company_id ? Number(d.company_id) : null,
            driver_name: d.driver_name || null, category: d.category, location: d.location || null, description: d.description,
        })).data.uuid
    } catch (e) {
        const p = toProblem(e) as { detail?: string; title?: string; errors?: Record<string, string[]> } | null
        errors.value = p?.errors ?? {}
        formError.value = p?.errors ? 'Check the fields marked below.' : (p?.detail ?? p?.title ?? 'The report could not be saved.')
        saving.value = false
        return
    }
    // The report exists: upload the files one by one.
    let failed = 0
    for (const p of picked.value) {
        const form = new FormData()
        form.append('files[]', p.file)
        try {
            await upload.post(path(`/bus/incidents/${uuid}/media`), form, (pct) => { p.progress = pct })
            p.done = true
            p.progress = 100
        } catch (e) {
            const prob = toProblem(e) as { detail?: string; errors?: Record<string, string[]> } | null
            p.error = Object.values(prob?.errors ?? {})[0]?.[0] ?? prob?.detail ?? 'Upload failed'
            failed++
        }
    }
    saving.value = false
    if (failed) {
        toast.add({ title: 'Report saved', description: `${failed} file(s) did not upload. Add them again on the report.`, color: 'warning' })
    } else {
        toast.add({ title: 'Incident report saved', color: 'success' })
    }
    await navigateTo(resolveTo(`/incidents/${uuid}`))
}
</script>

<template>
    <div class="mx-auto max-w-4xl">
        <OpsBreadcrumb title="New Incident Report" />
        <form class="space-y-6" @submit.prevent="save">
            <div class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-5">
                <h3 class="mb-4 text-base font-medium text-highlighted">The bus and what happened</h3>
                <UAlert v-if="formError" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :description="formError" />
                <IncidentFields v-model="draft" :categories="categories" :operators="options.operators.value" :field-error="fieldError" />
            </div>

            <div class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-5">
                <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 class="text-base font-medium text-highlighted">Photos and videos</h3>
                        <p class="text-sm text-muted">Photos up to {{ limits.image_mb }} MB, videos up to {{ limits.video_mb }} MB, {{ limits.files }} files at most.</p>
                    </div>
                    <label class="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary/90">
                        <UIcon name="i-bx-image-plus" class="size-5" />
                        Add photos or videos
                        <input type="file" class="hidden" accept="image/*,video/*" multiple :disabled="saving" @change="pick">
                    </label>
                </div>
                <p v-if="!picked.length" class="rounded-lg border border-dashed border-(--ops-border) p-6 text-center text-sm text-muted">
                    No files yet. On a phone or tablet the button opens the camera too.
                </p>
                <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    <div v-for="(p, i) in picked" :key="p.preview" class="overflow-hidden rounded-lg border" :class="p.error ? 'border-error' : 'border-(--ops-border)'">
                        <div class="relative aspect-video bg-black">
                            <img v-if="p.kind === 'image'" :src="p.preview" alt="" class="size-full object-contain">
                            <video v-else :src="p.preview" class="size-full object-contain" muted preload="metadata" />
                            <button v-if="!saving && !p.done" type="button" class="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black" aria-label="Remove" @click="unpick(i)">
                                <UIcon name="i-bx-trash" class="size-4" />
                            </button>
                        </div>
                        <div class="space-y-1 p-2 text-xs">
                            <p class="truncate" :title="p.file.name">{{ p.file.name }}</p>
                            <p class="text-muted">{{ p.kind === 'video' ? 'Video' : 'Photo' }} · {{ sizeText(p.file.size) }}</p>
                            <UProgress v-if="saving && !p.error" :model-value="p.progress" size="xs" />
                            <p v-if="p.error" class="text-error">{{ p.error }}</p>
                        </div>
                    </div>
                </div>
            </div>

            <div class="flex justify-end gap-2">
                <UButton label="Cancel" color="neutral" variant="ghost" :to="resolveTo('/incidents')" :disabled="saving" />
                <UButton type="submit" label="Save Report" icon="i-bx-check" :loading="saving" />
            </div>
        </form>
    </div>
</template>
