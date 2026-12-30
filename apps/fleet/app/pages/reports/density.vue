<script setup lang="ts">
// Density Report, as ttklia-v2's (user, 30 Dec 2026): limo bookings per pickup hour and vehicle type, two days at most,
// from Genting, to Genting or others; the busiest hour is highlighted. GET /reports/fleet-density?from&to&direction.
// Permission: fleet.reports_limo.read (doc 27).
import { hourText, saveDensity, statusText, type FleetDensityData } from '~/utils/fleetReports'

useHead({ title: 'Density Report' })
const DIRECTIONS = [{ label: 'All', value: 'all' }, { label: 'From Genting', value: 'from_genting' }, { label: 'To Genting', value: 'to_genting' }, { label: 'Others', value: 'others' }]
const direction = ref('all')
const { from, to, data, error, loading, run } = useFleetReport<FleetDensityData>('fleet-density',
    { today: true, query: () => ({ direction: direction.value === 'all' ? undefined : direction.value }) })
watch(direction, run)

const cards = computed(() => {
    const d = data.value
    if (!d) return []
    return [
        { label: 'Total Bookings', value: d.total.toLocaleString('en-MY') },
        { label: 'Maximum Density', value: d.max_hour === null ? '0' : `${d.max} @ ${hourText(d.max_hour)}`, sub: d.max_date ? formatDate(d.max_date) : '' },
        { label: 'Average Density', value: d.average.toFixed(2), sub: 'bookings an hour' },
        ...d.classes.map((c) => ({ label: `Total ${statusText(c.vehicle_class)}`, value: c.count.toLocaleString('en-MY'), sub: '' })),
    ]
})
const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Density Report" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter
            v-model:from="from" v-model:to="to" :loading="loading" :ready="!!data" :error="error"
            note="Limo bookings by pickup hour, at most 2 days. Cancelled bookings are left out. The busiest hour is highlighted."
            @run="run" @excel="data && saveDensity(data)"
        >
            <UFormField label="Direction"><USelect v-model="direction" :items="DIRECTIONS" class="w-40" /></UFormField>
        </FleetReportFilter>
        <AppFetching v-if="loading && !data" />
        <template v-if="data">
            <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
                <div v-for="c in cards" :key="c.label" class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                    <span class="text-xs text-muted">{{ c.label }}</span>
                    <p class="mt-2 text-lg font-semibold tabular-nums text-highlighted">{{ c.value }}</p>
                    <span v-if="c.sub" class="text-xs text-muted">{{ c.sub }}</span>
                </div>
            </div>
            <div v-for="d in data.days" :key="d.date" class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                <h3 class="mb-3 text-lg font-semibold text-highlighted">{{ formatDate(d.date) }}</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead><tr><th :class="th">Time</th><th :class="th">Total</th><th v-for="c in data.classes" :key="c.vehicle_class" :class="th">{{ statusText(c.vehicle_class) }}</th></tr></thead>
                        <tbody>
                            <tr v-for="h in d.hours" :key="h.hour" :class="h.total && h.total === data.max ? 'bg-warning/10' : ''">
                                <td class="border border-default px-3 py-2 whitespace-nowrap text-toned">{{ hourText(h.hour) }}</td>
                                <td :class="td" class="font-semibold">{{ h.total }}</td>
                                <td v-for="(n, i) in h.classes" :key="i" :class="td">{{ n }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
