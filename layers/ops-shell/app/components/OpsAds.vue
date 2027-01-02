<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Ads (table `kiosk_ads`, doc 25 "Kiosk ads and kiosk settings"): full-screen images or MP4 videos on the kiosks' attract
// screen and on the bus terminals' displays of the type "With ads", with plays and touches per day. In a terminal's own app
// the list is that terminal's ads; with `global` (the admin app) it is every terminal's, and those shown everywhere
// (user, 31 Dec 2026). Delete removes a draft that never played; an ad that has played is ended instead.
// Permission: bus.displays.read / write; global.settings_ads.read / write.
const props = defineProps<{ global?: boolean }>()
useHead({ title: 'Ads' })

interface Row extends Record<string, unknown> {
    id: number
    title: string
    media_type: string
    duration_s: number
    priority: number
    show_on: 'both' | 'displays' | 'kiosks'
    starts_at: string
    ends_at: string | null
    status: string
    workspace_code: string | null
    workspace_name: string | null
    media_url: string | null
    advertiser_name: string | null
    plays_total: number
}
/** One screen that shows ads, and what plays on it now (GET …/ads/places). */
interface Place {
    /** A "With ads" display, or a kiosk's "Touch to start" screen (its `code` is the kiosk's name). */
    kind: 'display' | 'kiosk'
    code: string
    name: string
    workspace_name: string
    open: boolean
    ads: { id: number; title: string; media_type: string; media_url: string | null; duration_s: number; everywhere: boolean }[]
}
interface Plays {
    plays: number
    touches: number
    touch_rate_bp: number
    days: { date: string; plays: number; touches: number; kiosks: number }[]
}

const { can } = useMe()
const api = useApi()
const toast = useToast()

const search = ref('')
const { slug } = useWorkspace()
const canWrite = computed(() => can(props.global ? 'global.settings_ads.write' : 'bus.displays.write'))
const list = useApiList<Row>(props.global ? { search, path: '/admin/settings/ads' } : { search, path: '/ads', workspaceScoped: true })
const base = () => (props.global ? '/admin/settings/ads' : api.workspacePath(slug.value ?? '', '/ads'))
const reload = () => Promise.all([list.load(list.pagination.value?.current_page ?? 1), loadPlaces()])

// Where the ads show, screen by screen (user, 1 Jan 2027: "make sure it breaks down by where it's displaying").
const places = ref<Place[] | null>(null)
const placesFailed = ref(false)
async function loadPlaces() {
    try {
        places.value = (await api.get<{ data: Place[] }>(`${base()}/places`)).data
        placesFailed.value = false
    } catch {
        placesFailed.value = true
    }
}
const terminals = computed(() => [...new Set((places.value ?? []).map((p) => p.workspace_name))].map((name) => ({ name, places: places.value!.filter((p) => p.workspace_name === name) })))
const displayUrl = String(useRuntimeConfig().public.displayUrl ?? '').trim().replace(/\/+$/, '') || 'https://display.ttklia.com'
const screenUrl = (code: string) => `${displayUrl}/${encodeURIComponent(code)}`
const SHOW_ON = [
    { label: 'Displays and kiosks', value: 'both' },
    { label: 'Displays only', value: 'displays' },
    { label: 'Kiosks only', value: 'kiosks' },
]
const groups = (list: Place[]) =>
    [
        { kind: 'display', title: 'Displays with ads', places: list.filter((p) => p.kind === 'display') },
        { kind: 'kiosk', title: 'Kiosks, Touch to start screen', places: list.filter((p) => p.kind === 'kiosk') },
    ].filter((g) => g.places.length)
const openLabel = (p: Place) => (p.kind === 'kiosk' ? (p.open ? 'Kiosk is on' : 'Not getting ads: off, or its app is not updated yet') : p.open ? 'Open on a screen now' : 'Not open on any screen')
const placeLabel = (p: Place) => (props.global ? `${p.workspace_name}: ${p.code}` : p.code)
/** Why an ad is on no screen now. */
function notShowing(row: Row) {
    if (row.status !== 'active') return `Nowhere: ${statusLabel(row.status).toLowerCase()}`
    if (Date.parse(row.starts_at) > Date.now()) return `Nowhere until ${formatDate(row.starts_at)}`
    if (row.ends_at && Date.parse(row.ends_at) <= Date.now()) return `Nowhere: ended ${formatDate(row.ends_at)}`
    return 'Nowhere: no screen for it'
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    list.load()
    loadPlaces()
    timer = setInterval(loadPlaces, 30_000)
})
onBeforeUnmount(() => clearInterval(timer))

