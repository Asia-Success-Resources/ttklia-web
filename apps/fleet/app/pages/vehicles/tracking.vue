<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Tracking, laid out as v2's "Vehicle GPS Tracking": pick a vehicle and a method (Live Position, History, Distance
// Report) with From and To, then Fetch; the result card is under the map. Before a fetch the map shows every vehicle
// seen in the last 7 days. Below: the vehicles with their tracker and last position. The API reads the TrackExtreme
// trackers every minute (fleet:poll-trackers), so the page reloads every minute too. v2 asked TrackExtreme for the
// distance; here it is worked out from the saved positions (utils/trackDistance.ts).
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

const search = ref('')
const type = ref<string | undefined>(undefined)
const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const list = useApiList<Row>({ search, path: '/fleet/tracking', workspaceScoped: true, query: () => ({ type: type.value }) })
// Every vehicle, for the map and the Vehicle dropdown; the search and type filters apply on the map here.
const everyone = useApiList<Row>({ path: '/fleet/tracking', workspaceScoped: true })
const vehicles = ref<Row[]>([])
const page = ref(1)
const mapError = ref('')
async function load(to = page.value) {
    page.value = to
    await list.load(to)
    try {
        vehicles.value = await everyone.loadAll()
        mapError.value = ''
    } catch (e) {
        mapError.value = fleetError(e, 'Unable to load the positions.')
    }
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    load()
    timer = setInterval(() => { if (!document.hidden) load() }, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))
watch(type, () => load(1))
watch(search, () => { page.value = 1 })

/** Not heard from for 10 minutes: parked with the tracker asleep, out of coverage, or the tracker is off. */
const isStale = (r: Row) => !r.recorded_at || Date.now() - new Date(r.recorded_at).getTime() > 600_000
const markers = computed(() => {
    const q = search.value.trim().toLowerCase()
    return vehicles.value
        .filter((r) => r.lat !== null && r.lng !== null && (!type.value || r.type === type.value) && (!q || r.plate_no.toLowerCase().includes(q)))
        .map((r) => ({
            id: r.id, lat: r.lat!, lng: r.lng!, muted: isStale(r),
            label: `${r.plate_no} · ${r.speed_kmh ?? 0} km/h · ${formatDateTime(r.recorded_at)}`,
        }))
})

// The v2 form. From and To are Malaysia time.
type Method = 'live' | 'history' | 'distance'
const METHODS: { label: string; value: Method }[] = [
    { label: 'Live Position', value: 'live' },
    { label: 'History', value: 'history' },
    { label: 'Distance Report', value: 'distance' },
]
const MAX_DAYS = 31
/** The API's most positions in one answer; a longer track is read in parts. */
const API_POINTS = 5000
const HISTORY_PAGE = 50
const mytNow = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16)
const instant = (v: string) => new Date(`${v}:00+08:00`)
const ask = reactive({ vehicle: undefined as number | undefined, method: 'live' as Method, from: `${todayYmd()}T00:00`, to: mytNow() })
const vehicleItems = computed(() => vehicles.value.filter((r) => r.has_tracker || r.lat !== null)
    .map((r) => ({ label: r.tracker_id ? `${r.plate_no} (${r.tracker_id})` : r.plate_no, value: r.id })))

const fetching = ref(false)
const fetchError = ref('')
/** What was fetched; null = every vehicle on the map. */
const result = ref<{ id: number; method: Method; from: string; to: string } | null>(null)
const points = ref<TrackPoint[]>([])
const focus = ref<{ lat: number; lng: number } | null>(null)
const historyPage = ref(1)
const shown = computed(() => vehicles.value.find((r) => r.id === result.value?.id))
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
async function fetchTracking() {
    const turn = ++asked
    fetchError.value = ''
    const { vehicle, method, from, to } = ask
    if (!vehicle) {
        fetchError.value = 'Please select a vehicle.'
        return
    }
    if (method !== 'live') {
        const ms = from && to ? instant(to).getTime() - instant(from).getTime() : 0
        if (ms <= 0) fetchError.value = 'To must be after From.'
        else if (ms > MAX_DAYS * 86_400_000) fetchError.value = `Please choose ${MAX_DAYS} days at most.`
        if (fetchError.value) return
    }
    fetching.value = true
    try {
        let track: TrackPoint[] = []
        if (method === 'live') await load()
        else track = await readTrack(vehicle, instant(from), instant(to))
        if (turn !== asked) return
        points.value = track
        historyPage.value = 1
        result.value = { id: vehicle, method, from, to }
        const at = shown.value
        focus.value = method === 'live' && at && at.lat !== null && at.lng !== null ? { lat: at.lat, lng: at.lng } : null
    } catch (e) {
        if (turn === asked) fetchError.value = fleetError(e, 'Unable to load the positions.')
    } finally {
        if (turn === asked) fetching.value = false
    }
}
function showAll() {
    asked++
    fetching.value = false
    fetchError.value = ''
    result.value = null
    focus.value = null
    points.value = []
}
function open(id: number, method: Method) {
    Object.assign(ask, { vehicle: id, method, from: `${todayYmd()}T00:00`, to: mytNow() })
    window.scrollTo({ top: 0, behavior: 'smooth' })
    fetchTracking()
}

