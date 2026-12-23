<script setup lang="ts">
// Tracking, laid out as TrackExtreme's own screen (user, 23 Dec 2026, Research/Pasted image (2).png): a side panel with
// tabs, search, a count per state and the vehicles, the picked vehicle's details under them, and the map in the rest of
// the page. The tabs are v2's methods: Live, History and Distance (From, To, Fetch). TrackExtreme's Alerts tab, its
// commands and its GPS / GSM / power levels are left out: we do not read those, nor the direction (dots, not arrows).
// The API reads the TrackExtreme trackers every minute (fleet:poll-trackers), so the page reloads every minute too.
// The distance is worked out from the saved positions (utils/trackDistance.ts).
// Fit and remove a tracker: PUT / DELETE /fleet/tracking/{id}/device.
// GET /fleet/tracking, /fleet/tracking/{id}. Permission: fleet.vehicles_tracking.read, fleet.vehicles.write (doc 27).
useHead({ title: 'Tracking' })

interface Row extends Record<string, unknown> {
    id: number
    plate_no: string
    type: string
    vehicle_class: string
    provider: string | null
    has_tracker: boolean
    tracker_id: string | null
    recorded_at: string | null
    lat: number | null
    lng: number | null
    speed_kmh: number | null
    odometer_km: number | null
}

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.vehicles.write'))
const everyone = useApiList<Row>({ path: '/fleet/tracking', workspaceScoped: true })
const vehicles = ref<Row[]>([])
const loadError = ref('')
const loaded = ref(false)
const now = ref(Date.now())
async function load() {
    try {
        vehicles.value = await everyone.loadAll()
        loadError.value = ''
    } catch (e) {
        loadError.value = fleetError(e, 'Unable to load the positions.')
    }
    now.value = Date.now()
    loaded.value = true
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    load()
    timer = setInterval(() => { if (!document.hidden) load() }, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))

// ---------------------------------------------------------------- the list
type State = 'moving' | 'stopped' | 'offline' | 'none'
const STATES: { value: State; label: string; color: string }[] = [
    { value: 'moving', label: 'Moving', color: '#00a35c' },
    { value: 'stopped', label: 'Stopped', color: '#f59e0b' },
    // Not heard from for 10 minutes: parked with the tracker asleep, out of coverage, or the tracker is off.
    { value: 'offline', label: 'Offline', color: '#797e93' },
    { value: 'none', label: 'No tracker', color: '#d1d5db' },
]
function stateOf(r: Row): State {
    if (!r.has_tracker) return 'none'
    if (!r.recorded_at || now.value - new Date(r.recorded_at).getTime() > 600_000) return 'offline'
    return (r.speed_kmh ?? 0) > 0 ? 'moving' : 'stopped'
}
const colorOf = (r: Row) => STATES.find((s) => s.value === stateOf(r))!.color

const search = ref('')
const type = ref<'all' | 'mpv' | 'van' | 'car'>('all')
const TYPES = [{ label: 'All types', value: 'all' }, { label: 'MPV', value: 'mpv' }, { label: 'Van', value: 'van' }, { label: 'Car', value: 'car' }]
const state = ref<State | null>(null)
const plain = (v: string) => v.toLowerCase().replace(/\s+/g, '')
const found = computed(() => {
    const q = plain(search.value)
    return vehicles.value.filter((r) => (type.value === 'all' || r.type === type.value) && (!q || plain(r.plate_no).includes(q) || !!r.tracker_id?.includes(q)))
})
const counts = computed(() => Object.fromEntries(STATES.map((s) => [s.value, found.value.filter((r) => stateOf(r) === s.value).length])) as Record<State, number>)
const listed = computed(() => (state.value ? found.value.filter((r) => stateOf(r) === state.value) : found.value))

