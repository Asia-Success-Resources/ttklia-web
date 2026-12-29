<script setup lang="ts">
// Full Detail Report (user, 29 Dec 2026): every limo booking and van trip of a period with its charges and driver pay,
// the totals and breakdowns, Excel and print, as the bus app's Full Complete Report. GET /reports/fleet-full?from&to.
// Permission: fleet.reports_limo.read, fleet.reports_ggm_daily.read and fleet.reports_drivers.read (doc 27).
import { FLEET_COLUMNS, FLEET_OUTCOME, FLEET_SERVICE, fleetFullTables, saveFleetFull, type FleetFullData } from '~/utils/fleetReports'

useHead({ title: 'Full Detail Report' })
const { from, to, data, error, loading, run } = useFleetReport<FleetFullData>('fleet-full')

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const cards = computed(() => FLEET_COLUMNS.map((c) => ({ label: c.label.replace(' (RM)', ''), value: c.money ? `RM ${rm(data.value!.totals[c.key])}` : n(data.value!.totals[c.key]) })))
const tables = computed(() => (data.value ? fleetFullTables(data.value) : []))

const PAGE = 50
const page = ref(1)
watch(data, () => { page.value = 1 })
const shown = computed(() => (data.value?.jobs ?? []).slice((page.value - 1) * PAGE, page.value * PAGE))

const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap'
const tdL = 'border border-default px-3 py-2 text-left text-toned'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Full Detail Report" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter
            v-model:from="from" v-model:to="to" :loading="loading" :ready="!!data" :error="error"
            note="Limo by pickup day, van by service day. Limo revenue counts completed bookings only; van revenue counts every trip not cancelled. Driver pay is as Driver payout: commission, waiting pay and toll."
            @run="run" @excel="data && saveFleetFull(data)"
        />
        <AppFetching v-if="loading && !data" />
        <template v-if="data">
            <h2 class="mb-4 hidden text-xl font-semibold print:block">Fleet Full Detail Report: {{ formatDate(data.from) }} to {{ formatDate(data.to) }}</h2>
            <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
                <div v-for="c in cards" :key="c.label" class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                    <span class="text-xs text-muted">{{ c.label }}</span>
                    <p class="mt-2 text-lg font-semibold tabular-nums text-highlighted">{{ c.value }}</p>
                </div>
            </div>
            <FleetReportTable v-for="t in tables" :key="t.title" :table="t" />

            <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                <h3 class="mb-3 text-lg font-semibold text-highlighted">Jobs ({{ n(data.jobs.length) }})</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead><tr><th v-for="h in ['Pickup', 'Service', 'Reference', 'Client', 'Guest', 'From', 'To', 'Pax', 'Result', 'Total', 'Revenue', 'Cancellation', 'Third party', 'Driver pay']" :key="h" :class="th">{{ h }}</th></tr></thead>
                        <tbody>
                            <tr v-for="j in shown" :key="`${j.service}${j.id}`">
                                <td :class="tdL" class="whitespace-nowrap">{{ formatDate(j.date) }} {{ j.time }}</td>
                                <td :class="tdL">{{ FLEET_SERVICE[j.service] }}</td>
                                <td :class="tdL" class="whitespace-nowrap">{{ j.reference }}</td>
                                <td :class="tdL">{{ j.client ?? '—' }}</td>
                                <td :class="tdL">{{ j.guest_name ?? '—' }}</td>
                                <td :class="tdL">{{ j.from ?? '—' }}</td>
                                <td :class="tdL">{{ j.to ?? '—' }}</td>
                                <td :class="td">{{ j.pax }}</td>
                                <td :class="tdL">{{ FLEET_OUTCOME[j.outcome] }}</td>
                                <td :class="td">{{ rm(j.amount_sen) }}</td>
                                <td :class="td">{{ rm(j.revenue_sen) }}</td>
                                <td :class="td">{{ rm(j.cancellation_sen) }}</td>
                                <td :class="td">{{ rm(j.third_party_sen) }}</td>
                                <td :class="td">{{ rm(j.driver_pay_sen) }}</td>
                            </tr>
                            <tr v-if="!data.jobs.length"><td colspan="14" class="px-4 py-8 text-center text-muted">Nothing in this period.</td></tr>
                        </tbody>
                    </table>
                </div>
                <UPagination v-if="data.jobs.length > PAGE" v-model:page="page" :total="data.jobs.length" :items-per-page="PAGE" class="mt-3 print:hidden" />
            </div>
        </template>
    </div>
</template>
