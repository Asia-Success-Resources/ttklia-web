<script setup lang="ts">
import type { VanBookingRow } from '~/utils/vanBookings'
import type { VanRow } from '~/utils/vanBoard'

// The van booking confirmation receipt (user, 9 Dec 2026): the GGM daily trip workbook's "VAN NAMELIST KOSONG" sheet
// ("Bus And Van List Report", Research/_DAILY TRIP SYSTEM GGM APRIL 2026.xlsx) filled in, titled "Van Namelist Report" with
// "Vehicle Registration No" (user, 10 Dec 2026). ?trip={id}: every passenger
// on the trip; ?booking={uuid}: one booking (with its trip's car and driver once it has one). Membership ID is the
// Genting ID, the reservation number is the booking ID, and IC/Passport stays empty (user). At least 14 lines, one
// van's seats, as the sheet. Print it from the browser. Permission: fleet.van_seats.read or fleet.van_trips.read.
// The Central Van Manifest (user, 10 Dec 2026: "Latest Manifest NVIP - for GMH Van v2.pdf" in Research) is the second
// sheet: the Resorts World Genting NVIP arrival manifest, A4 landscape, 14 lines, filled from the same trip. The
// checker's box, parking bay, NN buy-in and the driver's MyKad stay blank for hand-filling. No ?sheet= opens the
// namelist; ?sheet=manifest the manifest ("Genting Manifest" button); ?sheet=both both, the manifest on its own page.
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
        // An agent may book without every name (2 Jan 2027): those seats stay blank lines, to write on.
        (b.passengers.length || isAgentBooking(b) ? b.passengers : [{ seq: 1, name: b.guest_name ?? '', id_no: null, phone: b.guest_phone }]).map((p) => ({
            name: p.name, member: p.id_no ?? '', reservation: b.reference,
        })),
    ),
)
const totalPax = computed(() => bookings.value.reduce((n, b) => n + b.pax_count, 0))
/** As the sheet: 14 numbered lines (one van), more when more passengers. */
const rows = computed(() => Array.from({ length: Math.max(14, lines.value.length, totalPax.value) }, (_, i) => lines.value[i] ?? null))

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
type Sheet = 'both' | 'namelist' | 'manifest'
const sheet = ref<Sheet>(['both', 'manifest'].includes(String(route.query.sheet)) ? (route.query.sheet as Sheet) : 'namelist')
const sheetItems = [
    { label: "Driver's namelist + Genting Manifest", value: 'both' },
    { label: "Driver's namelist", value: 'namelist' },
    { label: 'Genting Manifest', value: 'manifest' },
]
const showNamelist = computed(() => sheet.value !== 'manifest')
const showManifest = computed(() => sheet.value !== 'namelist')
/** The manifest's header: route, date, pickup time, car and driver. */
const manifest = computed(() => {
    const t = trip.value
    const b = first.value
    const pickup = t?.pickup_at ?? b?.trip_pickup_at ?? b?.pickup_at
    return {
        route: [t?.route_name ?? b?.route_name, t?.pickup_point_name ?? b?.pickup_point_name].filter(Boolean).join(' · '),
        time: pickup ? pickupTime(pickup) : '',
    }
})
/** The manifest has 14 lines, one van; more passengers add lines. */
const manifestRows = computed(() => Array.from({ length: Math.max(14, lines.value.length, totalPax.value) }, (_, i) => lines.value[i] ?? null))
useHead({ title: () => `Namelist ${head.value.tripNo || first.value?.reference || ''}` })
</script>

