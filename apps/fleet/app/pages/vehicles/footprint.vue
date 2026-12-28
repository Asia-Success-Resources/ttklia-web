<script setup lang="ts">
import type { TrackPoint } from '~/utils/trackDistance'

// Vehicle footprint (user, 28 Dec 2026): where a vehicle went between two days, whoever drove it, on the map, with
// where it stood 10 minutes or more. The road is green on a trip (limo, van or taxi counter) and blue without one, as on
// Driver footprint; picking a trip shows only its road. `?vehicle=&from=&to=` opens it for a vehicle; both days are included, 31 at most.
// GET /fleet/vehicles/{id}/footprint?from&to. Permission: fleet.vehicles_tracking.read
useHead({ title: 'Vehicle footprint' })

interface Stop { from: string; until: string; minutes: number; lat: number; lng: number; place: string | null }
interface Trip { kind: 'limo' | 'van' | 'taxi'; reference: string; driver: string | null; from: string; until: string; km: number }
interface Footprint {
    vehicle: { id: number; plate_no: string }
    from: string
    to: string
    has_tracker: boolean
    km: number
    trip_km: number
    top_speed_kmh: number
    points: (TrackPoint & { trip: boolean })[]
    trips: Trip[]
    stops: Stop[]
}

const MAX_DAYS = 31
const route = useRoute()
const router = useRouter()
const api = useFleetApi()
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : todayYmd())
const vehicleId = ref(Number(route.query.vehicle) || undefined)
const from = ref(day(route.query.from))
const to = ref(day(route.query.to))
const vehicles = useApiAll<{ id: number; plate_no: string }>({ path: '/fleet/tracking', workspaceScoped: true })
const data = ref<Footprint | null>(null)
const loading = ref(false)
const error = ref('')
const focus = ref<{ lat: number; lng: number; zoom?: number } | null>(null)
/** The trip whose road is shown alone; null shows everything. */
const pickedTrip = ref<number | null>(null)

const vehicleItems = computed(() => {
    const items = vehicles.rows.value.map((v) => ({ label: v.plate_no, value: v.id }))
    // A retired vehicle is not on the list but still has its past days.
    const v = data.value?.vehicle
    return v && !items.some((i) => i.value === v.id) ? [{ label: v.plate_no, value: v.id }, ...items] : items
})

let asked = 0
async function load() {
    const turn = ++asked
    data.value = null
    error.value = ''
    focus.value = null
    pickedTrip.value = null
    loading.value = false
    if (!vehicleId.value || !from.value || !to.value) return
    const days = (Date.parse(to.value) - Date.parse(from.value)) / 86_400_000 + 1
    if (days < 1) error.value = 'To must not be before From.'
    else if (days > MAX_DAYS) error.value = `Please choose ${MAX_DAYS} days at most.`
    if (error.value) return
    loading.value = true
    try {
        const found = (await api.get<{ data: Footprint }>(`/fleet/vehicles/${vehicleId.value}/footprint`, { from: from.value, to: to.value })).data
        if (turn === asked) data.value = found
    } catch (e) {
        if (turn === asked) error.value = fleetError(e, 'Unable to load the footprint')
    } finally {
        if (turn === asked) loading.value = false
    }
}
onMounted(() => {
    vehicles.load()
    load()
})
watch([vehicleId, from, to], () => {
    router.replace({ query: { vehicle: vehicleId.value, from: from.value, to: to.value } })
    load()
})

const TRIP_COLOR = '#00a35c'
const FREE_COLOR = '#0073ea'
const trip = computed(() => (pickedTrip.value === null ? null : data.value?.trips[pickedTrip.value] ?? null))
const path = computed(() => {
    const t = trip.value
    const [start, end] = t ? [Date.parse(t.from), Date.parse(t.until)] : [-Infinity, Infinity]
    return (data.value?.points ?? []).filter((p) => { const at = Date.parse(p.at); return at >= start && at <= end })
        .map((p) => ({ lat: p.lat, lng: p.lng, color: p.trip ? TRIP_COLOR : FREE_COLOR }))
})
function pickTrip(i: number) {
    focus.value = null
    pickedTrip.value = pickedTrip.value === i ? null : i
}