/** "45s", "12m", "3h 13m", "2d 4h": how long ago it was heard from. */
function ago(iso: string | null): string {
    if (!iso) return 'Not seen in the last 7 days'
    const s = Math.max(0, Math.round((now.value - new Date(iso).getTime()) / 1000))
    if (s < 60) return `${s}s`
    const m = Math.floor(s / 60)
    if (m < 60) return `${m}m`
    const h = Math.floor(m / 60)
    return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`
}

const picked = ref<number | null>(null)
const shown = computed(() => vehicles.value.find((r) => r.id === picked.value))
const panelOpen = ref(true)
const markers = computed(() => listed.value.filter((r) => r.lat !== null && r.lng !== null).map((r) => ({
    id: r.id, lat: r.lat!, lng: r.lng!, color: colorOf(r), label: r.plate_no, selected: r.id === picked.value,
})))

// ---------------------------------------------------------------- History and Distance: v2's form, Malaysia time
type Method = 'live' | 'history' | 'distance'
const METHODS: { label: string; value: Method }[] = [
    { label: 'Live', value: 'live' },
    { label: 'History', value: 'history' },
    { label: 'Distance', value: 'distance' },
]
const MAX_DAYS = 31
/** The API's most positions in one answer; a longer track is read in parts. */
const API_POINTS = 5000
const HISTORY_PAGE = 50
const mytNow = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16)
const instant = (v: string) => new Date(`${v}:00+08:00`)
const method = ref<Method>('live')
const ask = reactive({ from: `${todayYmd()}T00:00`, to: mytNow() })
const fetching = ref(false)
const fetchError = ref('')
/** What was fetched for the picked vehicle; null = nothing yet. */
const result = ref<{ from: string; to: string } | null>(null)
const points = ref<TrackPoint[]>([])
const focus = ref<{ lat: number; lng: number } | null>(null)
const historyPage = ref(1)
const historyRows = computed(() => points.value.slice((historyPage.value - 1) * HISTORY_PAGE, historyPage.value * HISTORY_PAGE))

async function readTrack(id: number, from: Date, to: Date): Promise<TrackPoint[]> {
    const all: TrackPoint[] = []
    for (let start = from.toISOString(); ;) {
        const part = (await api.get<{ data: { points: TrackPoint[] } }>(`/fleet/tracking/${id}`, { from: start, to: to.toISOString() })).data.points
        const last = all.at(-1)?.at
        const fresh = last ? part.filter((p) => p.at > last) : part
        all.push(...fresh)
        if (part.length < API_POINTS || !fresh.length) return all
        start = all.at(-1)!.at
    }
}

let asked = 0
function clearTrack() {
    asked++
    fetching.value = false
    fetchError.value = ''
    result.value = null
    points.value = []
}
async function fetchTrack() {
    clearTrack()
    const turn = asked
    const id = picked.value
    const { from, to } = ask
    const ms = from && to ? instant(to).getTime() - instant(from).getTime() : 0
    if (!id) fetchError.value = 'Please select a vehicle.'
    else if (ms <= 0) fetchError.value = 'To must be after From.'
    else if (ms > MAX_DAYS * 86_400_000) fetchError.value = `Please choose ${MAX_DAYS} days at most.`
    if (!id || fetchError.value) return
    fetching.value = true
    try {
        const track = await readTrack(id, instant(from), instant(to))
        if (turn !== asked) return
        points.value = track
        historyPage.value = 1
        result.value = { from, to }
    } catch (e) {
        if (turn === asked) fetchError.value = fleetError(e, 'Unable to load the positions.')
    } finally {
        if (turn === asked) fetching.value = false
    }
}
function look() {
    const r = shown.value
    focus.value = r && r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null
}
/** A vehicle picked in the list or on the map; History and Distance read its track at once. */
function pick(id: number) {
    picked.value = id
    panelOpen.value = true
    clearTrack()
    if (method.value === 'live') look()
    else fetchTrack()
}
function unpick() {
    picked.value = null
    focus.value = null
    clearTrack()
}
function setMethod(value: Method) {
    if (method.value === value) return
    method.value = value
    clearTrack()
    if (value === 'live') look()
    else {
        ask.to = mytNow()
        if (picked.value) fetchTrack()
    }
}

const TRACKERS: Record<string, string> = { trackextreme: 'TrackExtreme' }
const liveFacts = computed<[string, string][]>(() => {
    const r = shown.value
    if (!r) return []
    return [
        ['Seen', r.recorded_at ? formatDateTime(r.recorded_at) : 'Not in the last 7 days'],
        ['Speed', r.speed_kmh === null ? '—' : `${r.speed_kmh} km/h`],
        ['Odometer', r.odometer_km ? `${r.odometer_km.toLocaleString('en-MY')} km` : '—'],
        ['Class', statusLabel(r.vehicle_class)],
        ['Tracker', r.has_tracker ? (TRACKERS[r.provider ?? ''] ?? statusLabel(r.provider)) : 'None fitted'],
        ['State', STATES.find((s) => s.value === stateOf(r))!.label],
    ]
})
const distanceFacts = computed<[string, string][]>(() => {
    const p = points.value
    return [
        ['Distance', p.length ? `${trackKm(p).toFixed(1)} km` : '—'],
        ['Top speed', p.length ? `${p.reduce((top, x) => Math.max(top, x.speed_kmh ?? 0), 0)} km/h` : '—'],
        ['First position', formatDateTime(p[0]?.at)],
        ['Last position', formatDateTime(p.at(-1)?.at)],
    ]
})

// ---------------------------------------------------------------- fit and remove a tracker
const { form, fieldError, show, submit } = useFormModal(() => ({ id: 0, plate: '', tracker_id: '', odometer_baseline_km: '' }))
async function saveTracker() {
    const saved = await submit((d) => api.put(`/fleet/tracking/${d.id}/device`, { tracker_id: String(d.tracker_id).trim(), odometer_baseline_km: Number(d.odometer_baseline_km) }))
    if (saved) {
        toast.add({ title: 'Tracker fitted', color: 'success' })
        await load()
    }
}
const del = useDeleteAction()
function askRemove(r: Row) {
    del.ask({
        title: `Remove the tracker of ${r.plate_no}`,
        message: `Tracker ${r.tracker_id} can then be fitted to another vehicle. Past positions of ${r.plate_no} stay.`,
        run: async () => {
            await api.del(`/fleet/tracking/${r.id}/device`)
            del.state.done = 'Tracker removed'
            await load()
        },
    })
}

const mapUrl = (r: { lat: number | null; lng: number | null }) => `https://www.google.com/maps?q=${r.lat},${r.lng}`
</script>

<template>
    <div class="isolate flex flex-col overflow-hidden rounded-2xl border border-(--ops-border) bg-(--ops-card) md:h-[calc(100dvh-7rem)] md:flex-row">
        <!-- Side panel -->
        <aside v-show="panelOpen" class="order-2 flex min-h-0 w-full shrink-0 flex-col md:order-1 md:w-80 md:border-r md:border-(--ops-border)">
            <h1 class="sr-only">Vehicle GPS Tracking</h1>
            <div role="tablist" class="flex shrink-0 border-b border-(--ops-border)">
                <button
                    v-for="m in METHODS" :key="m.value" type="button" role="tab" :aria-selected="method === m.value"
                    class="flex-1 border-t-2 py-2.5 text-sm font-medium"
                    :class="method === m.value ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-primary'"
                    @click="setMethod(m.value)"
                >
                    {{ m.label }}
                </button>
            </div>

            <div class="shrink-0 space-y-2 p-2">
                <div class="flex gap-2">
                    <UInput v-model="search" icon="i-bx-search" placeholder="Search plate or tracker" aria-label="Search" class="min-w-0 flex-1" />
                    <USelect v-model="type" :items="TYPES" aria-label="Type" class="w-28" />
                </div>
                <div class="grid grid-cols-5 gap-1 text-center text-[11px]">
                    <button type="button" :aria-pressed="!state" class="rounded border px-0.5 py-1" :class="!state ? 'border-primary' : 'border-(--ops-border)'" @click="state = null">
                        <span class="block text-sm font-semibold">{{ found.length }}</span>All
                    </button>
                    <button
                        v-for="s in STATES" :key="s.value" type="button" :aria-pressed="state === s.value" class="rounded border px-0.5 py-1"
                        :class="state === s.value ? 'border-primary' : 'border-(--ops-border)'" @click="state = state === s.value ? null : s.value"
                    >
                        <span class="flex items-center justify-center gap-1 text-sm font-semibold"><span class="size-2 rounded-full" :style="{ backgroundColor: s.color }" />{{ counts[s.value] }}</span>
                        <span class="whitespace-nowrap">{{ s.value === 'none' ? 'None' : s.label }}</span>
                    </button>
                </div>
            </div>
            <UAlert v-if="loadError" class="mx-2 mb-2 w-auto shrink-0" color="error" variant="soft" :title="loadError" />

            <ul class="max-h-72 min-h-32 flex-1 overflow-y-auto border-y border-(--ops-border) md:max-h-none">
                <li v-for="r in listed" :key="r.id">
                    <button
                        type="button" class="flex w-full items-center gap-3 border-b border-(--ops-border) px-3 py-2 text-left hover:bg-primary/5"
                        :class="{ 'bg-primary/10': r.id === picked }" :aria-current="r.id === picked" @click="pick(r.id)"
                    >
                        <span class="grid size-7 shrink-0 place-items-center rounded-full border border-(--ops-border)"><span class="size-3 rounded-full" :style="{ backgroundColor: colorOf(r) }" /></span>
                        <span class="min-w-0 flex-1">
                            <span class="block truncate text-sm font-medium">{{ r.plate_no }}<template v-if="r.tracker_id"> - {{ r.tracker_id }}</template></span>
                            <span class="block text-xs text-gray-500">{{ r.has_tracker ? ago(r.recorded_at) : 'No tracker fitted' }}</span>
                        </span>
                        <span v-if="stateOf(r) === 'moving'" class="shrink-0 text-xs font-medium text-gray-500">{{ r.speed_kmh }} km/h</span>
                    </button>
                </li>
                <li v-if="!listed.length" class="p-4 text-center text-sm text-gray-500">{{ loaded ? 'No vehicles.' : 'Loading…' }}</li>
            </ul>

            <!-- The picked vehicle, or History and Distance's dates -->
            <div v-if="shown || method !== 'live'" class="shrink-0 overflow-y-auto p-3 md:max-h-[55%]">
                <div v-if="shown" class="mb-3 flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <NuxtLink :to="`/vehicles/${shown.id}`" class="font-semibold hover:underline">{{ shown.plate_no }}</NuxtLink>
                        <p class="text-xs text-gray-500">{{ shown.tracker_id ?? 'No tracker fitted' }}</p>
                    </div>
                    <UButton size="xs" color="neutral" variant="outline" label="Close" @click="unpick" />
                </div>

                <template v-if="method === 'live' && shown">
                    <dl class="grid grid-cols-2 gap-2">
                        <div v-for="[name, value] in liveFacts" :key="name" class="rounded border border-(--ops-border) px-2 py-1.5">
                            <dt class="text-xs text-gray-500">{{ name }}</dt><dd class="text-sm font-medium">{{ value }}</dd>
                        </div>
                    </dl>
                    <a v-if="shown.lat !== null" :href="mapUrl(shown)" target="_blank" rel="noopener" class="mt-2 block text-sm text-primary hover:underline">{{ shown.lat.toFixed(5) }}, {{ shown.lng?.toFixed(5) }} · View on Google Maps</a>
                    <div v-if="canWrite" class="mt-3 flex flex-wrap gap-2">
                        <UButton size="sm" variant="outline" icon="i-bx-plus" :label="shown.has_tracker ? 'Change tracker' : 'Fit tracker'" @click="show({ id: shown.id, plate: shown.plate_no, tracker_id: '', odometer_baseline_km: shown.odometer_km ? String(shown.odometer_km) : '' })" />
                        <UButton v-if="shown.has_tracker" size="sm" color="error" variant="outline" icon="i-bx-trash" label="Remove tracker" @click="askRemove(shown)" />
                    </div>
                </template>

                <template v-else-if="method !== 'live'">
                    <form class="space-y-2" @submit.prevent="fetchTrack">
                        <label class="flex items-center gap-2 text-sm"><span class="w-10">From</span><UInput v-model="ask.from" type="datetime-local" class="flex-1" /></label>
                        <label class="flex items-center gap-2 text-sm"><span class="w-10">To</span><UInput v-model="ask.to" type="datetime-local" class="flex-1" /></label>
                        <UButton type="submit" block icon="i-bx-search" label="Fetch" :loading="fetching" />
                    </form>
                    <p v-if="!shown && !fetchError" class="mt-2 text-sm text-gray-500">Pick a vehicle in the list or on the map.</p>
                    <UAlert v-if="fetchError" class="mt-2" color="warning" variant="soft" :title="fetchError" />
                    <template v-if="result && method === 'distance'">
                        <dl class="mt-3 grid grid-cols-2 gap-2">
                            <div v-for="[name, value] in distanceFacts" :key="name" class="rounded border border-(--ops-border) px-2 py-1.5">
                                <dt class="text-xs text-gray-500">{{ name }}</dt><dd class="text-sm font-medium">{{ value }}</dd>
                            </div>
                        </dl>
                        <p class="mt-2 text-xs text-gray-500">Estimate from {{ points.length }} GPS positions.</p>
                    </template>
                    <template v-if="result && method === 'history'">
                        <p v-if="!points.length" class="mt-3 text-sm text-gray-500">No records.</p>
                        <ul v-else class="mt-3 text-sm">
                            <li v-for="p in historyRows" :key="p.at">
                                <button type="button" class="flex w-full justify-between gap-2 border-b border-(--ops-border) py-1.5 text-left hover:text-primary" @click="focus = { lat: p.lat, lng: p.lng }">
                                    <span>{{ formatDateTime(p.at) }}</span><span class="text-gray-500">{{ p.speed_kmh === null ? '—' : `${p.speed_kmh} km/h` }}</span>
                                </button>
                            </li>
                        </ul>
                        <UPagination v-if="points.length > HISTORY_PAGE" v-model:page="historyPage" size="xs" :sibling-count="0" class="mt-3" :total="points.length" :items-per-page="HISTORY_PAGE" />
                    </template>
                </template>
            </div>
        </aside>

        <!-- Map -->
        <div class="relative order-1 h-[60dvh] min-w-0 md:order-2 md:h-auto md:flex-1">
            <FleetTrackMap :markers="points.length ? [] : markers" :path="points" :focus="focus" class="size-full !rounded-none" @pick="pick" />
            <button
                type="button" class="absolute left-0 top-1/2 z-10 hidden h-11 w-5 -translate-y-1/2 place-items-center rounded-r bg-(--ops-card) shadow md:grid"
                :aria-label="panelOpen ? 'Hide the vehicle panel' : 'Show the vehicle panel'" @click="panelOpen = !panelOpen"
            >
                <UIcon :name="panelOpen ? 'i-bx-chevron-left' : 'i-bx-chevron-right'" class="size-4" />
            </button>
            <p v-if="points.length" class="absolute bottom-6 left-1/2 z-10 -translate-x-1/2 rounded bg-(--ops-card) px-3 py-1 text-xs shadow">{{ shown?.plate_no }}: green is the start, red the last position</p>
        </div>
    </div>
    <OpsDeleteModal :action="del" />
    <OpsFormModal v-model:open="form.open" :title="`Tracker of ${form.data.plate}`" :saving="form.saving" :error="form.error" submit-label="Fit" @submit="saveTracker">
        <OpsFormField label="Tracker ID (TrackExtreme, Trackers page)" required :error="fieldError('tracker_id')"><UInput v-model="form.data.tracker_id" class="w-full" /></OpsFormField>
        <OpsFormField label="Dashboard odometer now (km)" required :error="fieldError('odometer_baseline_km')"><UInput v-model="form.data.odometer_baseline_km" type="number" min="0" class="w-full" /></OpsFormField>
    </OpsFormModal>
</template>
