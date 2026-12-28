<script setup lang="ts">
import type { TrackPoint } from '~/utils/trackDistance'

// Driver footprint (user, 25 Dec 2026: "footprint of the driver since now we have the tracker installed"): where a
// driver went on a day, on the map, with where they stopped 10 minutes or more. The trackers are on the cars, so it is
// the track of each car while the driver had it (Vehicle assignment); a car nobody recorded counts for the hours of the
// driver's trip, marked as an estimate. The road is green on a trip and blue when only online (user, 25 Dec 2026). `?driver=&date=` opens it for a driver. GET /fleet/drivers/{id}/footprint?date.
// Permission: fleet.vehicles_tracking.read
useHead({ title: 'Driver footprint' })

interface Stop { from: string; until: string; minutes: number; lat: number; lng: number; place: string | null }
interface Stint {
    vehicle_id: number
    plate_no: string
    /** False: nobody recorded taking the car, the hours are those of the job. */
    recorded: boolean
    has_tracker: boolean
    from: string
    until: string
    points: (TrackPoint & { trip: boolean })[]
    trips: { reference: string; from: string; until: string }[]
    stops: Stop[]
}
interface Footprint { driver: { id: number; name: string }; date: string; stints: Stint[] }

const route = useRoute()
const router = useRouter()
const api = useFleetApi()
const driverId = ref(Number(route.query.driver) || undefined)
const date = ref(typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) ? route.query.date : todayYmd())
const drivers = useApiAll<{ id: number; name: string }>({ path: '/fleet/drivers/today', workspaceScoped: true })
const data = ref<Footprint | null>(null)
const loading = ref(false)
const error = ref('')
const picked = ref(0)
const focus = ref<{ lat: number; lng: number; zoom?: number } | null>(null)

const driverItems = computed(() => {
    const items = drivers.rows.value.map((d) => ({ label: d.name, value: d.id }))
    // Someone who left, or drives no more, still has their past days.
    const d = data.value?.driver
    return d && !items.some((i) => i.value === d.id) ? [{ label: d.name, value: d.id }, ...items] : items
})

let asked = 0
async function load() {
    const turn = ++asked
    data.value = null
    error.value = ''
    focus.value = null
    picked.value = 0
    loading.value = false
    if (!driverId.value || !date.value) return
    loading.value = true
    try {
        const found = (await api.get<{ data: Footprint }>(`/fleet/drivers/${driverId.value}/footprint`, { date: date.value })).data
        if (turn !== asked) return
        data.value = found
        picked.value = Math.max(0, found.stints.findIndex((s) => s.points.length))
    } catch (e) {
        if (turn === asked) error.value = fleetError(e, 'Unable to load the footprint')
    } finally {
        if (turn === asked) loading.value = false
    }
}
onMounted(() => {
    drivers.load()
    load()
})
watch([driverId, date], () => {
    router.replace({ query: { driver: driverId.value, date: date.value } })
    load()
})