const oneDay = computed(() => data.value?.from === data.value?.to)
const time = (iso: string) => (oneDay.value ? pickupTime(iso) : formatDateTime(iso))
const stopName = (s: Stop) => s.place ?? `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`
const stopMarks = computed(() => (data.value?.stops ?? []).map((s, i) => ({ id: i, lat: s.lat, lng: s.lng, name: `${i + 1}. ${stopName(s)}, ${time(s.from)} – ${time(s.until)}` })))
const duration = (minutes: number) => (minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`)
const totals = computed(() => {
    const d = data.value
    if (!d) return []
    return [
        ['Distance', `${d.km.toFixed(1)} km`],
        ['On trip', `${d.trip_km.toFixed(1)} km`],
        ['No trip', `${Math.max(0, d.km - d.trip_km).toFixed(1)} km`],
        ['Top speed', `${d.top_speed_kmh} km/h`],
        ['Stops', String(d.stops.length)],
        ['Standing', duration(d.stops.reduce((n, s) => n + s.minutes, 0))],
    ]
})
</script>

<template>
    <div class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 class="text-2xl font-bold">Vehicle footprint</h1>
                <p class="text-sm text-(--gm-text-soft)">Where a vehicle went, from its tracker, whoever drove it. {{ MAX_DAYS }} days at most.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <USelectMenu v-model="vehicleId" :items="vehicleItems" value-key="value" placeholder="Choose the vehicle" :loading="vehicles.pending.value" class="w-52" />
                <div class="w-36" role="group" aria-label="From"><AppDateInput v-model="from" :max="to || todayYmd()" /></div>
                <span class="text-sm text-(--gm-text-soft)">to</span>
                <div class="w-36" role="group" aria-label="To"><AppDateInput v-model="to" :min="from" :max="todayYmd()" /></div>
                <UButton icon="i-bx-refresh-cw" color="neutral" variant="outline" aria-label="Refresh" :loading="loading" :disabled="!vehicleId" @click="load" />
            </div>
        </div>

        <UAlert v-if="error" color="error" variant="soft" :title="error" />
        <AppFetching v-else-if="loading" />
        <p v-else-if="!vehicleId" class="py-8 text-center text-sm text-(--gm-text-soft)">Choose a vehicle to see where it went.</p>
        <UAlert
            v-else-if="data && !data.points.length"
            color="neutral"
            variant="soft"
            :title="data.has_tracker ? `The tracker of ${data.vehicle.plate_no} sent no positions in this period.` : `${data.vehicle.plate_no} has no tracker.`"
        />

        <template v-else-if="data">
            <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <UCard v-for="t in totals" :key="t[0]" :ui="{ body: 'p-4 sm:p-4' }">
                    <p class="text-xs uppercase tracking-wide text-(--gm-text-soft)">{{ t[0] }}</p>
                    <p class="mt-1 text-xl font-semibold">{{ t[1] }}</p>
                </UCard>
            </div>
            <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                <span class="flex items-center gap-2"><span class="h-1 w-6 rounded" :style="{ backgroundColor: TRIP_COLOR }" />On trip</span>
                <span class="flex items-center gap-2"><span class="h-1 w-6 rounded" :style="{ backgroundColor: FREE_COLOR }" />No trip</span>
                <span v-if="trip" class="flex items-center gap-2">
                    Only {{ trip.reference }} is shown<UButton label="Show all" size="xs" color="neutral" variant="outline" @click="pickedTrip = null" />
                </span>
            </div>
            <UAlert v-if="trip && path.length < 2" color="neutral" variant="soft" :title="`The tracker recorded no driving in the hours of ${trip.reference}.`" />
            <div class="grid gap-4 lg:grid-cols-[1fr_20rem]">
                <FleetTrackMap :key="`${data.vehicle.id}-${data.from}-${data.to}-${pickedTrip}`" :path="path" :places="stopMarks" :focus="focus" class="h-[60vh]" />
                <div class="max-h-[60vh] overflow-y-auto rounded-md border border-(--ops-border) text-sm">
                    <p class="border-b border-(--ops-border) px-3 py-2 font-medium">Trips</p>
                    <button
                        v-for="(t, i) in data.trips"
                        :key="`trip-${i}`"
                        type="button"
                        :aria-pressed="i === pickedTrip"
                        class="flex w-full gap-3 border-b border-(--ops-border) px-3 py-2 text-left hover:bg-(--ops-nav-hover-bg)"
                        :class="i === pickedTrip ? 'bg-primary/10' : ''"
                        @click="pickTrip(i)"
                    >
                        <span class="min-w-0 flex-1">
                            <span class="block truncate font-medium">{{ t.reference }}</span>
                            <span class="block truncate text-xs text-(--gm-text-soft)">{{ statusLabel(t.kind) }} · {{ t.driver ?? 'No driver' }}</span>
                            <span class="text-xs text-(--gm-text-soft)">{{ time(t.from) }} – {{ time(t.until) }}</span>
                        </span>
                        <span class="shrink-0">{{ t.km.toFixed(1) }} km</span>
                    </button>
                    <p v-if="!data.trips.length" class="border-b border-(--ops-border) px-3 py-3 text-(--gm-text-soft)">No trips in this period.</p>
                    <p class="border-b border-(--ops-border) px-3 py-2 font-medium">Stops of 10 minutes or more</p>
                    <button
                        v-for="(s, i) in data.stops"
                        :key="i"
                        type="button"
                        class="flex w-full gap-3 border-b border-(--ops-border) px-3 py-2 text-left last:border-b-0 hover:bg-(--ops-nav-hover-bg)"
                        @click="focus = { lat: s.lat, lng: s.lng, zoom: 16 }"
                    >
                        <span class="w-5 shrink-0 text-(--gm-text-soft)">{{ i + 1 }}</span>
                        <span class="min-w-0 flex-1">
                            <span class="block truncate font-medium">{{ stopName(s) }}</span>
                            <span class="text-xs text-(--gm-text-soft)">{{ time(s.from) }} – {{ time(s.until) }}</span>
                        </span>
                        <span class="shrink-0">{{ duration(s.minutes) }}</span>
                    </button>
                    <p v-if="!data.stops.length" class="px-3 py-3 text-(--gm-text-soft)">No stops.</p>
                </div>
            </div>
        </template>
    </div>
</template>
