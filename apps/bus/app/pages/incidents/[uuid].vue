<script setup lang="ts">
import { emptyIncidentDraft, incidentPayload, type IncidentDraft } from '~/components/IncidentFields.vue'

// One incident report (user, 4 Dec 2026): the bus and what happened, its photos and videos (each opens full size;
// links work for 30 minutes, so the page reloads them when reopened), the status and action taken, and other reports
// on the same bus. Edit, add or remove photos and videos, delete. GET/PATCH/DELETE /bus/incidents/{uuid},
// POST …/media, DELETE …/media/{id}. Permission: bus.incidents.read / write / delete.

interface Media { id: number; kind: 'image' | 'video'; mime: string; original_name: string | null; size_bytes: number; url: string }
interface Incident {
    uuid: string
    reference: string
    occurred_at: string
    plate_no: string
    company_id: number | null
    company: string | null
    category: string
    category_label: string
    location: string | null
    driver_name: string | null
    description: string
    status: 'open' | 'under_review' | 'closed'
    action_taken: string | null
    reported_to: string | null
    police_report_date: string | null
    police_report_no: string | null
    reporter_name: string | null
    reporter_position: string | null
    reporter_ic: string | null
    reporter_phone: string | null
    registered_bus: boolean
    reported_by_name: string | null
    created_at: string
    updated_at: string
    media: Media[]
    same_bus: { uuid: string; reference: string; occurred_at: string; category_label: string; status: string }[]
}

const route = useRoute()
const api = useApi()
const upload = useUpload()
const toast = useToast()
const { slug } = useWorkspace()
const { resolveTo } = useOpsShell()
const { can } = useMe()
const options = useBusOptions()
const uuid = computed(() => String(route.params.uuid ?? ''))
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const canWrite = computed(() => can('bus.incidents.write'))
const canDelete = computed(() => can('bus.incidents.delete'))

const incident = ref<Incident | null>(null)
const error = ref<string | null>(null)
const categories = ref<{ value: string; label: string }[]>([])
const limits = ref({ image_mb: 15, video_mb: 200, files: 20 })
useHead({ title: () => incident.value?.reference ?? 'Incident Report' })

async function load() {
    try {
        incident.value = (await api.get<{ data: Incident }>(path(`/bus/incidents/${uuid.value}`))).data
        error.value = null
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load the report.'
    }
}
onMounted(async () => {
    await load()
    options.load('operators')
    try {
        const o = (await api.get<{ data: { categories: { value: string; label: string }[]; limits: typeof limits.value } }>(path('/bus/incidents/options'))).data
        categories.value = o.categories
        limits.value = o.limits
    } catch {
        categories.value = []
    }
})
watch(uuid, load)

const STATUS = { open: ['Open', 'error'], under_review: ['Under review', 'warning'], closed: ['Closed', 'success'] } as const
const statusOf = (s: string) => STATUS[s as keyof typeof STATUS] ?? [s, 'neutral']
const sizeText = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

// ---------------------------------------------------------------- status and action taken
const statusDraft = ref<'open' | 'under_review' | 'closed'>('open')
const actionDraft = ref('')
watch(incident, (i) => {
    if (!i) return
    statusDraft.value = i.status
    actionDraft.value = i.action_taken ?? ''
}, { immediate: true })
const savingStatus = ref(false)
async function saveStatus() {
    savingStatus.value = true
    try {
        incident.value = (await api.patch<{ data: Incident }>(path(`/bus/incidents/${uuid.value}`), { status: statusDraft.value, action_taken: actionDraft.value || null })).data
        toast.add({ title: 'Status saved', color: 'success' })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Not saved', color: 'error' })
    } finally {
        savingStatus.value = false
    }
}

