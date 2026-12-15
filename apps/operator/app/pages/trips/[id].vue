<script setup lang="ts">
import type { Waybill } from '../../../../../layers/bus-common/app/components/WaybillPrint.vue'

// View Trip for an operator, as ttklia-v2's trips/operator-show (bo.ttklia.com): a read-only page with the trip's
// Information card and, beside it, the waybill as it will print, with Print Waybill; none of the terminal's counter
// actions. A parent trip lists its zones; a sub trip shares its parent's seats, so as in v2 it links there for the
// waybill. Seat Map: each seat free or taken (v2 BookingController@seatings, own trips only).
// GET /api/operator-portal/trips/{uuid}, …/waybill (?preview=1: on-screen, not logged as a print), …/seats.
// Permission: operator.trips.read. Times in Malaysia time.
useHead({ title: 'View Trip' })

interface Leg { uuid: string; id: number; zone: string | null; destination: string | null; status: string; display_status?: string; available_seats: number | null }
interface Trip {
    uuid: string
    id: number
    trip_no: string | null
    company: string | null
    zone: string | null
    destination: string | null
    bus_type: string | null
    departs_at: string | null
    estimated_departure_at: string | null
    departed_at: string | null
    delay_reason: string | null
    plate_no: string | null
    platform: string | null
    capacity: number | null
    sold_seats: number
    available_seats: number | null
    status: string
    display_status?: string
    crew_names: string[] | null
    parent_uuid: string | null
    legs: Leg[]
}
interface Seat { seat_no: string; deck: string; row: number; column: number; available: boolean }

const route = useRoute()
const uuid = computed(() => String(route.params.id ?? ''))
const api = useApi()
const toast = useToast()

const trip = ref<Trip | null>(null)
const error = ref<string | null>(null)
const tab = ref('details')
const tabs = [{ label: 'Details', value: 'details', icon: 'i-bx-info-circle' }, { label: 'Seat Map', value: 'seats', icon: 'i-bx-grid-alt' }]
const status = computed(() => trip.value?.display_status ?? trip.value?.status ?? '')
const time = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }) : null
const driver = computed(() => (trip.value?.crew_names ?? []).filter((n) => n && n.trim() !== '[]' && n.replace(/[-\s]/g, '') !== '' && !/not assigned/i.test(n)).join(', ') || null)

const fields = computed(() => {
    const t = trip.value
    if (!t) return []
    return [
        { label: 'Trip No', value: t.trip_no },
        { label: 'Destination', value: t.zone ?? t.destination },
        { label: 'Operator', value: t.company },
        { label: 'Date', value: klTime(t.departs_at, { day: '2-digit', month: '2-digit', year: 'numeric' }) },
        { label: 'Departure Time', value: klTime(t.departs_at, { hour: '2-digit', minute: '2-digit' }) },
        ...(t.estimated_departure_at ? [{ label: 'Estimated Departure', value: time(t.estimated_departure_at) }] : []),
        ...(t.delay_reason ? [{ label: 'Delay Reason', value: t.delay_reason }] : []),
        ...(t.departed_at ? [{ label: 'Departed', value: time(t.departed_at) }] : []),
        { label: 'Plate Number', value: t.plate_no },
        { label: 'Bus Type', value: t.bus_type },
        { label: 'Platform', value: t.platform },
        { label: 'Driver', value: driver.value },
        { label: 'Seats Sold', value: `${t.sold_seats} / ${t.capacity ?? '-'}` },
    ]
})

const problemText = (e: unknown, fallback: string) => toProblem(e)?.detail ?? toProblem(e)?.title ?? fallback
const base = computed(() => `/operator-portal/trips/${uuid.value}`)

const preview = ref<Waybill | null>(null)
async function loadPreview() {
    preview.value = null
    if (!trip.value || trip.value.parent_uuid) return
    try {
        preview.value = (await api.get<{ data: Waybill }>(`${base.value}/waybill`, { preview: 1 }))?.data ?? null
    } catch {
        preview.value = null
    }
}

async function load() {
    error.value = null
    trip.value = null
    seats.value = null
    try {
        trip.value = (await api.get<{ data: Trip }>(base.value))?.data ?? null
        loadPreview()
        if (tab.value === 'seats') loadSeats()
    } catch (e) {
        error.value = problemText(e, 'Unable to load the trip.')
    }
}
onMounted(load)
watch(uuid, load)

// Print Waybill, as v2: fetched fresh each time (the API logs every print), then the browser prints it.
const waybill = ref<Waybill | null>(null)
const printing = ref(false)
async function printWaybill() {
    printing.value = true
    try {
        waybill.value = (await api.get<{ data: Waybill }>(`${base.value}/waybill`))?.data ?? null
        if (!waybill.value) return
        preview.value = waybill.value
        await nextTick()
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
        window.print()
    } catch (e) {
        toast.add({ title: 'Unable to print the waybill', description: problemText(e, 'Please try again.'), color: 'error' })
    } finally {
        printing.value = false
        setTimeout(() => { waybill.value = null }, 1000)
    }
}

// ---------------------------------------------------------------- seat map
const seats = ref<Seat[] | null>(null)
const seatsError = ref<string | null>(null)
async function loadSeats() {
    seatsError.value = null
    seats.value = null
    try {
        const res = await api.get<{ data: Seat[] }>(`${base.value}/seats`)
        seats.value = Array.isArray(res?.data) ? res.data : []
    } catch (e) {
        seatsError.value = problemText(e, 'Unable to load the seats.')
    }
}
watch(tab, (t) => { if (t === 'seats' && !seats.value) loadSeats() })
const decks = computed(() => {
    const list = seats.value ?? []
    return ['lower', 'upper'].map((deck) => {
        const ds = list.filter((s) => s.deck === deck)
        const cols = Math.max(0, ...ds.map((s) => s.column)) + 1
        return { deck, seats: ds, cols }
    }).filter((d) => d.seats.length)
})
const takenCount = computed(() => (seats.value ?? []).filter((s) => !s.available).length)
</script>

