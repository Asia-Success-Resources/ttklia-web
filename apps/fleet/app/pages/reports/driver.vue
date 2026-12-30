<script setup lang="ts">
// Driver Report, as ttklia-v2's Driver, Van Driver and Car Charter Driver reports in one (user, 30 Dec 2026): one
// driver's trips with the booking amount and the driver's charges, all or limo or van only. The driver list and the pay
// are Driver payout's, so the two pages agree: GET /fleet/driver-payouts?from&to and …/{driverId}?from&to.
// Permission: fleet.reports_drivers.read (doc 27).
import { saveBookingList, statusText, type ListColumn } from '~/utils/fleetReports'

useHead({ title: 'Driver Report' })
interface DriverItem { driver_id: number; driver_name: string | null; driver_no: string | null }
interface Trip {
    service: string; pickup_at: string | null; reference: string | null; from: string | null; to: string | null; vehicle_plate: string | null
    job_status: string; amount_sen: number; commission_sen: number; waiting_sen: number; toll_sen: number; total_sen: number
}
interface Detail { from: string; to: string; driver: { id: number; name: string; driver_no: string | null; phone: string | null }; trips: Trip[] }

const api = useFleetApi()
const to = ref(todayYmd())
const from = ref(`${to.value.slice(0, 7)}-01`)
const drivers = ref<DriverItem[]>([])
const driverId = ref<number>()
const service = ref('all')
const detail = shallowRef<Detail | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const driverItems = computed(() => drivers.value.map((d) => ({ label: [d.driver_name ?? `#${d.driver_id}`, d.driver_no].filter(Boolean).join(' · '), value: d.driver_id })))

let asked = 0
async function run() {
    if (!from.value || !to.value) return
    const mine = ++asked
    const span = { from: from.value, to: to.value }
    loading.value = true
    try {
        const list = (await api.get<{ data: { drivers: DriverItem[] } }>('/fleet/driver-payouts', span)).data.drivers
        const one = driverId.value ? (await api.get<{ data: Detail }>(`/fleet/driver-payouts/${driverId.value}`, span)).data : null
        // Another driver or other days were chosen meanwhile.
        if (mine !== asked) return
        drivers.value = list
        detail.value = one
        error.value = null
    } catch (e) {
        if (mine !== asked) return
        detail.value = null
        error.value = fleetError(e, 'Unable to run the report.')
    } finally {
        if (mine === asked) loading.value = false
    }
}
onMounted(run)
watch(driverId, run)

const trips = computed(() => (detail.value?.trips ?? []).filter((t) => service.value === 'all' || t.service === service.value))
const columns: ListColumn<Trip>[] = [
    { key: 'date', label: 'Date', width: 18, value: (t) => (t.pickup_at ? formatDateTime(t.pickup_at) : null) },
    { key: 'service', label: 'Service', width: 10, value: (t) => statusText(t.service) },
    { key: 'from', label: 'From', width: 28, value: (t) => t.from },
    { key: 'to', label: 'Destination', width: 28, value: (t) => t.to },
    { key: 'plate', label: 'Plate Number', value: (t) => t.vehicle_plate },
    { key: 'reference', label: 'Booking ID', value: (t) => t.reference },
    { key: 'status', label: 'Status', value: (t) => statusText(t.job_status) },
    { key: 'amount', label: 'Booking Amount', kind: 'sen', width: 20, value: (t) => t.amount_sen },
    { key: 'commission', label: 'Commission', kind: 'sen', value: (t) => t.commission_sen },
    { key: 'waiting', label: 'Waiting Pay', kind: 'sen', value: (t) => t.waiting_sen },
    { key: 'toll', label: 'Toll', kind: 'sen', value: (t) => t.toll_sen },
    { key: 'pay', label: 'Driver Charges', kind: 'sen', width: 20, value: (t) => t.total_sen },
]
const cards = computed(() => {
    const d = detail.value
    if (!d) return []
    const sum = (k: 'amount_sen' | 'total_sen') => formatSen(trips.value.reduce((n, t) => n + t[k], 0))
    return [
        { label: 'Driver Name', value: d.driver.name }, { label: 'Driver Code', value: d.driver.driver_no ?? '—' }, { label: 'Phone Number', value: d.driver.phone ?? '—' },
        { label: 'Total Trips', value: trips.value.length.toLocaleString('en-MY') }, { label: 'Grand Total', value: sum('amount_sen') }, { label: 'Total Driver Charges', value: sum('total_sen') },
    ]
})
const excel = () => detail.value && saveBookingList(`Driver Report ${detail.value.driver.name}`, detail.value.from, detail.value.to, columns, trips.value)
</script>

<template>
    <div>
        <OpsBreadcrumb title="Driver Report" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter
            v-model:from="from" v-model:to="to" :loading="loading" :ready="!!detail" :error="error"
            note="One driver's trips. Driver charges are as Driver payout: commission, waiting pay and toll. Cancelled, transferred and taken-off jobs are left out. A job with two drivers shows its full amount for each."
            @run="run" @excel="excel"
        >
            <UFormField label="Driver"><USelectMenu v-model="driverId" :items="driverItems" value-key="value" placeholder="Choose a driver" class="w-64" /></UFormField>
            <UFormField label="Service"><USelect v-model="service" :items="[{ label: 'All', value: 'all' }, { label: 'Limo', value: 'limo' }, { label: 'Van', value: 'van' }]" class="w-28" /></UFormField>
        </FleetReportFilter>
        <AppFetching v-if="loading && !detail" />
        <p v-else-if="!detail && !error" class="rounded-xl border border-dashed border-(--ops-border) px-6 py-8 text-center text-sm text-muted">Choose a driver. The list has every driver with a trip in these days.</p>
        <template v-if="detail">
            <h2 class="mb-4 hidden text-xl font-semibold print:block">{{ detail.driver.name }}: {{ formatDate(detail.from) }} to {{ formatDate(detail.to) }}</h2>
            <FleetBookingList title="Trips" :cards="cards" :columns="columns" :rows="trips" />
        </template>
    </div>
</template>