// ---------------------------------------------------------------- edit
const editOpen = ref(false)
const draft = ref<IncidentDraft>(emptyIncidentDraft())
const editErrors = ref<Record<string, string[]>>({})
const editError = ref<string | null>(null)
const savingEdit = ref(false)
function toLocal(iso: string): string {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}
function openEdit() {
    const i = incident.value!
    draft.value = {
        occurred_at: toLocal(i.occurred_at), plate_no: i.plate_no, company_id: i.company_id ? String(i.company_id) : undefined,
        driver_name: i.driver_name ?? '', category: i.category, location: i.location ?? '', description: i.description,
        reported_to: i.reported_to ?? '', police_report_date: i.police_report_date ?? '', police_report_no: i.police_report_no ?? '',
        reporter_name: i.reporter_name ?? i.reported_by_name ?? '', reporter_position: i.reporter_position ?? '', reporter_ic: i.reporter_ic ?? '',
        reporter_phone: i.reporter_phone ?? '',
    }
    editErrors.value = {}
    editError.value = null
    editOpen.value = true
}
async function saveEdit() {
    savingEdit.value = true
    editErrors.value = {}
    editError.value = null
    try {
        incident.value = (await api.patch<{ data: Incident }>(path(`/bus/incidents/${uuid.value}`), incidentPayload(draft.value))).data
        editOpen.value = false
        toast.add({ title: 'Report saved', color: 'success' })
    } catch (e) {
        const p = toProblem(e) as { detail?: string; errors?: Record<string, string[]> } | null
        editErrors.value = p?.errors ?? {}
        editError.value = p?.errors ? 'Check the fields marked below.' : (p?.detail ?? 'Not saved')
    } finally {
        savingEdit.value = false
    }
}

// ---------------------------------------------------------------- photos and videos
const uploading = ref<{ name: string; progress: number }[]>([])
async function addFiles(e: Event) {
    const input = e.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    input.value = ''
    const room = limits.value.files - (incident.value?.media.length ?? 0)
    if (files.length > room) toast.add({ title: `Only ${Math.max(room, 0)} more file(s) fit on this report`, color: 'warning' })
    let failed = 0
    for (const file of files.slice(0, Math.max(room, 0))) {
        const row = reactive({ name: file.name, progress: 0 })
        uploading.value.push(row)
        const form = new FormData()
        form.append('files[]', file)
        try {
            const res = await upload.post<{ data: Incident }>(path(`/bus/incidents/${uuid.value}/media`), form, (pct) => { row.progress = pct })
            incident.value = res.data
        } catch (err) {
            const p = toProblem(err) as { detail?: string; errors?: Record<string, string[]> } | null
            toast.add({ title: `${file.name} not uploaded`, description: Object.values(p?.errors ?? {})[0]?.[0] ?? p?.detail ?? undefined, color: 'error' })
            failed++
        } finally {
            uploading.value = uploading.value.filter((u) => u !== row)
        }
    }
    if (files.length && !failed) toast.add({ title: 'Evidence added', color: 'success' })
}
async function removeMedia(m: Media) {
    if (!confirm(`Remove ${m.original_name ?? 'this file'} from the report? The file is deleted.`)) return
    try {
        incident.value = (await api.del<{ data: Incident }>(path(`/bus/incidents/${uuid.value}/media/${m.id}`))).data
        toast.add({ title: 'File removed', color: 'success' })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Not removed', color: 'error' })
    }
}
// Full-size viewer; the links last 30 minutes, so reload them before opening an old page's file.
const viewing = ref<Media | null>(null)
const loadedAt = ref(Date.now())
watch(incident, () => { loadedAt.value = Date.now() })
async function view(m: Media) {
    if (Date.now() - loadedAt.value > 25 * 60 * 1000) {
        await load()
        viewing.value = incident.value?.media.find((x) => x.id === m.id) ?? null
        return
    }
    viewing.value = m
}

// ---------------------------------------------------------------- delete
async function removeReport() {
    if (!incident.value || !confirm(`Delete report ${incident.value.reference}? It is kept in the audit log.`)) return
    try {
        await api.del(path(`/bus/incidents/${uuid.value}`))
        toast.add({ title: `Report ${incident.value.reference} deleted`, color: 'success' })
        await navigateTo(resolveTo('/incidents'))
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Not deleted', color: 'error' })
    }
}

// ---------------------------------------------------------------- print (the Transportation Hub incident report form)
const printing = ref(false)
async function printForm() {
    printing.value = true
    await nextTick()
    window.print()
    printing.value = false
}
const dmy = (ymd: string | null) => (ymd ? ymd.slice(0, 10).split('-').reverse().join('/') : '-')

const card = 'rounded-xl border border-(--ops-border) bg-(--ops-card) p-5'
</script>

