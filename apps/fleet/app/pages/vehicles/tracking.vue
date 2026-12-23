<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Tracking: the fleet's vans and cars on a map and in a list, with their tracker and last position in the last 7 days,
// speed and time. The API reads the TrackExtreme trackers every minute (fleet:poll-trackers), so the page reloads every
// minute too. Track shows where a vehicle went on one day. Fit and remove: PUT / DELETE /fleet/tracking/{id}/device.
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
const page = ref(1)
const onMap = ref<Row[]>([])
const mapError = ref('')
async function load(to = page.value) {
    page.value = to
    await list.load(to)
    try {
        onMap.value = (await list.loadAll()).filter((r) => r.lat !== null && r.lng !== null)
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
const markers = computed(() => onMap.value.map((r) => ({
    id: r.id, lat: r.lat!, lng: r.lng!, muted: isStale(r),
    label: `${r.plate_no} · ${r.speed_kmh ?? 0} km/h · ${formatDateTime(r.recorded_at)}`,
})))

// One vehicle's day.
const track = reactive({ open: false, id: 0, plate: '', day: todayYmd(), loading: false, error: '', points: [] as { at: string; lat: number; lng: number; speed_kmh: number | null }[] })
async function loadTrack() {
    if (!track.open || !track.day) return
    track.loading = true
    track.error = ''
    try {
        const from = `${track.day}T00:00:00+08:00`
        const to = new Date(new Date(from).getTime() + 86_400_000 - 1000).toISOString()
        track.points = (await api.get<{ data: { points: typeof track.points } }>(`/fleet/tracking/${track.id}`, { from, to })).data.points
    } catch (e) {
        track.points = []
        track.error = fleetError(e, 'Unable to load the track.')
    } finally {
        track.loading = false
    }
}
function showTrack(id: number) {
    const row = onMap.value.find((r) => r.id === id) ?? list.rows.value.find((r) => r.id === id)
    Object.assign(track, { open: true, id, plate: row?.plate_no ?? '', day: todayYmd(), points: [] })
    loadTrack()
}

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

const mapUrl = (r: Row) => `https://www.google.com/maps?q=${r.lat},${r.lng}`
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
        ...(r.lat === null ? [] : [{ label: 'Track', icon: 'i-bx-map', onSelect: () => showTrack(r.id) }]),
        ...(can('fleet.vehicles.write') ? [
            { label: r.has_tracker ? 'Change tracker' : 'Fit tracker', icon: 'i-bx-plus', onSelect: () => show({ id: r.id, plate: r.plate_no, tracker_id: '', odometer_baseline_km: r.odometer_km ? String(r.odometer_km) : '' }) },
            ...(r.has_tracker ? [{ label: 'Remove tracker', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askRemove(r) }] : []),
        ] : []),
    ]),
]
</script>

<template>
    <div class="mb-6 rounded-2xl border border-(--ops-border) bg-(--ops-card) p-3">
        <UAlert v-if="mapError" class="mb-3" color="error" variant="soft" :title="mapError" />
        <FleetTrackMap :markers="markers" class="h-96" @pick="showTrack" />
        <p class="mt-2 text-sm text-gray-500">{{ markers.length }} on the map. Grey: not heard from for 10 minutes. Click a vehicle for its track.</p>
    </div>
    <OpsListPage
        v-model:search="search"
        title="Tracking"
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
            <USelect v-model="type" :items="[{ label: 'All types', value: undefined }, { label: 'MPV', value: 'mpv' }, { label: 'Van', value: 'van' }, { label: 'Car', value: 'car' }]" class="w-32" />
        </template>
    </OpsListPage>
    <UModal v-model:open="track.open" :title="`Track of ${track.plate}`" :ui="{ content: 'max-w-4xl' }">
        <template #body>
            <div class="mb-3 flex items-center gap-3">
                <UInput v-model="track.day" type="date" :max="todayYmd()" aria-label="Day" @change="loadTrack" />
                <span class="text-sm text-gray-500">{{ track.loading ? 'Loading…' : track.points.length ? `${formatTime(track.points[0]!.at)} to ${formatTime(track.points.at(-1)!.at)}, ${track.points.length} positions` : 'No positions this day.' }}</span>
            </div>
            <UAlert v-if="track.error" class="mb-3" color="error" variant="soft" :title="track.error" />
            <FleetTrackMap :path="track.points" class="h-[28rem]" />
        </template>
    </UModal>
    <OpsDeleteModal :action="del" />
    <OpsFormModal v-model:open="form.open" :title="`Tracker of ${form.data.plate}`" :saving="form.saving" :error="form.error" submit-label="Fit" @submit="saveTracker">
        <OpsFormField label="Tracker ID (TrackExtreme, Trackers page)" required :error="fieldError('tracker_id')"><UInput v-model="form.data.tracker_id" class="w-full" /></OpsFormField>
        <OpsFormField label="Dashboard odometer now (km)" required :error="fieldError('odometer_baseline_km')"><UInput v-model="form.data.odometer_baseline_km" type="number" min="0" class="w-full" /></OpsFormField>
    </OpsFormModal>
</template>