/** Live Position and Distance Report: a name and value per line, as v2. */
const facts = computed<[string, string][]>(() => {
    const r = shown.value
    if (!result.value || !r) return []
    if (result.value.method === 'live') {
        return [
            ['Tracker', r.tracker_id ?? 'None fitted'],
            ['Position', r.lat === null ? 'Not seen in the last 7 days' : `${r.lat.toFixed(6)}, ${r.lng?.toFixed(6)}`],
            ['Speed', r.speed_kmh === null ? '—' : `${r.speed_kmh} km/h`],
            ['Seen', formatDateTime(r.recorded_at)],
            ['Odometer', r.odometer_km ? `${r.odometer_km.toLocaleString('en-MY')} km` : '—'],
        ]
    }
    const speeds = points.value.map((p) => p.speed_kmh ?? 0)
    return [
        ['From', formatDateTime(instant(result.value.from))],
        ['To', formatDateTime(instant(result.value.to))],
        ['Distance', points.value.length ? `${trackKm(points.value).toFixed(1)} km (estimate from GPS positions)` : '—'],
        ['First position', formatDateTime(points.value[0]?.at)],
        ['Last position', formatDateTime(points.value.at(-1)?.at)],
        ['Top speed', points.value.length ? `${speeds.reduce((a, b) => Math.max(a, b), 0)} km/h` : '—'],
        ['Positions', String(points.value.length)],
    ]
})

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
const columns: TableColumn<Row>[] = [
    { accessorKey: 'plate_no', header: 'Vehicle', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: `/vehicles/${row.original.id}`, class: 'font-medium hover:underline' }, () => row.original.plate_no) },
    { accessorKey: 'vehicle_class', header: 'Class', cell: ({ row }) => statusLabel(row.original.vehicle_class) },
    { accessorKey: 'provider', header: 'Tracker', cell: ({ row }) => (row.original.has_tracker ? `${row.original.provider === 'trackextreme' ? 'TrackExtreme' : statusLabel(row.original.provider)} ${row.original.tracker_id}` : 'None fitted') },
    {
        id: 'position',
        header: 'Last position',
        cell: ({ row }) => (row.original.lat === null ? '—' : h('a', { href: mapUrl(row.original), target: '_blank', rel: 'noopener', class: 'text-primary hover:underline' }, `${row.original.lat?.toFixed(5)}, ${row.original.lng?.toFixed(5)}`)),
    },
    { accessorKey: 'speed_kmh', header: 'Speed', cell: ({ row }) => (row.original.speed_kmh === null ? '—' : `${row.original.speed_kmh} km/h`) },
    { accessorKey: 'recorded_at', header: 'Seen', cell: ({ row }) => formatDateTime(row.original.recorded_at) },
    { accessorKey: 'odometer_km', header: 'Odometer', cell: ({ row }) => (row.original.odometer_km ? `${row.original.odometer_km.toLocaleString('en-MY')} km` : '—') },
    actionsColumn<Row>((r) => [
        ...(r.lat === null ? [] : [
            { label: 'Live position', icon: 'i-bx-map', onSelect: () => open(r.id, 'live') },
            { label: 'History today', icon: 'i-bx-history', onSelect: () => open(r.id, 'history') },
        ]),
        ...(can('fleet.vehicles.write') ? [
            { label: r.has_tracker ? 'Change tracker' : 'Fit tracker', icon: 'i-bx-plus', onSelect: () => show({ id: r.id, plate: r.plate_no, tracker_id: '', odometer_baseline_km: r.odometer_km ? String(r.odometer_km) : '' }) },
            ...(r.has_tracker ? [{ label: 'Remove tracker', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askRemove(r) }] : []),
        ] : []),
    ]),
]
</script>