const stint = computed(() => data.value?.stints[picked.value] ?? null)
const TRIP_COLOR = '#00a35c'
const ONLINE_COLOR = '#0073ea'
const path = computed(() => (stint.value?.points ?? []).map((p) => ({ lat: p.lat, lng: p.lng, color: p.trip ? TRIP_COLOR : ONLINE_COLOR })))
const stopName = (s: Stop) => s.place ?? `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`
const stopMarks = computed(() => (stint.value?.stops ?? []).map((s, i) => ({ id: i, lat: s.lat, lng: s.lng, name: `${i + 1}. ${stopName(s)}, ${pickupTime(s.from)} – ${pickupTime(s.until)}` })))
const duration = (minutes: number) => (minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`)
const totals = computed(() => {
    const s = stint.value
    if (!s?.points.length) return []
    return [
        ['Distance', `${trackKm(s.points).toFixed(1)} km`],
        ['Top speed', `${Math.max(0, ...s.points.map((p) => p.speed_kmh ?? 0))} km/h`],
        ['Stops', String(s.stops.length)],
        ['Standing', duration(s.stops.reduce((n, x) => n + x.minutes, 0))],
    ]
})
function pickStint(i: number) {
    focus.value = null
    picked.value = i
}
</script>

<template>
    <div class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 class="text-2xl font-bold">Driver footprint</h1>
                <p class="text-sm text-(--gm-text-soft)">Where a driver went, from the tracker of the car they had, only while they had it.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <USelectMenu v-model="driverId" :items="driverItems" value-key="value" placeholder="Choose the driver" :loading="drivers.pending.value" class="w-64" />
                <div class="w-36" role="group" aria-label="Date"><AppDateInput v-model="date" :max="todayYmd()" /></div>
                <UButton icon="i-bx-refresh-cw" color="neutral" variant="outline" aria-label="Refresh" :loading="loading" :disabled="!driverId" @click="load" />
            </div>
        </div>

        <UAlert v-if="error" color="error" variant="soft" :title="error" />
        <AppFetching v-else-if="loading" />
        <p v-else-if="!driverId" class="py-8 text-center text-sm text-(--gm-text-soft)">Choose a driver to see where they went.</p>
        <p v-else-if="data && !data.stints.length" class="py-8 text-center text-sm text-(--gm-text-soft)">
            {{ data.driver.name }} had no car this day. Record it on <NuxtLink to="/vehicles/taken" class="underline">Vehicle assignment</NuxtLink>.
        </p>

        <template v-else-if="data && stint">
            <!-- One button per car the driver had -->
            <div class="flex flex-wrap gap-2">
                <UButton
                    v-for="(s, i) in data.stints"
                    :key="i"
                    :color="i === picked ? 'primary' : 'neutral'"
                    :variant="i === picked ? 'solid' : 'outline'"
                    :label="`${s.plate_no} · ${pickupTime(s.from)} – ${pickupTime(s.until)}`"
                    @click="pickStint(i)"
                />
            </div>
            <UAlert v-if="!stint.recorded" color="warning" variant="soft" title="Estimated hours" description="Nobody recorded who took this car, so these are the hours of the driver's job. Someone else may have driven it." />
            <UAlert v-if="!stint.points.length" color="neutral" variant="soft" :title="stint.has_tracker ? 'The tracker sent no positions in these hours. The car may have been parked.' : `${stint.plate_no} has no tracker.`" />

            <template v-else>
                <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <UCard v-for="t in totals" :key="t[0]" :ui="{ body: 'p-4 sm:p-4' }">
                        <p class="text-xs uppercase tracking-wide text-(--gm-text-soft)">{{ t[0] }}</p>
                        <p class="mt-1 text-xl font-semibold">{{ t[1] }}</p>
                    </UCard>
                </div>
                <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                    <span class="flex items-center gap-2"><span class="h-1 w-6 rounded" :style="{ backgroundColor: TRIP_COLOR }" />On trip<span v-if="stint.trips.length" class="text-(--gm-text-soft)">{{ stint.trips.map((t) => `${t.reference} (${pickupTime(t.from)} – ${pickupTime(t.until)})`).join(', ') }}</span></span>
                    <span class="flex items-center gap-2"><span class="h-1 w-6 rounded" :style="{ backgroundColor: ONLINE_COLOR }" />Online, no trip</span>
                </div>
                <div class="grid gap-4 lg:grid-cols-[1fr_20rem]">
                    <FleetTrackMap :key="picked" :path="path" :places="stopMarks" :focus="focus" class="h-[60vh]" />
                    <div class="max-h-[60vh] overflow-y-auto rounded-md border border-(--ops-border) text-sm">
                        <p class="border-b border-(--ops-border) px-3 py-2 font-medium">Stops of 10 minutes or more</p>
                        <button
                            v-for="(s, i) in stint.stops"
                            :key="i"
                            type="button"
                            class="flex w-full gap-3 border-b border-(--ops-border) px-3 py-2 text-left last:border-b-0 hover:bg-(--ops-nav-hover-bg)"
                            @click="focus = { lat: s.lat, lng: s.lng, zoom: 16 }"
                        >
                            <span class="w-5 shrink-0 text-(--gm-text-soft)">{{ i + 1 }}</span>
                            <span class="min-w-0 flex-1">
                                <span class="block truncate font-medium">{{ stopName(s) }}</span>
                                <span class="text-xs text-(--gm-text-soft)">{{ pickupTime(s.from) }} – {{ pickupTime(s.until) }}</span>
                            </span>
                            <span class="shrink-0">{{ duration(s.minutes) }}</span>
                        </button>
                        <p v-if="!stint.stops.length" class="px-3 py-3 text-(--gm-text-soft)">No stops.</p>
                    </div>
                </div>
            </template>
        </template>
    </div>
</template>
