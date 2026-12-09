<script setup lang="ts">
import type { VanBookingRow } from '~/utils/vanBookings'
import type { VanRow } from '~/utils/vanBoard'

// The van booking confirmation receipt (user, 9 Dec 2026): the GGM daily trip workbook's "VAN NAMELIST KOSONG" sheet
// ("Bus And Van List Report", Research/_DAILY TRIP SYSTEM GGM APRIL 2026.xlsx) filled in. ?trip={id}: every passenger
// on the trip; ?booking={uuid}: one booking (with its trip's car and driver once it has one). Membership ID is the
// Genting ID, the reservation number is the booking ID, and IC/Passport stays empty (user). At least 14 lines, one
// van's seats, as the sheet. Print it from the browser. Permission: fleet.van_seats.read or fleet.van_trips.read.
definePageMeta({ layout: 'blank' })

const route = useRoute()
const api = useFleetApi()
const tripId = computed(() => (route.query.trip ? Number(route.query.trip) : null))
const bookingUuid = computed(() => (route.query.booking ? String(route.query.booking) : null))
const trip = ref<VanRow | null>(null)
const bookings = ref<VanBookingRow[]>([])
const error = ref<string | null>(null)
const loading = ref(true)

onMounted(async () => {
    try {
        if (tripId.value) {
            const [t, b] = await Promise.all([
                api.get<{ data: VanRow[] }>('/fleet/van-trips', { id: tripId.value, limit: 1 }),
                api.get<{ data: VanBookingRow[] }>('/fleet/van-bookings', { van_trip_id: tripId.value, limit: 100 }),
            ])
            trip.value = t.data[0] ?? null
            bookings.value = b.data.filter((x) => !CLOSED_BOOKING.includes(x.status))
            if (!trip.value) error.value = 'Trip not found.'
        } else if (bookingUuid.value) {
            bookings.value = (await api.get<{ data: VanBookingRow[] }>('/fleet/van-bookings', { uuid: bookingUuid.value, limit: 1 })).data
            if (!bookings.value.length) error.value = 'Booking not found.'
        } else {
            error.value = 'Open this from a trip or a booking.'
        }
    } catch (e) {
        error.value = fleetError(e, 'Unable to load the namelist.')
    } finally {
        loading.value = false
    }
})

const first = computed(() => bookings.value[0] ?? null)
const lines = computed(() =>
    [...bookings.value].sort((a, b) => a.reference.localeCompare(b.reference)).flatMap((b) =>
        (b.passengers.length ? b.passengers : [{ seq: 1, name: b.guest_name ?? '', id_no: null, phone: b.guest_phone }]).map((p) => ({
            name: p.name, member: p.id_no ?? '', reservation: b.reference,
        })),
    ),
)
/** As the sheet: 14 numbered lines (one van), more when more passengers. */
const rows = computed(() => Array.from({ length: Math.max(14, lines.value.length) }, (_, i) => lines.value[i] ?? null))

const drivers = computed(() => trip.value?.drivers ?? first.value?.drivers ?? [])
const fmtDate = (d: string | undefined) => (d ? d.split('-').reverse().join('/') : '')
const head = computed(() => {
    const t = trip.value
    const b = first.value
    const point = t?.pickup_point_name ?? b?.pickup_point_name ?? ''
    const pickup = t?.pickup_at ?? b?.trip_pickup_at ?? b?.pickup_at
    const back = t?.return_at ?? b?.trip_return_at ?? b?.return_at
    const vans = drivers.value.filter((d) => d.is_van).length
    const limos = drivers.value.length - vans
    return {
        baseRoute: [t?.route_name ?? b?.route_name, point].filter(Boolean).join(' · '),
        itinerary: `${point || '-'} → Genting Highlands${pickup ? ` · ${pickupTime(pickup)}` : ''}${back ? ` · return ${pickupTime(back)}` : ''}`,
        date: fmtDate(t?.service_date ?? b?.service_date),
        vehicle: vans ? 'Van' : limos ? `Limo${limos > 1 ? ` × ${limos}` : ''}` : '',
        reg: [...new Set(drivers.value.map((d) => d.vehicle_plate).filter(Boolean))].join(', '),
        driverNo: [...new Set(drivers.value.map((d) => d.phone).filter(Boolean))].join(', '),
        driverName: [...new Set(drivers.value.map((d) => d.name).filter(Boolean))].join(', '),
        tripNo: t?.trip_no ?? b?.trip_no ?? '',
    }
})
const printPage = () => window.print()
useHead({ title: () => `Namelist ${head.value.tripNo || first.value?.reference || ''}` })
</script>