<template>
    <div>
        <OpsBreadcrumb :title="incident?.reference ?? 'Incident Report'" />
        <UAlert v-if="error" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />

        <template v-if="incident">
            <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div class="flex flex-wrap items-center gap-3">
                    <h2 class="text-xl font-semibold text-highlighted">{{ incident.reference }}</h2>
                    <UBadge :label="statusOf(incident.status)[0]" :color="statusOf(incident.status)[1]" variant="soft" size="lg" />
                    <span class="font-mono text-lg font-semibold">{{ incident.plate_no }}</span>
                </div>
                <div class="flex flex-wrap gap-2">
                    <UButton label="Print form" icon="i-bx-printer" color="neutral" variant="outline" @click="printForm" />
                    <UButton v-if="canWrite" label="Edit" icon="i-bx-edit" color="success" variant="soft" @click="openEdit" />
                    <UButton v-if="canDelete" label="Delete" icon="i-bx-trash" color="error" variant="ghost" @click="removeReport" />
                    <UButton label="All reports" icon="i-bx-arrow-left-stroke" color="neutral" variant="ghost" :to="resolveTo('/incidents')" />
                </div>
            </div>

            <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div class="space-y-6 lg:col-span-8">
                    <div :class="card">
                        <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div><dt class="text-sm text-muted">When</dt><dd class="font-medium">{{ formatDateTime(incident.occurred_at) }}</dd></div>
                            <div><dt class="text-sm text-muted">What happened</dt><dd class="font-medium">{{ incident.category_label }}</dd></div>
                            <div>
                                <dt class="text-sm text-muted">Bus</dt>
                                <dd class="font-medium">
                                    <span class="font-mono">{{ incident.plate_no }}</span>
                                    <span v-if="!incident.registered_bus" class="ml-2 text-xs text-warning">not a registered bus</span>
                                </dd>
                            </div>
                            <div><dt class="text-sm text-muted">Operator</dt><dd class="font-medium">{{ incident.company ?? '-' }}</dd></div>
                            <div><dt class="text-sm text-muted">Driver</dt><dd class="font-medium">{{ incident.driver_name ?? '-' }}</dd></div>
                            <div><dt class="text-sm text-muted">Location</dt><dd class="font-medium">{{ incident.location ?? '-' }}</dd></div>
                            <div class="sm:col-span-2"><dt class="text-sm text-muted">Details of incident</dt><dd class="whitespace-pre-line">{{ incident.description }}</dd></div>
                            <div><dt class="text-sm text-muted">Keyed in by</dt><dd>{{ incident.reported_by_name ?? '-' }} · {{ formatDateTime(incident.created_at) }}</dd></div>
                        </dl>
                    </div>

                    <div :class="card">
                        <h3 class="mb-4 text-base font-medium text-highlighted">Reporting</h3>
                        <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div><dt class="text-sm text-muted">Incident reported to</dt><dd class="font-medium">{{ incident.reported_to ?? '-' }}</dd></div>
                            <div><dt class="text-sm text-muted">Police report</dt><dd class="font-medium">{{ incident.police_report_no ? `${incident.police_report_no} · ${dmy(incident.police_report_date)}` : (incident.police_report_date ? dmy(incident.police_report_date) : 'None') }}</dd></div>
                            <div><dt class="text-sm text-muted">Reported by</dt><dd class="font-medium">{{ incident.reporter_name ?? '-' }}{{ incident.reporter_position ? ` (${incident.reporter_position})` : '' }}</dd></div>
                            <div><dt class="text-sm text-muted">IC number · phone</dt><dd class="font-medium">{{ incident.reporter_ic ?? '-' }} · {{ incident.reporter_phone ?? '-' }}</dd></div>
                        </dl>
                    </div>

                    <div :class="card">
                        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 class="text-base font-medium text-highlighted">Photos and videos</h3>
                                <p class="text-sm text-muted">{{ incident.media.length }} of {{ limits.files }} · photos up to {{ limits.image_mb }} MB, videos up to {{ limits.video_mb }} MB</p>
                            </div>
                            <label v-if="canWrite && incident.media.length < limits.files" class="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary/90">
                                <UIcon name="i-bx-image-plus" class="size-5" />
                                Add photos or videos
                                <input type="file" class="hidden" accept="image/*,video/*" multiple @change="addFiles">
                            </label>
                        </div>
                        <div v-for="u in uploading" :key="u.name" class="mb-3 text-sm">
                            <p class="mb-1 truncate">Uploading {{ u.name }}… {{ u.progress }}%</p>
                            <UProgress :model-value="u.progress" size="sm" />
                        </div>
                        <p v-if="!incident.media.length && !uploading.length" class="rounded-lg border border-dashed border-(--ops-border) p-6 text-center text-sm text-muted">No photos or videos yet.</p>
                        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                            <div v-for="m in incident.media" :key="m.id" class="group overflow-hidden rounded-lg border border-(--ops-border)">
                                <button type="button" class="relative block aspect-video w-full bg-black" :aria-label="`Open ${m.original_name ?? 'file'}`" @click="view(m)">
                                    <img v-if="m.kind === 'image'" :src="m.url" alt="" class="size-full object-contain" loading="lazy">
                                    <template v-else>
                                        <video :src="m.url" class="size-full object-contain" muted preload="metadata" />
                                        <span class="absolute inset-0 flex items-center justify-center">
                                            <span class="rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white">▶ Video</span>
                                        </span>
                                    </template>
                                </button>
                                <div class="flex items-center justify-between gap-2 p-2 text-xs">
                                    <span class="min-w-0">
                                        <span class="block truncate" :title="m.original_name ?? ''">{{ m.original_name ?? (m.kind === 'video' ? 'Video' : 'Photo') }}</span>
                                        <span class="text-muted">{{ sizeText(m.size_bytes) }}</span>
                                    </span>
                                    <UButton v-if="canDelete" icon="i-bx-trash" color="error" variant="ghost" size="xs" aria-label="Remove" @click="removeMedia(m)" />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="space-y-6 lg:col-span-4">
                    <div :class="card">
                        <h3 class="mb-4 text-base font-medium text-highlighted">Status</h3>
                        <div class="space-y-3">
                            <USelect
                                v-model="statusDraft"
                                :items="[{ label: 'Open', value: 'open' }, { label: 'Under review', value: 'under_review' }, { label: 'Closed', value: 'closed' }]"
                                :disabled="!canWrite"
                                class="w-full"
                            />
                            <UTextarea v-model="actionDraft" :rows="3" placeholder="Action taken: warning, fine, reported to APAD…" :disabled="!canWrite" class="w-full" />
                            <UButton v-if="canWrite" label="Save status" block :loading="savingStatus" @click="saveStatus" />
                        </div>
                    </div>

                    <div :class="card">
                        <h3 class="mb-1 text-base font-medium text-highlighted">Other reports on {{ incident.plate_no }}</h3>
                        <p v-if="!incident.same_bus.length" class="text-sm text-muted">None.</p>
                        <ul v-else class="mt-3 space-y-2">
                            <li v-for="o in incident.same_bus" :key="o.uuid">
                                <NuxtLink :to="resolveTo(`/incidents/${o.uuid}`)" class="flex items-center justify-between gap-2 rounded-lg p-2 text-sm hover:bg-elevated">
                                    <span>
                                        <span class="block font-medium">{{ o.reference }} · {{ o.category_label }}</span>
                                        <span class="text-muted">{{ formatDateTime(o.occurred_at) }}</span>
                                    </span>
                                    <UBadge :label="statusOf(o.status)[0]" :color="statusOf(o.status)[1]" variant="soft" size="sm" />
                                </NuxtLink>
                            </li>
                        </ul>
                    </div>
                </div>
            </div>
        </template>
        <AppFetching v-else-if="!error" />
        <IncidentReportPrint v-if="incident && printing" :incident="incident" />

        <UModal v-model:open="editOpen" title="Edit Incident Report" :ui="{ content: 'sm:max-w-3xl' }">
            <template #body>
                <form class="space-y-4" @submit.prevent="saveEdit">
                    <UAlert v-if="editError" color="error" variant="soft" icon="i-bx-alert-circle" :description="editError" />
                    <IncidentFields v-model="draft" :categories="categories" :operators="options.operators.value" :field-error="(f: string) => editErrors[f]?.[0] ?? null" />
                    <div class="flex justify-end gap-2">
                        <UButton label="Cancel" color="neutral" variant="ghost" @click="editOpen = false" />
                        <UButton type="submit" label="Save Report" :loading="savingEdit" />
                    </div>
                </form>
            </template>
        </UModal>

        <UModal :open="!!viewing" :title="viewing?.original_name ?? 'Evidence'" :ui="{ content: 'sm:max-w-5xl' }" @update:open="(v: boolean) => { if (!v) viewing = null }">
            <template #body>
                <div v-if="viewing" class="flex justify-center bg-black">
                    <img v-if="viewing.kind === 'image'" :src="viewing.url" alt="" class="max-h-[75vh] object-contain">
                    <video v-else :src="viewing.url" class="max-h-[75vh] w-full" controls autoplay playsinline />
                </div>
                <div v-if="viewing" class="mt-3 flex justify-end">
                    <UButton label="Open in a new tab" icon="i-bx-arrow-out-up-right-square" color="neutral" variant="outline" :to="viewing.url" target="_blank" />
                </div>
            </template>
        </UModal>
    </div>
</template>