<template>
    <div class="min-h-screen bg-gray-100 py-6 text-black print:bg-white print:py-0">
        <div class="mx-auto mb-4 flex max-w-[900px] items-center gap-2 px-4 print:hidden">
            <UButton label="Print" icon="i-bx-printer" @click="printPage" />
            <USelect v-model="sheet" :items="sheetItems" class="w-56" />
            <span class="text-sm text-gray-500">Van namelist · {{ head.tripNo ? `trip ${head.tripNo}` : 'booking' }}</span>
        </div>
        <AppFetching v-if="loading" />
        <p v-else-if="error" class="text-center text-sm text-red-600">{{ error }}</p>

        <template v-else>
        <div v-if="showNamelist" class="sheet mx-auto max-w-[900px] bg-white px-10 py-8 shadow print:max-w-none print:p-0 print:shadow-none">
            <h1 class="mb-6 text-center text-2xl font-bold">Van Namelist Report</h1>

            <table class="head mb-6 w-full">
                <tbody>
                    <tr><th>Base Route</th><td>{{ head.baseRoute }}</td><th>Vehicle Registration No</th><td>{{ head.reg }}</td></tr>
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

        <!-- Central Van Manifest (Resorts World Genting NVIP arrival), as the PDF -->
        <div v-if="showManifest" class="manifest mx-auto mt-6 max-w-[1150px] bg-white px-8 py-6 shadow print:mt-0 print:max-w-none print:p-0 print:shadow-none" :class="{ 'manifest-break': showNamelist }">
            <div class="mb-2 flex items-start justify-between">
                <img src="/img/rwg-logo.png" alt="Resorts World Genting" class="h-10 w-auto">
                <h1 class="pt-3 text-xl font-bold">Central Van Manifest</h1>
                <div class="h-14 w-56 border border-black p-1 text-sm">Parking Bay No:</div>
            </div>
            <table class="m-head mb-3">
                <tbody>
                    <tr><th>Route</th><td>{{ manifest.route }}</td><th>Vehicle No</th><td>{{ head.reg }}</td></tr>
                    <tr><th>Date</th><td>{{ head.date }}</td><th>Driver Name</th><td>{{ head.driverName }}</td></tr>
                    <tr><th>Time</th><td>{{ manifest.time }}</td><th>Driver HP No</th><td>{{ head.driverNo }}</td></tr>
                </tbody>
            </table>
            <table class="m-list w-full">
                <thead>
                    <tr><th class="w-10">No</th><th>Passanger Name</th><th class="w-40">Membership ID</th><th class="w-44">IC/Passport</th><th class="w-52">Remark</th></tr>
                </thead>
                <tbody>
                    <tr v-for="(r, i) in manifestRows" :key="i">
                        <td class="text-center font-bold">{{ i + 1 }}</td>
                        <td>{{ r?.name }}</td>
                        <td class="text-center">{{ r?.member }}</td>
                        <td />
                        <td />
                    </tr>
                </tbody>
            </table>
            <div class="mt-4 grid grid-cols-3 text-[13px]">
                <p>Total NN Buy In : ………………………………</p>
                <p>Total Pax : <span class="font-semibold">{{ lines.length }}</span></p>
                <p>Reg No : <span class="font-semibold">{{ head.reg || '………………………………' }}</span></p>
            </div>
            <div class="mt-3 grid grid-cols-[1fr_480px] gap-8 text-[12px]">
                <div>
                    <p class="mb-2 font-bold">For Agency / Driver</p>
                    <p>
                        I, <span class="inline-block min-w-56 border-b border-black px-1">{{ head.driverName }}</span> (Name)
                        <span class="inline-block min-w-44 border-b border-black" /> (MyKad No.) declared that actual register pax arrival with this
                        manifest and performed my duty as Driver as needed. If found out that false count / wrongly reckoned arrival pax in this
                        manifest and did not do as required,
                    </p>
                    <p class="mt-6 font-bold">Signature (Driver)</p>
                    <div class="mt-10 w-64 border-b border-black" />
                    <p class="mt-2">Name &nbsp;&nbsp;: {{ head.driverName }}</p>
                    <p class="mt-1">Date &nbsp;&nbsp;&nbsp;: {{ head.date }}</p>
                </div>
                <div class="border-2 border-black p-2 leading-7">
                    <p class="font-bold">For Transport Personnel Use Only</p>
                    <p class="font-bold">NVIP DAY RUN / NIGHT RUN (BUS/VAN) ARRIVAL</p>
                    <div class="grid grid-cols-2 gap-4"><p>Date: <span class="inline-block w-36 border-b border-black" /></p><p>Time: <span class="inline-block w-36 border-b border-black" /></p></div>
                    <p>Checker: <span class="inline-block w-96 border-b border-black" /></p>
                    <div class="grid grid-cols-2 gap-4"><p>Emp No.: <span class="inline-block w-32 border-b border-black" /></p><p>Pax: <span class="inline-block w-36 border-b border-black" /></p></div>
                    <p class="mt-6">Signature: <span class="inline-block w-80 border-b border-black" /></p>
                </div>
            </div>
        </div>
        </template>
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
.m-head {
    width: 85%;
    margin-left: 4%;
    border-collapse: collapse;
}
.m-head th,
.m-head td {
    border: 1px solid #000;
    padding: 3px 6px;
    font-size: 12px;
    text-align: left;
}
.m-head th {
    width: 12%;
    font-weight: 700;
}
.m-head td {
    width: 38%;
}
.m-list {
    border-collapse: collapse;
}
.m-list th,
.m-list td {
    border: 1px solid #000;
    padding: 3px 8px;
    font-size: 12px;
    height: 27px;
}
.m-list th {
    height: 18px;
    font-weight: 700;
    text-align: center;
}
@media print {
    @page {
        size: A4 portrait;
        margin: 12mm;
    }
    /* The manifest prints A4 landscape on its own page, as the PDF. */
    @page manifest {
        size: A4 landscape;
        margin: 8mm;
    }
    .manifest {
        page: manifest;
    }
    .manifest-break {
        break-before: page;
    }
}
</style>