<template>
    <div>
        <OpsBreadcrumb title="View Trip" />
        <UAlert v-if="error" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" class="mb-4" />

        <div class="rounded-2xl border border-(--ops-border) bg-(--ops-card) p-6">
            <UTabs v-model="tab" :items="tabs" variant="link" :content="false" class="mb-6" />

            <div v-show="tab === 'details'" class="grid grid-cols-1 gap-6 md:grid-cols-12">
                <div class="space-y-6 md:col-span-7">
                    <div class="rounded-xl border border-(--ops-border) p-6">
                        <h3 class="mb-4 text-lg font-semibold text-highlighted">Information</h3>
                        <dl v-if="trip" class="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                            <template v-for="f in fields" :key="f.label">
                                <dt class="text-muted">{{ f.label }}</dt>
                                <dd class="font-medium text-highlighted">{{ f.value ?? '-' }}</dd>
                            </template>
                            <dt class="text-muted">Status</dt>
                            <dd><UBadge :label="tripStatusLabels[status] ?? status" :color="tripStatusColor(status)" variant="soft" class="rounded-full" /></dd>
                        </dl>
                        <AppFetching v-else-if="!error" />
                    </div>

                    <div v-if="trip?.legs.length" class="rounded-xl border border-(--ops-border) p-6">
                        <h4 class="mb-4 text-lg font-semibold text-highlighted">Zones ({{ trip.legs.length }})</h4>
                        <ul class="divide-y divide-default text-sm">
                            <li v-for="l in trip.legs" :key="l.uuid" class="flex items-center justify-between gap-3 py-2">
                                <NuxtLink v-if="l.uuid !== trip.uuid" :to="`/trips/${l.uuid}`" class="font-medium text-primary hover:underline">{{ l.zone ?? l.destination ?? `Trip ${l.id}` }}</NuxtLink>
                                <span v-else class="font-medium text-highlighted">{{ l.zone ?? l.destination ?? `Trip ${l.id}` }} <span class="text-muted">(this trip)</span></span>
                                <span class="flex items-center gap-3">
                                    <span class="text-muted">{{ l.available_seats ?? '-' }} seats left</span>
                                    <UBadge :label="tripStatusLabels[l.display_status ?? l.status] ?? l.status" :color="tripStatusColor(l.display_status ?? l.status)" variant="soft" class="rounded-full" />
                                </span>
                            </li>
                        </ul>
                    </div>
                </div>

                <div class="md:col-span-5">
                    <div v-if="trip?.parent_uuid" class="rounded-xl border border-(--ops-border) p-6 text-center">
                        <h5 class="mb-4 text-highlighted">This trip is sharing the seats with another trip. To print waybill, please visit that trip.</h5>
                        <UButton label="View Trip" color="primary" variant="outline" :to="`/trips/${trip.parent_uuid}`" />
                    </div>
                    <div v-else-if="trip" class="rounded-xl border border-(--ops-border) p-4">
                        <UButton label="Print Waybill" icon="i-bx-printer" block class="mb-4" :loading="printing" @click="printWaybill" />
                        <div class="rounded-lg bg-elevated p-2">
                            <WaybillPrint v-if="preview" :waybill="preview" inline />
                            <AppFetching v-else />
                        </div>
                    </div>
                </div>
            </div>

            <div v-show="tab === 'seats'">
                <UAlert v-if="seatsError" color="error" variant="soft" icon="i-bx-alert-circle" :title="seatsError" class="mb-4" />
                <AppFetching v-else-if="!seats" />
                <p v-else-if="!seats.length" class="py-8 text-center text-sm text-muted">This trip has no seat plan.</p>
                <div v-else>
                    <div class="mb-4 flex flex-wrap items-center gap-4 text-sm">
                        <span class="inline-flex items-center gap-2"><span class="size-4 rounded border border-(--ops-border) bg-(--ops-card)" /> Available ({{ seats.length - takenCount }})</span>
                        <span class="inline-flex items-center gap-2"><span class="size-4 rounded bg-primary" /> Taken ({{ takenCount }})</span>
                    </div>
                    <div class="flex flex-wrap gap-8">
                        <div v-for="d in decks" :key="d.deck">
                            <h5 v-if="decks.length > 1" class="mb-2 text-sm font-semibold capitalize text-highlighted">{{ d.deck }} deck</h5>
                            <div class="inline-grid gap-1.5 rounded-xl border border-(--ops-border) p-3" :style="{ gridTemplateColumns: `repeat(${d.cols}, 2.5rem)` }">
                                <div
                                    v-for="s in d.seats"
                                    :key="`${s.deck}-${s.seat_no}`"
                                    :style="{ gridRow: s.row + 1, gridColumn: s.column + 1 }"
                                    :class="['flex h-10 items-center justify-center rounded-md text-xs font-medium', s.available ? 'border border-(--ops-border) text-highlighted' : 'bg-primary text-white']"
                                    :title="s.available ? `Seat ${s.seat_no}: available` : `Seat ${s.seat_no}: taken`"
                                >
                                    {{ s.seat_no }}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="mt-6 flex">
            <UButton label="Back" color="neutral" to="/trips" />
        </div>
    </div>
    <WaybillPrint :waybill="waybill" />
</template>
