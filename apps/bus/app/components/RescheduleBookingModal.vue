<script setup lang="ts">
import type { SaleSeat } from './sale/SeatMap.vue'

// "Reschedule" on the booking page (user, 27 Dec 2026): move the whole paid booking to another trip of the same bus
// company and destination. Day, then trip, then one seat per ticket, and a reason. The price paid does not change.
// Trips: GET /bus/trips?date&company_id&zone_id&sellable=1; seats: GET /bus/trips/{uuid}/seats;
// POST /orders/{uuid}/reschedule holds the new seats, moves the tickets and gives the old seats back to the operator.
interface Trip { uuid: string; departs_at: string; trip_no: string | null; capacity: number | null; available_seats: number | null }

const props = defineProps<{
    uuid: string
    code: string
    /** The booking's bus company and destination zone, from the API. */
    from: { company_id: number; zone_id: number }
    summary: string
    departsAt: string | null
    seatCount: number
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ done: [oldSeatsReleased: boolean] }>()

const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const clock = useTimeFormat()

const date = ref('')
const trips = ref<Trip[]>([])
const tripId = ref<string | null>(null)
const seats = ref<SaleSeat[]>([])
const selected = ref<string[]>([])
const reason = ref('')
const loadingTrips = ref(false)
const loadingSeats = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const hasLeft = computed(() => !!props.departsAt && new Date(props.departsAt).getTime() < Date.now())
const tooFew = (t: Trip) => t.available_seats !== null && t.available_seats < props.seatCount

function problemText(e: unknown, fallback: string) {
    const problem = toProblem(e)
    return problem?.detail ?? problem?.title ?? fallback
}

watch(open, (isOpen) => {
    if (!isOpen) return
    date.value = ''
    trips.value = []
    tripId.value = null
    seats.value = []
    selected.value = []
    reason.value = ''
    error.value = null
})

watch(date, async (day) => {
    trips.value = []
    tripId.value = null
    seats.value = []
    selected.value = []
    error.value = null
    if (!day) return
    loadingTrips.value = true
    try {
        const res = await api.get<{ data: Trip[] }>(path('/bus/trips'), { date: day, company_id: props.from.company_id, zone_id: props.from.zone_id, sellable: 1, limit: 100 })
        if (date.value === day) trips.value = res?.data ?? []
    } catch (e) {
        if (date.value === day) error.value = problemText(e, 'Unable to load trips.')
    } finally {
        if (date.value === day) loadingTrips.value = false
    }
})

async function loadSeats() {
    const id = tripId.value
    seats.value = []
    selected.value = []
    if (!id) return
    loadingSeats.value = true
    try {
        const res = await api.get<{ data: SaleSeat[] }>(path(`/bus/trips/${id}/seats`))
        if (tripId.value === id) seats.value = res?.data ?? []
    } catch (e) {
        if (tripId.value === id) error.value = problemText(e, 'Unable to load seats.')
    } finally {
        if (tripId.value === id) loadingSeats.value = false
    }
}
function pickTrip(trip: Trip) {
    tripId.value = trip.uuid
    error.value = null
    loadSeats()
}

async function submit() {
    if (saving.value) return
    if (!tripId.value) error.value = 'Choose the new trip.'
    else if (selected.value.length !== props.seatCount) error.value = `Select ${props.seatCount} seat(s), one for each ticket.`
    else if (!reason.value.trim()) error.value = 'Enter the reason.'
    else {
        saving.value = true
        error.value = null
        try {
            const res = await api.post<{ data: { old_seats_released: boolean } }>(path(`/orders/${props.uuid}/reschedule`), {
                trip_uuid: tripId.value,
                seats: selected.value,
                reason: reason.value.trim(),
            })
            open.value = false
            emit('done', res?.data?.old_seats_released ?? true)
        } catch (e) {
            const message = problemText(e, 'Unable to reschedule the booking.')
            // Someone else took a seat: show the map as it is now.
            if (toProblem(e)?.code === 'seat_taken') await loadSeats()
            error.value = message
        } finally {
            saving.value = false
        }
    }
}
</script>

<template>
    <OpsFormModal v-model:open="open" wide :title="`Reschedule booking #${props.code}`" :saving="saving" :error="error" submit-label="Reschedule" @submit="submit">
        <div class="col-span-full space-y-4">
            <p class="text-gray-600 dark:text-gray-300">Now: <span class="font-semibold text-gray-800 dark:text-white">{{ props.summary }}</span></p>
            <UAlert
                v-if="hasLeft"
                color="warning"
                variant="soft"
                icon="i-bx-alert-triangle"
                title="This bus has already left"
                description="Check with the bus operator that the passengers did not travel."
            />
            <SaleDatePicker v-model="date" />
            <div v-if="date">
                <h3 class="mb-3 text-lg font-semibold text-gray-800 dark:text-white">Select Trip<span class="ms-0.5 text-error">*</span></h3>
                <AppFetching v-if="loadingTrips" />
                <p v-else-if="!trips.length" class="text-gray-500">No trips of this operator to this destination on that day.</p>
                <div v-else class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                        v-for="trip in trips"
                        :key="trip.uuid"
                        type="button"
                        :disabled="tooFew(trip) || saving"
                        class="flex items-center justify-between rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40"
                        :class="tripId === trip.uuid ? 'border-primary bg-primary/10' : 'border-(--ops-border) hover:bg-gray-50 dark:hover:bg-white/5'"
                        @click="pickTrip(trip)"
                    >
                        <span>
                            <span class="font-semibold text-gray-800 dark:text-white">{{ clock.time(trip.departs_at) }}</span>
                            <span v-if="trip.trip_no" class="ms-2 text-xs text-gray-500">Trip #{{ trip.trip_no }}</span>
                        </span>
                        <UBadge
                            v-if="trip.available_seats !== null"
                            :label="`${trip.available_seats}/${trip.capacity ?? '-'}`"
                            :color="trip.available_seats > 10 ? 'success' : trip.available_seats > 0 ? 'warning' : 'error'"
                            variant="soft"
                        />
                    </button>
                </div>
            </div>
            <SaleSeatMap v-if="tripId" v-model="selected" :seats="seats" :max="props.seatCount" :loading="loadingSeats" />
        </div>
        <OpsFormField label="Reason" required full><UInput v-model="reason" maxlength="255" class="w-full" /></OpsFormField>
        <p class="col-span-full text-sm text-gray-500">All tickets of the booking move. The price paid stays the same: nothing is charged or refunded.</p>
    </OpsFormModal>
</template>
