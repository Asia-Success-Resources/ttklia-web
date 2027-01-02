<script setup lang="ts">
// Limo report (doc 19): a row per day, which opens to that day's trips (user, 29 Dec 2026: "break down on that day with
// the trips of it"). GET /reports/limo?from&to and /reports/limo-jobs?from&to; Excel has both. Permission:
// fleet.reports_limo.read (doc 27).
import { limoJobsSheet, saveFleetTable, type FleetTable, type FleetTableData, type LimoReportJob } from '~/utils/fleetReports'

useHead({ title: 'Limo report' })
const { from, to, data, error, loading, run } = useFleetReport<FleetTableData>('limo')
const api = useFleetApi()

const table = computed<FleetTable | null>(() => {
    const d = data.value
    return d && {
        title: `${formatDate(d.from)} to ${formatDate(d.to)}`, sheet: 'Limo', heads: ['Day'],
        columns: d.columns.filter((c) => c.kind !== 'text').map((c) => ({ key: c.key, label: c.label, money: c.kind === 'money' })),
        rows: d.rows.map((r) => ({ cells: [formatDate(String(r.label))], figures: r as Record<string, number> })),
    }
})

const open = ref(new Set<number>())
const days = shallowRef<Record<string, LimoReportJob[]>>({})
const busy = ref(false)
watch(data, () => {
    open.value = new Set()
    days.value = {}
})
const day = (row: number) => String(data.value?.rows[row]?.label ?? '')

async function fetchJobs(first: string, last: string): Promise<LimoReportJob[]> {
    return (await api.get<{ data: { jobs: LimoReportJob[] } }>('/reports/limo-jobs', { from: first, to: last })).data.jobs
}
async function toggle(row: number) {
    const next = new Set(open.value)
    if (!next.delete(row)) next.add(row)
    open.value = next
    const d = day(row)
    if (!next.has(row) || days.value[d]) return
    const report = data.value
    try {
        const jobs = await fetchJobs(d, d)
        // The report was run again meanwhile: these rows belong to the old one.
        if (data.value === report) days.value = { ...days.value, [d]: jobs }
    } catch (e) {
        if (data.value !== report) return
        open.value = new Set([...open.value].filter((r) => r !== row))
        error.value = fleetError(e, 'Unable to load the trips of that day.')
    }
}

/** Every trip of the report's days, 90 days a call so a long range does not come as one large answer. */
async function allJobs(d: FleetTableData): Promise<LimoReportJob[]> {
    const jobs: LimoReportJob[] = []
    const add = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
    for (let first = d.from; first <= d.to; first = add(first, 90)) {
        const last = add(first, 89)
        jobs.push(...await fetchJobs(first, last < d.to ? last : d.to))
    }
    return jobs
}
async function withAll(use: (d: FleetTableData, jobs: LimoReportJob[]) => void) {
    const d = data.value
    if (!d) return
    busy.value = true
    try {
        const jobs = await allJobs(d)
        if (data.value === d) use(d, jobs)
        error.value = null
    } catch (e) {
        error.value = fleetError(e, 'Unable to load the trips.')
    } finally {
        busy.value = false
    }
}
const excel = () => withAll((d, jobs) => saveFleetTable('Limo report', d, true, [limoJobsSheet(jobs)]))
const openAll = () => withAll((d, jobs) => {
    const by: Record<string, LimoReportJob[]> = Object.fromEntries(d.rows.map((r) => [String(r.label), []]))
    for (const j of jobs) (by[j.date] ??= []).push(j)
    days.value = by
    open.value = new Set(d.rows.keys())
})
</script>

<template>
    <div>
        <OpsBreadcrumb title="Limo report" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter
            v-model:from="from" v-model:to="to" :loading="loading || busy" :ready="!!data" :error="error"
            note="Limo jobs per day: completed, cancelled, cannot provide (lost revenue) and transferred, with revenue. Revenue includes the SST; a day's SST and revenue count completed jobs only. Driver payout is as Driver payout: commission, waiting pay and toll. Click a day to see its trips; Excel has every trip."
            @run="run" @excel="excel"
        />
        <AppFetching v-if="loading && !data" />
        <FleetReportTable v-if="table" :table="table" :open="open" @toggle="toggle">
            <template #actions>
                <UButton v-if="open.size" label="Close all" size="sm" color="neutral" variant="outline" class="print:hidden" @click="open = new Set()" />
                <UButton v-else-if="table.rows.length" label="Open all days" size="sm" color="neutral" variant="outline" class="print:hidden" :loading="busy" @click="openAll" />
            </template>
            <template #detail="{ row }"><LimoReportJobs :jobs="days[day(row)]" /></template>
        </FleetReportTable>
    </div>
</template>
