<script setup lang="ts">
// Rental Bookings Report, as ttklia-v2's (user, 30 Dec 2026): rentals by the day they were sold, filtered by vehicle
// type, driver and plate, with the columns wanted. GET /reports/rental-bookings?from&to. Permission: fleet.rentals.read.
// v2's sales by payment method are not here: a rental in v3 carries no payment yet.
import { saveBookingList, statusText, tripTime, type ListColumn, type RentalBookingRow } from '~/utils/fleetReports'

useHead({ title: 'Rental Bookings Report' })
const { from, to, data, error, loading, run } = useFleetReport<{ from: string; to: string; cancelled: number; bookings: RentalBookingRow[] }>('rental-bookings')
const columns: ListColumn<RentalBookingRow>[] = [
    { key: 'reference', label: 'Code', value: (r) => r.reference },
    { key: 'sold_at', label: 'Sold At', width: 18, value: (r) => tripTime(r.sold_at) },
    { key: 'starts_at', label: 'From', width: 18, value: (r) => tripTime(r.starts_at) },
    { key: 'ends_at', label: 'To', width: 18, value: (r) => tripTime(r.ends_at) },
    { key: 'client_reference', label: 'Ref No', value: (r) => r.client_reference },
    { key: 'type', label: 'Type', value: (r) => statusText(r.vehicle_class) },
    { key: 'plate', label: 'Plate', value: (r) => r.plates.join(', ') },
    { key: 'driver', label: 'Driver/Customer', width: 28, value: (r) => r.drivers.join(', ') || r.customer },
    { key: 'price', label: 'Fare', kind: 'sen', value: (r) => r.price_sen },
    { key: 'extra', label: 'Add. Charges', kind: 'sen', value: (r) => r.extra_sen },
    { key: 'discount', label: 'Discount', kind: 'sen', value: (r) => r.discount_sen },
    { key: 'sst', label: 'Tax', kind: 'sen', value: (r) => r.sst_sen },
    { key: 'total', label: 'Grand Total', kind: 'sen', value: (r) => r.total_sen },
]
const type = ref<string>()
const types = computed(() => [...new Set((data.value?.bookings ?? []).map((r) => r.vehicle_class))].sort().map((t) => ({ label: statusText(t), value: t })))
const { driver, plate, picked, drivers, plates, columnItems, shown, filtered } = useBookingList(
    () => (data.value?.bookings ?? []).filter((r) => !type.value || r.vehicle_class === type.value), columns)
const cards = computed(() => [
    { label: 'Total Bookings', value: filtered.value.length.toLocaleString('en-MY') },
    { label: 'Total Cancelled (all vehicles)', value: (data.value?.cancelled ?? 0).toLocaleString('en-MY') },
    { label: 'Total Sales', value: formatSen(filtered.value.reduce((n, r) => n + r.total_sen, 0)) },
    { label: 'Vehicle Type', value: type.value ? statusText(type.value) : 'All' },
])
const excel = () => data.value && saveBookingList('Rental Bookings', data.value.from, data.value.to, shown.value, filtered.value)
</script>

<template>
    <div>
        <OpsBreadcrumb title="Rental Bookings Report" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter
            v-model:from="from" v-model:to="to" :loading="loading" :ready="!!data" :error="error"
            note="Rentals by the day they were sold. Cancelled rentals are counted but not listed."
            @run="run" @excel="excel"
        >
            <UFormField label="Vehicle type"><USelectMenu v-model="type" :items="types" value-key="value" placeholder="All" clear class="w-40" /></UFormField>
            <UFormField label="Driver"><USelectMenu v-model="driver" :items="drivers" placeholder="All" clear class="w-52" /></UFormField>
            <UFormField label="Plate number"><USelectMenu v-model="plate" :items="plates" placeholder="All" clear class="w-36" /></UFormField>
            <UFormField label="Columns"><USelectMenu v-model="picked" :items="columnItems" value-key="value" multiple placeholder="All" class="w-52" /></UFormField>
        </FleetReportFilter>
        <AppFetching v-if="loading && !data" />
        <template v-if="data">
            <h2 class="mb-4 hidden text-xl font-semibold print:block">Rental Bookings: {{ formatDate(data.from) }} to {{ formatDate(data.to) }}</h2>
            <FleetBookingList title="Bookings" :cards="cards" :columns="shown" :rows="filtered" />
        </template>
    </div>
</template>