<template>
    <div class="min-h-screen bg-gray-100 py-6 text-black print:bg-white print:py-0">
        <div class="mx-auto mb-4 flex max-w-[900px] items-center gap-2 px-4 print:hidden">
            <UButton label="Print" icon="i-bx-printer" @click="printPage" />
            <span class="text-sm text-gray-500">Van namelist · {{ head.tripNo ? `trip ${head.tripNo}` : 'booking' }}</span>
        </div>
        <p v-if="loading" class="text-center text-sm text-gray-500">Loading…</p>
        <p v-else-if="error" class="text-center text-sm text-red-600">{{ error }}</p>

        <div v-else class="sheet mx-auto max-w-[900px] bg-white px-10 py-8 shadow print:max-w-none print:p-0 print:shadow-none">
            <h1 class="mb-6 text-center text-2xl font-bold">Bus And Van List Report</h1>

            <table class="head mb-6 w-full">
                <tbody>
                    <tr><th>Base Route</th><td>{{ head.baseRoute }}</td><th>Bus Registration No</th><td>{{ head.reg }}</td></tr>
                    <tr><th>Itinerary</th><td>{{ head.itinerary }}</td><th>Driver No</th><td>{{ head.driverNo }}</td></tr>
                    <tr><th>Date</th><td>{{ head.date }}</td><th>Tour Guide</th><td /></tr>
                    <tr><th>Vehicle</th><td>{{ head.vehicle }}</td><th>Driver Name</th><td>{{ head.driverName }}</td></tr>
                </tbody>
            </table>

            <table class="list w-full">
                <thead>
                    <tr>
                        <th class="w-12">No</th>
                        <th>Passenger Name</th>
                        <th class="w-40">Membership ID</th>
                        <th class="w-40">Reservation Number</th>
                        <th class="w-36">IC/Passport</th>
                        <th class="w-32">Remark</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(r, i) in rows" :key="i">
                        <td class="text-center">{{ i + 1 }}</td>
                        <td>{{ r?.name }}</td>
                        <td class="text-center">{{ r?.member }}</td>
                        <td class="text-center">{{ r?.reservation }}</td>
                        <td />
                        <td />
                    </tr>
                </tbody>
            </table>

            <div class="mt-6 grid grid-cols-3 gap-4 text-sm">
                <p>Total NN Buy In …………</p>
                <p>Total Pax <span class="font-semibold">{{ lines.length }}</span></p>
                <p>Reg No <span class="font-semibold">{{ head.reg || '…………' }}</span></p>
            </div>
        </div>
    </div>
</template>

<style scoped>
.head th,
.head td {
    padding: 6px 8px;
    font-size: 14px;
    text-align: left;
    vertical-align: middle;
}
.head th {
    width: 18%;
    font-weight: 700;
}
.head td {
    width: 32%;
    border-bottom: 1px solid #999;
}
.list th,
.list td {
    border: 1px solid #000;
    padding: 6px 8px;
    font-size: 13px;
    height: 34px;
}
.list th {
    font-weight: 700;
    text-align: center;
}
@media print {
    @page {
        size: A4 portrait;
        margin: 12mm;
    }
}
</style>
