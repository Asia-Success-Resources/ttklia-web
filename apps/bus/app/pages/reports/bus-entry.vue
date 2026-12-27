<script setup lang="ts">
import type { XlsxRow } from '../../../../../layers/bus-common/app/utils/xlsx'

// Bus Entry Report (user, 17/12/2026: "Add also Bus Entry report from v2"): ttklia-v2's Bus Entry Report. The bus
// entry logs of a period, one operator or all, with a count per status, in one table or one per operator, status or
// day. GET /bus/reports/bus-entry?from&to&company_id. Permission: bus.reports.read or bus.logs_entries.read.
useHead({ title: 'Bus Entry Report' })

interface Log {
    input: string | null; plate_number: string | null; company: string | null; status: string; status_group: string; message: string | null
    trip_time: string | null; express_type: string | null; platform_charges: number | null; payment_status: string | null; created_at: string | null
}
interface Report { from: string; to: string; company: string | null; logs: Log[]; status_counts: Record<string, number>; companies: { id: number; name: string }[] }

const api = useApi()
const { slug } = useWorkspace()
const from = ref(isoDateKL())
const to = ref(isoDateKL())
const companyId = ref<number | undefined>(undefined)
const groupBy = ref<'none' | 'company' | 'status' | 'date'>('none')
const data = ref<Report | null>(null)
const companies = ref<{ id: number; name: string }[]>([])
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: Report }>(api.workspacePath(slug.value, '/bus/reports/bus-entry'),
            { from: from.value, to: to.value, ...(companyId.value ? { company_id: companyId.value } : {}) })).data
        companies.value = data.value.companies
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const companyItems = computed(() => [{ label: 'All', value: undefined }, ...companies.value.map((c) => ({ label: c.name, value: c.id }))])
const groupItems = [{ label: 'None', value: 'none' }, { label: 'Company', value: 'company' }, { label: 'Status', value: 'status' }, { label: 'Date', value: 'date' }]
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const dmyTime = (v: string | null) => (v ? `${dmy(v.slice(0, 10))} ${v.slice(11, 19)}` : '—')
const dayName = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })
const STATUS_ORDER = ['Success', 'Error — Insufficient Balance', 'Error', 'Other']

const groups = computed(() => {
    const logs = data.value?.logs ?? []
    if (groupBy.value === 'none') return [{ name: 'Bus Entry Logs', logs }]
    const key = (l: Log) => groupBy.value === 'company' ? (l.company || 'Unknown') : groupBy.value === 'status' ? l.status_group : (l.created_at ?? '').slice(0, 10)
    const map = new Map<string, Log[]>()
    for (const l of logs) map.set(key(l), [...(map.get(key(l)) ?? []), l])
    const names = [...map.keys()]
    if (groupBy.value === 'status') names.sort((a, b) => STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b))
    else names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    return names.map((n) => ({ name: groupBy.value === 'date' ? `${dmy(n)} (${dayName(n)})` : n, logs: map.get(n)! }))
})

const badge = (g: string) => (g === 'Success' ? 'success' : g === 'Error' ? 'error' : g === 'Other' ? 'neutral' : 'warning') as 'success' | 'error' | 'neutral' | 'warning'

