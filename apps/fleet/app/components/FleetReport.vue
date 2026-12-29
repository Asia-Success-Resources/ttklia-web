<script setup lang="ts">
// A fleet report (doc 19): pick the days (default this month), see the table with a total row, save it as Excel or print
// it, as the bus reports. GET /reports/{report}?from&to (ttklia-api ReportController). Money columns come in sen.
import { saveFleetTable, type FleetTable, type FleetTableData } from '~/utils/fleetReports'

const props = defineProps<{ report: 'ggm-daily' | 'limo' | 'drivers'; title: string; note?: string }>()
const { from, to, data, error, loading, run } = useFleetReport<FleetTableData>(props.report)

const days = props.report !== 'drivers'
const table = computed<FleetTable | null>(() => {
    const d = data.value
    if (!d) return null
    const texts = d.columns.filter((c) => c.kind === 'text')
    return {
        title: `${formatDate(d.from)} to ${formatDate(d.to)}`, sheet: props.title, heads: texts.map((c) => c.label),
        columns: d.columns.filter((c) => c.kind !== 'text').map((c) => ({ key: c.key, label: c.label, money: c.kind === 'money' })),
        rows: d.rows.map((r) => ({ cells: texts.map((c, i) => (!i && days ? formatDate(String(r[c.key])) : String(r[c.key] ?? ''))), figures: r as Record<string, number> })),
    }
})
</script>

<template>
    <div>
        <OpsBreadcrumb :title="props.title" :parent="{ label: 'Reports', to: '/reports' }" />
        <FleetReportFilter v-model:from="from" v-model:to="to" :loading="loading" :ready="!!data" :error="error" :note="props.note" @run="run" @excel="data && saveFleetTable(props.title, data, days)" />
        <AppFetching v-if="loading && !data" />
        <FleetReportTable v-if="table" :table="table" />
    </div>
</template>