const workspaces = useApiAll<{ id: number; code: string; name: string }>({ path: '/admin/workspaces' })
onMounted(() => { if (props.global) workspaces.load() })
const workspaceItems = computed(() => [{ label: 'Everywhere', value: undefined }, ...workspaces.rows.value.map((w) => ({ label: `${w.code} · ${w.name}`, value: w.id }))])

// From and Until are whole days in Malaysia: the ad starts at 00:00 and runs to the end of its last day.
const day = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10) : '')
const at = (date: string, time: string) => new Date(`${date}T${time}+08:00`).toISOString()

const editing = ref<Row | null>(null)
const media = ref<File | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({
    title: '',
    workspace_id: undefined as number | undefined,
    duration_s: '',
    priority: '5',
    show_on: 'both',
    starts_at: '',
    ends_at: '',
    status: 'active',
}))
function open(row?: Row) {
    editing.value = row ?? null
    media.value = null
    show(
        row
            ? {
                  title: row.title,
                  duration_s: String(row.duration_s ?? ''),
                  priority: String(row.priority),
                  show_on: row.show_on ?? 'both',
                  starts_at: day(row.starts_at),
                  ends_at: day(row.ends_at),
                  status: row.status,
              }
            : { starts_at: day(new Date().toISOString()) },
    )
}
async function save() {
    const saved = await submit(async (d) => {
        // Multipart for the file; an update goes as POST with _method=PATCH, as PHP reads files only on POST.
        const body = new FormData()
        body.append('title', d.title)
        if (props.global && !editing.value && d.workspace_id) body.append('workspace_id', String(d.workspace_id))
        if (d.duration_s) body.append('duration_s', d.duration_s)
        body.append('priority', d.priority)
        body.append('show_on', d.show_on)
        body.append('starts_at', d.starts_at ? at(d.starts_at, '00:00:00') : '')
        if (d.ends_at) body.append('ends_at', at(d.ends_at, '23:59:59'))
        else if (editing.value) body.append('ends_at', '')
        body.append('status', d.status)
        if (media.value) body.append('media', media.value)
        if (editing.value) {
            body.append('_method', 'PATCH')
            await api.post(`${base()}/${editing.value.id}`, body)
        } else {
            await api.post(base(), body)
        }
    })
    if (saved) {
        toast.add({ title: `${form.data.title} saved`, color: 'success' })
        await reload()
    }
}
async function setStatus(row: Row, status: string) {
    try {
        await api.patch(`${base()}/${row.id}`, { status })
        toast.add({ title: status === 'active' ? `${row.title} is on` : `${row.title} is ${status}`, color: 'success' })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to change it', color: 'error' })
    }
    await reload()
}
async function remove(row: Row) {
    if (!confirm(`Remove ${row.title}?`)) return
    try {
        const res = await api.del<{ message: string }>(`${base()}/${row.id}`)
        toast.add({ title: res?.message === 'ended' ? `${row.title} has played, so it was ended` : `${row.title} deleted`, color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to remove it', color: 'error' })
    }
}

const playsOf = ref<Row | null>(null)
const plays = ref<Plays | null>(null)
async function openPlays(row: Row) {
    playsOf.value = row
    plays.value = null
    try {
        plays.value = (await api.get<{ data: Plays }>(`${base()}/${row.id}/plays`)).data
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to load plays', color: 'error' })
    }
}

const columns: TableColumn<Row>[] = [
    {
        accessorKey: 'media_url',
        header: 'Ad',
        cell: ({ row }) => {
            const { media_url: src, media_type: type, title } = row.original
            if (!src) return '—'
            const look = 'h-14 w-24 rounded bg-black/5 object-contain dark:bg-white/10'
            return h('a', { href: src, target: '_blank', rel: 'noopener', 'aria-label': `Open ${title}` }, [
                type === 'video' ? h('video', { src, class: look, muted: true, preload: 'metadata' }) : h('img', { src, alt: '', class: look, loading: 'lazy' }),
            ])
        },
    },
    { accessorKey: 'title', header: 'Title' },
    { accessorKey: 'media_type', header: 'Media', cell: ({ row }) => statusLabel(row.original.media_type) },
    ...(props.global ? [{ accessorKey: 'workspace_name', header: 'Terminal', cell: ({ row }: { row: { original: Row } }) => row.original.workspace_name ?? 'Everywhere' }] : []),
    {
        id: 'showing',
        header: 'Showing on',
        cell: ({ row }) => {
            if (!places.value) return placesFailed.value ? 'Unable to load' : '…'
            const on = places.value.filter((p) => p.ads.some((a) => a.id === row.original.id))
            return on.length ? h('div', { class: 'space-y-0.5' }, on.map((p) => (p.kind === 'kiosk' ? h('span', { class: 'block' }, placeLabel(p)) : h('a', { href: screenUrl(p.code), target: '_blank', rel: 'noopener', class: 'block text-primary hover:underline' }, placeLabel(p))))) : h('span', { class: 'text-gray-500' }, notShowing(row.original))
        },
    },
    { accessorKey: 'starts_at', header: 'From', cell: ({ row }) => formatDate(row.original.starts_at) },
    { accessorKey: 'ends_at', header: 'Until', cell: ({ row }) => (row.original.ends_at ? formatDate(row.original.ends_at) : '—') },
    { accessorKey: 'plays_total', header: 'Plays' },
    { accessorKey: 'status', header: 'Status' },
    actionsColumn<Row>((row) => [
        { label: 'Plays', icon: 'i-bx-bar-chart', onSelect: () => openPlays(row) },
        ...(canWrite.value
            ? [
                  { label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) },
                  ...(row.status !== 'ended' ? [{ label: 'Remove', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => remove(row) }] : []),
              ]
            : []),
    ]),
]
const dayColumns: TableColumn<Plays['days'][number]>[] = [
    { accessorKey: 'date', header: 'Day', cell: ({ row }) => formatDate(row.original.date) },
    { accessorKey: 'kiosks', header: 'Kiosks' },
    { accessorKey: 'plays', header: 'Plays' },
    { accessorKey: 'touches', header: 'Touches' },
]
</script>

<template>
    <div>
        <OpsListPage
            v-model:search="search"
            title="Ads"
            subject="ads"
            :rows="list.rows.value"
            :columns="columns"
            :loading="list.pending.value"
            :pagination="list.pagination.value"
            :export-all="list.loadAll"
            :details="false"
            :status-options="canWrite ? ['active', 'paused'] : []"
            @status="setStatus"
            @page="list.load"
        >
            <template #before>
                <section class="mb-4 rounded-xl border border-(--ops-border) bg-(--ops-card) px-5 py-4 text-sm">
                    <h2 class="flex items-center gap-2 font-semibold"><UIcon name="i-bx-tv" class="size-5 text-primary" /> Where ads are showing</h2>
                    <p v-if="placesFailed" class="mt-2 text-error">Unable to load the screens. Refresh the page to try again.</p>
                    <p v-else-if="!places" class="mt-2 text-gray-500">Loading…</p>
                    <div v-for="t in terminals" :key="t.name" class="mt-3">
                        <h3 v-if="global" class="mb-2 font-medium">{{ t.name }}</h3>
                        <div v-for="g in groups(t.places)" :key="g.kind" class="mb-3 last:mb-0">
                            <h4 class="mb-1.5 text-xs font-medium text-gray-500">{{ g.title }}</h4>
                            <ul class="divide-y divide-(--ops-border) rounded-lg border border-(--ops-border)">
                                <li v-for="p in g.places" :key="p.code" class="grid gap-x-6 gap-y-3 px-4 py-3 md:grid-cols-[18rem_1fr]">
                                    <div>
                                        <span v-if="p.kind === 'kiosk'" class="font-medium">{{ p.code }}</span>
                                        <a v-else :href="screenUrl(p.code)" target="_blank" rel="noopener" class="font-medium break-all text-primary hover:underline">{{ p.code }}</a>
                                        <p class="text-xs text-gray-500">{{ p.name }}</p>
                                        <p class="mt-1 inline-flex items-center gap-1.5 text-xs font-medium" :class="p.open ? 'text-success' : 'text-gray-500'">
                                            <span class="size-2 rounded-full" :class="p.open ? 'bg-success' : 'bg-gray-300'" />{{ openLabel(p) }}
                                        </p>
                                    </div>
                                    <ol v-if="p.ads.length" class="flex flex-wrap gap-3">
                                        <li v-for="a in p.ads" :key="a.id" class="w-32">
                                            <video v-if="a.media_type === 'video'" :src="a.media_url ?? undefined" class="h-16 w-32 rounded bg-black/5 object-contain dark:bg-white/10" muted preload="metadata" />
                                            <img v-else :src="a.media_url ?? undefined" alt="" class="h-16 w-32 rounded bg-black/5 object-contain dark:bg-white/10" />
                                            <p class="mt-1 truncate text-xs font-medium" :title="a.title">{{ a.title }}</p>
                                            <p class="text-xs text-gray-500">{{ a.duration_s }} s{{ a.everywhere ? ', everywhere' : '' }}</p>
                                        </li>
                                    </ol>
                                    <p v-else class="self-center text-gray-500">{{ p.kind === 'kiosk' ? 'No active ads, so the kiosk shows its own picture.' : 'No active ads, so the departure board fills the screen.' }}</p>
                                </li>
                            </ul>
                        </div>
                    </div>
                </section>
            </template>
            <template #actions>
                <UButton v-if="canWrite" label="Create Ad" icon="i-bx-plus" @click="open()" />
            </template>
        </OpsListPage>
        <p class="mt-3 text-sm text-gray-500">
            Active ads show on the displays of the type With ads and on the kiosks' Touch to start screen, as each ad's "Where it shows" says. Kiosks show images only. {{ global ? '' : 'Ads set to show everywhere are managed in Global settings and play here too.' }}
        </p>

        <OpsFormModal v-model:open="form.open" :title="editing ? 'Edit Ad' : 'New Ad'" :saving="form.saving" :error="form.error" submit-label="Save Ad" @submit="save">
            <OpsFormField label="Title" required full :error="fieldError('title')"><UInput v-model="form.data.title" class="w-full" /></OpsFormField>
            <OpsFormField :label="editing ? 'Replace image or video' : 'Image or video'" :required="!editing" full :error="fieldError('media')">
                <UInput type="file" accept="image/jpeg,image/png,image/webp,video/mp4" class="w-full" @change="media = ($event.target as HTMLInputElement).files?.[0] ?? null" />
            </OpsFormField>
            <OpsFormField v-if="global && !editing" label="Shown on" :error="fieldError('workspace_id')">
                <USelectMenu v-model="form.data.workspace_id" :items="workspaceItems" value-key="value" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Where it shows" required :error="fieldError('show_on')">
                <USelect v-model="form.data.show_on" :items="SHOW_ON" class="w-full" />
                <p v-if="form.data.show_on !== 'kiosks'" class="mt-1 text-xs text-gray-500">Displays: 384 × 1080 pixels (width × height). Another shape is cut to fill the space.</p>
                <p v-if="form.data.show_on !== 'displays'" class="mt-1 text-xs text-gray-500">Kiosks: 1080 × 1437 pixels (width × height), images only.</p>
            </OpsFormField>
            <OpsFormField label="Seconds on screen" :error="fieldError('duration_s')"><UInput v-model="form.data.duration_s" type="number" min="3" max="120" placeholder="10" class="w-full" /></OpsFormField>
            <OpsFormField label="Priority (1–10)" :error="fieldError('priority')"><UInput v-model="form.data.priority" type="number" min="1" max="10" class="w-full" /></OpsFormField>
            <OpsFormField label="Status" :error="fieldError('status')">
                <USelect v-model="form.data.status" :items="[{ label: 'Draft', value: 'draft' }, { label: 'Active', value: 'active' }, { label: 'Paused', value: 'paused' }, { label: 'Ended', value: 'ended' }]" class="w-full" />
            </OpsFormField>
            <OpsFormField label="From" required :error="fieldError('starts_at')"><AppDateInput v-model="form.data.starts_at" class="w-full" /></OpsFormField>
            <OpsFormField label="Until" :error="fieldError('ends_at')"><AppDateInput v-model="form.data.ends_at" clearable class="w-full" /></OpsFormField>
        </OpsFormModal>

        <UModal :open="!!playsOf" :title="playsOf ? `${playsOf.title}: last 30 days` : ''" :ui="{ content: 'sm:max-w-2xl' }" @update:open="(v) => { if (!v) playsOf = null }">
            <template #body>
                <div v-if="plays" class="space-y-3">
                    <p class="text-sm">
                        {{ plays.plays }} plays, {{ plays.touches }} touches ({{ (plays.touch_rate_bp / 100).toFixed(2) }}% touch rate)
                    </p>
                    <UTable :data="plays.days" :columns="dayColumns" empty="Not played yet" />
                </div>
            </template>
        </UModal>
    </div>
</template>