function saveExcel() {
    const d = data.value
    if (!d) return
    const H = (v: string) => ({ v, s: 'header' as const })
    const title = `Bus Entry Report${d.company ? ` — ${d.company}` : ''} ${dmy(d.from)} – ${dmy(d.to)}`
    const head = ['#', 'Input', 'Plate Number', 'Company', 'Status', 'Message', 'Trip Time', 'Express Type', 'Platform Charges', 'Payment Status', 'Created At'].map(H)
    const rows: XlsxRow[] = [[{ v: title, s: 'title' }], [`Total entries: ${d.logs.length}`, ...Object.entries(d.status_counts).map(([k, n]) => `${k}: ${n}`)]]
    for (const g of groups.value) {
        rows.push([], [{ v: `${g.name} (${g.logs.length})`, s: 'title' }], head)
        g.logs.forEach((l, i) => rows.push([{ v: i + 1, s: 'int' }, l.input ?? '', l.plate_number ?? '', l.company ?? '', l.status, l.message ?? '', l.trip_time ?? '',
            l.express_type ?? '', l.platform_charges === null ? '' : { v: l.platform_charges, s: 'money' }, l.payment_status ?? '', dmyTime(l.created_at)]))
    }
    downloadXlsx(`Bus Entry Report ${d.from} to ${d.to}.xlsx`, [{ name: 'Bus Entry', widths: [6, 14, 14, 30, 10, 50, 10, 14, 14, 14, 20], rows }])
}

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const cardTitle = 'border-b border-default px-4 py-3 text-sm font-semibold text-highlighted'
const thLeft = 'border border-accented bg-elevated px-4 py-3 text-left font-bold text-highlighted whitespace-nowrap'
const th = 'border border-accented bg-elevated px-4 py-3 text-right font-bold text-highlighted whitespace-nowrap'
const tdLeft = 'px-4 py-2.5 text-highlighted whitespace-nowrap'
const td = 'px-4 py-2.5 text-right tabular-nums text-toned whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Bus Entry Report" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Bus operator">
                    <USelectMenu v-model="companyId" :items="companyItems" placeholder="All" value-key="value" class="w-64" />
                </UFormField>
                <UFormField label="Group by">
                    <USelect v-model="groupBy" :items="groupItems" class="w-36" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
            </div>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <div :class="card">
                <h3 :class="cardTitle">Summary</h3>
                <div class="flex flex-wrap gap-6 px-4 py-4 text-sm">
                    <div><span class="text-muted">Bus Operator:</span> <span class="font-semibold text-highlighted">{{ data.company || 'All' }}</span></div>
                    <div><span class="text-muted">Period:</span> <span class="font-semibold text-highlighted">{{ dmy(data.from) }} – {{ dmy(data.to) }}</span></div>
                    <div><span class="text-muted">Total Entries:</span> <span class="font-semibold text-highlighted">{{ data.logs.length.toLocaleString() }}</span></div>
                    <div v-for="(n, s) in data.status_counts" :key="s"><span class="text-muted">{{ s }}:</span> <span class="font-semibold text-highlighted">{{ n.toLocaleString() }}</span></div>
                </div>
            </div>

            <div v-if="!data.logs.length" :class="card" class="px-4 py-6 text-center text-dimmed">No bus entry logs found for this period.</div>

            <div v-for="g in data.logs.length ? groups : []" :key="g.name" :class="card">
                <h3 :class="cardTitle">
                    {{ g.name }}
                    <span class="ml-2 text-xs font-normal text-dimmed">{{ g.logs.length.toLocaleString() }} {{ g.logs.length === 1 ? 'entry' : 'entries' }}</span>
                </h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">#</th>
                                <th :class="thLeft">Input</th>
                                <th :class="thLeft">Plate Number</th>
                                <th :class="thLeft">Company</th>
                                <th :class="thLeft">Status</th>
                                <th :class="thLeft">Message</th>
                                <th :class="thLeft">Trip Time</th>
                                <th :class="thLeft">Express Type</th>
                                <th :class="th">Platform Charges</th>
                                <th :class="thLeft">Payment Status</th>
                                <th :class="thLeft">Created At</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(l, i) in g.logs" :key="i" class="border-b border-default">
                                <td :class="tdLeft">{{ i + 1 }}</td>
                                <td :class="tdLeft" class="font-mono">{{ l.input ?? '—' }}</td>
                                <td :class="tdLeft" class="font-mono">{{ l.plate_number ?? '—' }}</td>
                                <td :class="tdLeft">{{ l.company ?? '—' }}</td>
                                <td :class="tdLeft"><UBadge :color="badge(l.status_group)" variant="subtle" :label="l.status" /></td>
                                <td class="px-4 py-2.5 text-toned">{{ l.message ?? '' }}</td>
                                <td :class="tdLeft">{{ l.trip_time ?? '—' }}</td>
                                <td :class="tdLeft">{{ l.express_type ?? '—' }}</td>
                                <td :class="td">{{ l.platform_charges === null ? '—' : l.platform_charges.toFixed(2) }}</td>
                                <td :class="tdLeft">{{ l.payment_status ?? '—' }}</td>
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(l.created_at) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
