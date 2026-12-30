<script setup lang="ts">
// Van Bookings Report, as ttklia-v2's (user, 30 Dec 2026): every van seat booking not cancelled, filtered by driver and
// plate, with the columns wanted. GET /reports/van-bookings?from&to. Permission: fleet.reports_ggm_daily.read (doc 27).
import { saveBookingList, statusText, type ListColumn, type VanSeatReportRow } from '~/utils/fleetReports'

useHead({ title: 'Van Bookings Report' })
const { from, to, data, error, loading, run } = useFleetReport<{ from: string; to: string; bookings: VanSeatReportRow[] }>('van-bookings')
const columns: ListColumn<VanSeatReportRow>[] = [
    { key: 'reference', label: 'Code', value: (r) => r.reference },
    { key: 'date', label: 'Date', width: 12, value: (r) => formatDate(r.date) },
    { key: 'time', label: 'Time', width: 8, value: (r) => r.time },
    { key: 'trip_no', label: 'Trip No', value: (r) => r.trip_no },
    { key: 'customer', label: 'Customer', width: 28, value: (r) => r.customer },
    { key: 'pickup', label: 'Pickup', width: 28, value: (r) => r.pickup },
    { key: 'pax', label: 'Pax', kind: 'int', width: 8, value: (r) => r.pax },
    { key: 'total', label: 'Total Price', kind: 'sen', value: (r) => r.total_sen },
    { key: 'driver', label: 'Driver', width: 28, value: (r) => r.drivers.join(', ') },
    { key: 'plate', label: 'Plate', value: (r) => r.plates.join(', ') },
    { key: 'status', label: 'Status', value: (r) => statusText(r.status) },
]
const { driver, plate, picked, drivers, plates, columnItems, shown, filtered } = useBookingList(() => data.value?.bookings ?? [], columns)
const cards = computed(() => [
    { label: 'Total Bookings', value: filtered.value.length.toLocaleString('en-MY') },
    { label: 'Total Pax', value: filtered.value.reduce((n, r) => n + r.pax, 0).toLocaleString('en-MY') },
    { label: 'Total Revenue', value: formatSen(filtered.value.reduce((n, r) => n + r.total_sen, 0)) },
])
const excel = () => data.value && saveBookingList('Van Bookings', data.value.from, data.value.to, shown.value, filtered.value)
</script>

<template>
    <div>
        <OpsBreadcrumb title="Van Bookings Report" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter
            v-model:from="from" v-model:to="to" :loading="loading" :ready="!!data" :error="error"
            note="Van seat bookings by pickup day. Cancelled bookings are left out. A booking not on a trip yet has no driver or plate."
            @run="run" @excel="excel"
        >
            <UFormField label="Driver"><USelectMenu v-model="driver" :items="drivers" placeholder="All" clear class="w-52" /></UFormField>
            <UFormField label="Plate number"><USelectMenu v-model="plate" :items="plates" placeholder="All" clear class="w-36" /></UFormField>
            <UFormField label="Columns"><USelectMenu v-model="picked" :items="columnItems" value-key="value" multiple placeholder="All" class="w-52" /></UFormField>
        </FleetReportFilter>
        <AppFetching v-if="loading && !data" />
        <template v-if="data">
            <h2 class="mb-4 hidden text-xl font-semibold print:block">Van Bookings: {{ formatDate(data.from) }} to {{ formatDate(data.to) }}</h2>
            <FleetBookingList title="Bookings" :cards="cards" :columns="shown" :rows="filtered" />
        </template>
    </div>
</template>
