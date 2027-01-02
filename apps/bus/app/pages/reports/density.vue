<script setup lang="ts">
import type { DensityChannel, DensityHour, DensityReport } from '~/types/reports'
import type { XlsxRow } from '../../../../../layers/bus-common/app/utils/xlsx'

// Density Report, as ttklia-v2's (user, 02/01/2027): paid bookings made in each hour by channel, for any range. Each day
// has its own peak hour marked. More than one day starts with all days together; over LONG days, each day's table opens
// on click. GET /bus/reports/density?from&to. Permission: bus.reports.read.
useHead({ title: 'Density Report' })

const api = useApi()
const { slug } = useWorkspace()
const from = ref(isoDateKL())
const to = ref(isoDateKL())
const data = ref<DensityReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: DensityReport }>(api.workspacePath(slug.value, '/bus/reports/density'),
            { from: from.value, to: to.value })).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const CHANNELS: { key: DensityChannel; label: string; note: string; text: string }[] = [
    { key: 'kiosk', label: 'Kiosk', note: 'Bookings made at a kiosk.', text: 'text-blue-600 dark:text-blue-400' },
    { key: 'counter', label: 'Counter', note: 'Bookings made at a counter.', text: 'text-emerald-600 dark:text-emerald-400' },
    { key: 'online', label: 'Online', note: 'Bookings made on the website or app.', text: 'text-purple-600 dark:text-purple-400' },
    { key: 'ota', label: 'QR - OTA', note: 'Bookings sent in by operators and other sellers.', text: 'text-amber-600 dark:text-amber-400' },
]
const LONG = 3
const n = (v: number) => v.toLocaleString('en-MY')
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const hourText = (h: number) => `${String(h).padStart(2, '0')}:00 - ${String(h + 1).padStart(2, '0')}:00`

/** The busiest hour of a table; ties keep the earliest. */
function peakOf(hours: DensityHour[]): DensityHour | null {
    const top = hours.reduce<DensityHour | null>((best, h) => (h.total > (best?.total ?? 0) ? h : best), null)
    return top
}
/** The tables to show: all days together first, then each day, each with its own busiest hour. */
const tables = computed(() => {
    const d = data.value
    if (!d) return []
    const table = (key: string, title: string, hours: DensityHour[]) => ({ key, title, hours, peak: peakOf(hours), total: hours.reduce((t, h) => t + h.total, 0) })
    const days = d.days.map((day) => table(day.date, dmy(day.date), day.hours))
    return days.length === 1 ? days : [table('all', `All ${n(days.length)} days together`, d.hours), ...days]
})
/** The open tables: a closed one is not drawn, so a long range stays quick. */
const open = ref<Record<string, boolean>>({})
watch(data, (d) => { open.value = Object.fromEntries(['all', ...(d && d.days.length <= LONG ? d.days.map((x) => x.date) : [])].map((k) => [k, true])) })
const setAll = (on: boolean) => { open.value = Object.fromEntries(tables.value.map((t) => [t.key, on])) }

const groups = computed(() => {
    const d = data.value
    if (!d) return []
    return [
        { label: 'Overview', cards: [
            { label: 'Total Bookings', value: n(d.total), note: 'Paid bookings and collections in the period.' },
            { label: 'Peak Hour', value: d.max_hour === null ? 'N/A' : hourText(d.max_hour), note: d.max_date ? `On ${dmy(d.max_date)}. Ties keep the earliest hour.` : 'No bookings in the period.' },
            { label: 'Peak Count', value: n(d.max), note: 'Bookings made during that peak hour.' },
            { label: 'Avg/Hour', value: d.average.toFixed(1), note: 'Total bookings spread over every hour in the period, quiet overnight hours included.' },
        ] },
        { label: 'By Channel', cards: CHANNELS.map((c) => ({ label: c.label, value: n(d.channels[c.key]), note: c.note })) },
    ]
})