<template>
    <h1 class="mb-4 text-xl font-semibold">Vehicle GPS Tracking</h1>
    <form class="mb-4 rounded-2xl border border-(--ops-border) bg-(--ops-card) p-4" @submit.prevent="fetchTracking">
        <div class="grid gap-4 md:grid-cols-12">
            <OpsFormField label="Vehicle" class="md:col-span-4">
                <USelectMenu v-model="ask.vehicle" :items="vehicleItems" value-key="value" placeholder="Select vehicle" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Method" class="md:col-span-3">
                <USelect v-model="ask.method" :items="METHODS" class="w-full" />
            </OpsFormField>
            <div v-if="ask.method !== 'live'" class="grid gap-4 sm:grid-cols-2 md:col-span-5">
                <OpsFormField label="From"><UInput v-model="ask.from" type="datetime-local" class="w-full" /></OpsFormField>
                <OpsFormField label="To"><UInput v-model="ask.to" type="datetime-local" class="w-full" /></OpsFormField>
            </div>
        </div>
        <div class="mt-4 flex gap-2">
            <UButton type="submit" icon="i-bx-search" label="Fetch" :loading="fetching" />
            <UButton v-if="result" type="button" color="neutral" variant="outline" label="Show all vehicles" @click="showAll" />
        </div>
    </form>
    <UAlert v-if="fetchError" class="mb-4" color="warning" variant="soft" :title="fetchError" />

    <div class="mb-4 rounded-2xl border border-(--ops-border) bg-(--ops-card) p-3">
        <UAlert v-if="mapError" class="mb-3" color="error" variant="soft" :title="mapError" />
        <FleetTrackMap :markers="points.length ? [] : markers" :path="points" :focus="focus" class="h-[75vh] min-h-[32rem]" @pick="(id) => open(id, 'live')" />
        <p class="mt-2 text-sm text-gray-500">
            <template v-if="points.length">Route of {{ shown?.plate_no }}. Green: start. Red: last position.</template>
            <template v-else>{{ markers.length }} on the map. Grey: not heard from for 10 minutes. Click a vehicle for its live position.</template>
        </p>
    </div>

    <div v-if="result && shown" class="mb-6 rounded-2xl border border-(--ops-border) bg-(--ops-card) p-4">
        <h2 class="mb-3 font-semibold">{{ METHODS.find((m) => m.value === result?.method)?.label }}: {{ shown.plate_no }}</h2>
        <template v-if="result.method === 'history'">
            <div class="overflow-x-auto">
                <table class="w-full text-left text-sm">
                    <thead>
                        <tr class="border-b border-(--ops-border)">
                            <th class="py-2 pr-4">Time</th><th class="py-2 pr-4">Position</th><th class="py-2">Speed</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="p in historyRows" :key="p.at" class="border-b border-(--ops-border)">
                            <td class="py-2 pr-4">{{ formatDateTime(p.at) }}</td>
                            <td class="py-2 pr-4"><a :href="mapUrl(p)" target="_blank" rel="noopener" class="text-primary hover:underline">{{ p.lat.toFixed(6) }}, {{ p.lng.toFixed(6) }}</a></td>
                            <td class="py-2">{{ p.speed_kmh === null ? '—' : `${p.speed_kmh} km/h` }}</td>
                        </tr>
                        <tr v-if="!points.length"><td colspan="3" class="py-4 text-center text-gray-500">No records.</td></tr>
                    </tbody>
                </table>
            </div>
            <UPagination v-if="points.length > HISTORY_PAGE" v-model:page="historyPage" class="mt-3" :total="points.length" :items-per-page="HISTORY_PAGE" />
        </template>
        <template v-else>
            <table class="w-full text-left text-sm">
                <tbody>
                    <tr v-for="[name, value] in facts" :key="name" class="border-b border-(--ops-border)">
                        <th class="w-48 py-2 pr-4 font-medium">{{ name }}</th><td class="py-2">{{ value }}</td>
                    </tr>
                </tbody>
            </table>
            <UButton v-if="result.method === 'live' && shown.lat !== null" class="mt-3" variant="outline" icon="i-bx-map" :to="mapUrl(shown)" target="_blank" label="View on Google Maps" />
        </template>
    </div>

    <OpsListPage
        v-model:search="search"
        title="Vehicles"
        subject="vehicles"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :can-export="false"
        note="Positions come from the GPS trackers every minute."
        @page="load"
    >
        <template #actions>
            <USelect v-model="type" :items="[{ label: 'All types', value: undefined }, { label: 'MPV', value: 'mpv' }, { label: 'Van', value: 'van' }, { label: 'Car', value: 'car' }]" placeholder="All types" class="w-32" />
        </template>
    </OpsListPage>
    <OpsDeleteModal :action="del" />
    <OpsFormModal v-model:open="form.open" :title="`Tracker of ${form.data.plate}`" :saving="form.saving" :error="form.error" submit-label="Fit" @submit="saveTracker">
        <OpsFormField label="Tracker ID (TrackExtreme, Trackers page)" required :error="fieldError('tracker_id')"><UInput v-model="form.data.tracker_id" class="w-full" /></OpsFormField>
        <OpsFormField label="Dashboard odometer now (km)" required :error="fieldError('odometer_baseline_km')"><UInput v-model="form.data.odometer_baseline_km" type="number" min="0" class="w-full" /></OpsFormField>
    </OpsFormModal>
</template>
