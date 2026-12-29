<script setup lang="ts">
// Trips (user, 29 Dec 2026): a row per car and driver sent on a limo booking or van trip, by day, driver and vehicle,
// Excel and print. GET /reports/fleet-trips?from&to. Permission: fleet.reports_limo.read or fleet.reports_ggm_daily.read
// (doc 27); a user with one of them sees that service only.
import { FLEET_LEG, FLEET_SERVICE, fleetTripTables, saveFleetTrips, statusText, tripTime, type FleetTripsData } from '~/utils/fleetReports'

useHead({ title: 'Trips report' })
const { from, to, data, error, loading, run } = useFleetReport<FleetTripsData>('fleet-trips')
const tables = computed(() => (data.value ? fleetTripTables(data.value.trips) : []))
const note = computed(() => {
    const only = data.value?.services.length === 1 ? ` Your role shows ${FLEET_SERVICE[data.value.services[0]!].toLowerCase()} trips only.` : ''
    return `One row per car and driver, so a job with two cars has two rows. Jobs cancelled, not provided or transferred are left out. Km is worked out from the odometer readings.${only}`
})

const PAGE = 50
const page = ref(1)
watch(data, () => { page.value = 1 })
const shown = computed(() => (data.value?.trips ?? []).slice((page.value - 1) * PAGE, page.value * PAGE))

const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap'
const tdL = 'border border-default px-3 py-2 text-left text-toned'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Trips" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter v-model:from="from" v-model:to="to" :loading="loading" :ready="!!data" :error="error" :note="note" @run="run" @excel="data && saveFleetTrips(data)" />
        <AppFetching v-if="loading && !data" />
        <template v-if="data">
            <h2 class="mb-4 hidden text-xl font-semibold print:block">Fleet Trips: {{ formatDate(data.from) }} to {{ formatDate(data.to) }}</h2>
            <FleetReportTable v-for="t in tables" :key="t.title" :table="t" />

            <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                <h3 class="mb-3 text-lg font-semibold text-highlighted">Trips ({{ data.trips.length.toLocaleString('en-MY') }})</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead><tr><th v-for="h in ['Pickup', 'Service', 'Reference', 'Client', 'From', 'To', 'Pax', 'Plate', 'Driver', 'Way', 'Status', 'Started', 'Completed', 'Km']" :key="h" :class="th">{{ h }}</th></tr></thead>
                        <tbody>
                            <tr v-for="(t, i) in shown" :key="i">
                                <td :class="tdL" class="whitespace-nowrap">{{ formatDate(t.date) }} {{ t.time }}</td>
                                <td :class="tdL">{{ FLEET_SERVICE[t.service] }}</td>
                                <td :class="tdL" class="whitespace-nowrap">{{ t.reference }}</td>
                                <td :class="tdL">{{ t.client ?? '—' }}</td>
                                <td :class="tdL">{{ t.from ?? '—' }}</td>
                                <td :class="tdL">{{ t.to ?? '—' }}</td>
                                <td :class="td">{{ t.pax }}</td>
                                <td :class="tdL" class="whitespace-nowrap">{{ t.plate_no ?? '—' }}</td>
                                <td :class="tdL">{{ t.driver_name ?? '—' }}</td>
                                <td :class="tdL">{{ t.leg ? FLEET_LEG[t.leg] : '—' }}</td>
                                <td :class="tdL">{{ statusText(t.car_status ?? t.status) }}</td>
                                <td :class="tdL" class="whitespace-nowrap">{{ tripTime(t.started_at) || '—' }}</td>
                                <td :class="tdL" class="whitespace-nowrap">{{ tripTime(t.completed_at) || '—' }}</td>
                                <td :class="td">{{ t.km ?? '—' }}</td>
                            </tr>
                            <tr v-if="!data.trips.length"><td colspan="14" class="px-4 py-8 text-center text-muted">Nothing in this period.</td></tr>
                        </tbody>
                    </table>
                </div>
                <UPagination v-if="data.trips.length > PAGE" v-model:page="page" :total="data.trips.length" :items-per-page="PAGE" class="mt-3 print:hidden" />
            </div>
        </template>
    </div>
</template>