function saveExcel() {
    const d = data.value
    if (!d) return
    const H = (v: string) => ({ v, s: 'header' as const })
    const I = (v: number) => ({ v, s: 'int' as const })
    const TI = (v: number) => ({ v, s: 'totalInt' as const })
    const P = { v: 'Peak', s: 'total' as const }
    const sum = (hours: DensityHour[], key: 'total' | DensityChannel) => hours.reduce((t, h) => t + h[key], 0)
    const sheet = (name: string, title: string, hours: DensityHour[]) => {
        const peak = peakOf(hours)
        const rows: XlsxRow[] = [
            [{ v: `Density Report ${title}`, s: 'title' }],
            [],
            [H('Time'), H('Total'), ...CHANNELS.map((c) => H(c.label)), H('')],
            ...hours.map((h): XlsxRow => [hourText(h.hour), I(h.total), ...CHANNELS.map((c) => I(h[c.key])), h === peak ? P : '']),
            [{ v: 'Total', s: 'total' }, TI(sum(hours, 'total')), ...CHANNELS.map((c) => TI(sum(hours, c.key)))],
        ]
        return { name, widths: [16, 10, 10, 10, 10, 10, 8], rows }
    }
    const period = `${dmy(d.from)} – ${dmy(d.to)}`
    // One line a day with its peak, and every hour of every day under one header, however long the range is.
    const byDay: XlsxRow[] = d.days.map((day) => {
        const peak = peakOf(day.hours)
        return [dmy(day.date), I(sum(day.hours, 'total')), peak ? hourText(peak.hour) : '', I(peak?.total ?? 0), ...CHANNELS.map((c) => I(sum(day.hours, c.key)))]
    })
    const everyHour: XlsxRow[] = d.days.flatMap((day) => {
        const peak = peakOf(day.hours)
        return day.hours.map((h): XlsxRow => [dmy(day.date), hourText(h.hour), I(h.total), ...CHANNELS.map((c) => I(h[c.key])), h === peak ? P : ''])
    })
    downloadXlsx(`Density Report ${d.from} to ${d.to}.xlsx`, d.days.length === 1
        ? [sheet(dmy(d.days[0]!.date).replaceAll('/', '-'), dmy(d.days[0]!.date), d.days[0]!.hours)]
        : [
                sheet('All days', period, d.hours),
                { name: 'By day', widths: [13, 10, 16, 12, 10, 10, 10, 10], rows: [[{ v: `Density Report ${period}`, s: 'title' }], [],
                    [H('Date'), H('Total'), H('Peak hour'), H('Peak count'), ...CHANNELS.map((c) => H(c.label))], ...byDay] },
                { name: 'Every hour', widths: [13, 16, 10, 10, 10, 10, 10, 8], rows: [[H('Date'), H('Time'), H('Total'), ...CHANNELS.map((c) => H(c.label)), H('')], ...everyHour] },
            ])
}
const printReport = () => window.print()

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const th = 'border border-accented bg-elevated px-4 py-3 text-right font-bold whitespace-nowrap'
const td = 'px-4 py-2.5 text-right tabular-nums'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Density Report" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" class="w-40" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="printReport" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">Paid bookings by the hour they were made. The peak hour of each day is marked.</p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <div v-for="g in groups" :key="g.label" class="mb-6">
                <h4 class="mb-3 text-xs font-semibold tracking-wider text-muted uppercase">{{ g.label }}</h4>
                <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div v-for="c in g.cards" :key="c.label" class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                        <span class="text-xs font-medium text-muted">{{ c.label }}</span>
                        <p class="mt-2 text-lg font-bold tabular-nums text-highlighted">{{ c.value }}</p>
                        <p class="mt-1.5 text-[11px] leading-snug text-dimmed">{{ c.note }}</p>
                    </div>
                </div>
            </div>

            <div v-if="tables.length > 1" class="mb-3 flex justify-end gap-2 print:hidden">
                <UButton label="Open all days" size="sm" color="neutral" variant="outline" @click="setAll(true)" />
                <UButton label="Close all" size="sm" color="neutral" variant="outline" @click="setAll(false)" />
            </div>
            <div v-for="d in tables" :key="d.key" :class="card">
                <button type="button" class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left text-sm" :aria-expanded="!!open[d.key]" @click="open[d.key] = !open[d.key]">
                    <UIcon name="i-bx-chevron-down" class="size-5 transition-transform print:hidden" :class="open[d.key] ? '' : '-rotate-90'" />
                    <span class="font-semibold text-highlighted">{{ d.title }}</span>
                    <span class="text-muted">{{ n(d.total) }} bookings</span>
                    <span v-if="d.peak" class="ml-auto font-medium text-success">Peak {{ hourText(d.peak.hour) }}: {{ n(d.peak.total) }}</span>
                </button>
                <div v-if="open[d.key]" class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="th" class="text-left! text-highlighted">Time</th>
                                <th :class="th" class="text-highlighted">Total</th>
                                <th v-for="c in CHANNELS" :key="c.key" :class="[th, c.text]">{{ c.label }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="h in d.hours" :key="h.hour" class="border-b border-default" :class="d.peak === h ? 'bg-success/10' : ''">
                                <td class="px-4 py-2.5 whitespace-nowrap" :class="d.peak === h ? 'font-semibold text-success' : 'text-highlighted'">
                                    {{ hourText(h.hour) }}
                                    <UBadge v-if="d.peak === h" label="Peak" color="success" variant="soft" size="sm" class="ml-2" />
                                </td>
                                <td :class="[td, d.peak === h ? 'text-success' : 'text-highlighted']" class="font-semibold">{{ n(h.total) }}</td>
                                <td v-for="c in CHANNELS" :key="c.key" :class="td" class="text-toned">{{ n(h[c.key]) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
