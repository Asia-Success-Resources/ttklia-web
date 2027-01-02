<script setup lang="ts">
// Density Report, as ttklia-v2's (user, 30 Dec 2026): limo bookings per pickup hour and vehicle type, any range,
// from Genting, to Genting or others; each day's peak hour is marked. GET /reports/fleet-density?from&to&direction.
// Permission: fleet.reports_limo.read (doc 27).
import { densityPeak, hourText, saveDensity, statusText, type FleetDensityData } from '~/utils/fleetReports'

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
/** Each day with its peak; over LONG days a day's table opens on click, and a closed one is not drawn. */
const LONG = 3
const days = computed(() => (data.value?.days ?? []).map((d) => ({ ...d, peak: densityPeak(d.hours), total: d.hours.reduce((t, h) => t + h.total, 0) })))
const open = ref<Record<string, boolean>>({})
const setAll = (on: boolean) => { open.value = Object.fromEntries(days.value.map((d) => [d.date, on])) }
watch(data, () => setAll(days.value.length <= LONG))
const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Density Report" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter
            v-model:from="from" v-model:to="to" :loading="loading" :ready="!!data" :error="error"
            note="Limo bookings by pickup hour. Cancelled bookings are left out. The peak hour of each day is marked."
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
            <div v-if="days.length > 1" class="mb-3 flex justify-end gap-2 print:hidden">
                <UButton label="Open all days" size="sm" color="neutral" variant="outline" @click="setAll(true)" />
                <UButton label="Close all" size="sm" color="neutral" variant="outline" @click="setAll(false)" />
            </div>
            <div v-for="d in days" :key="d.date" class="mb-4 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                <button type="button" class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left" :aria-expanded="!!open[d.date]" @click="open[d.date] = !open[d.date]">
                    <UIcon name="i-bx-chevron-down" class="size-5 transition-transform print:hidden" :class="open[d.date] ? '' : '-rotate-90'" />
                    <span class="text-lg font-semibold text-highlighted">{{ formatDate(d.date) }}</span>
                    <span class="text-sm text-muted">{{ d.total }} bookings</span>
                    <span v-if="d.peak" class="ml-auto text-sm font-medium text-success">Peak {{ hourText(d.peak.hour) }}: {{ d.peak.total }}</span>
                </button>
                <div v-if="open[d.date]" class="mt-3 overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead><tr><th :class="th">Time</th><th :class="th">Total</th><th v-for="c in data.classes" :key="c.vehicle_class" :class="th">{{ statusText(c.vehicle_class) }}</th></tr></thead>
                        <tbody>
                            <tr v-for="h in d.hours" :key="h.hour" :class="h === d.peak ? 'bg-success/10' : ''">
                                <td class="border border-default px-3 py-2 whitespace-nowrap text-toned">{{ hourText(h.hour) }}<UBadge v-if="h === d.peak" label="Peak" color="success" variant="soft" size="sm" class="ml-2" /></td>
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
