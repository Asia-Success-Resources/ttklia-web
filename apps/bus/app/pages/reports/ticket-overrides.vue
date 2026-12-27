<script setup lang="ts">
import type { XlsxRow } from '../../../../../layers/bus-common/app/utils/xlsx'

// Ticket Override Issuance Report (user, 17/12/2026: "ticket override issuance report where covers which operator,
// reference number keyed in, trip no, one who input and the time the trip departed"): every collection issued with the
// counter's Override, including v2's. GET /bus/reports/ticket-overrides?from&to&company_id. Permission: bus.reports.read.
useHead({ title: 'Ticket Override Issuance' })

interface Row {
    issued_at: string | null; company_id: number | null; operator: string | null; reference: string | null; trip_no: string | null
    departs_at: string | null; destination: string | null; seat_no: string | null; passenger: string | null; counter: string | null
    issued_by: string | null; status: string
}
interface Operator { company_id: number | null; operator: string; overrides: number }
interface Report { from: string; to: string; rows: Row[]; operators: Operator[]; companies: { id: number; name: string }[]; total: number }

const api = useApi()
const { slug } = useWorkspace()
const from = ref(isoDateKL())
const to = ref(isoDateKL())
const companyId = ref<number | undefined>(undefined)
const data = ref<Report | null>(null)
const companies = ref<{ id: number; name: string }[]>([])
const error = ref<string | null>(null)
const loading = ref(false)
const picked = ref<number | null | undefined>(undefined)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: Report }>(api.workspacePath(slug.value, '/bus/reports/ticket-overrides'),
            { from: from.value, to: to.value, ...(companyId.value ? { company_id: companyId.value } : {}) })).data
        companies.value = data.value.companies
        picked.value = undefined
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const companyItems = computed(() => [{ label: 'All', value: undefined }, ...companies.value.map((c) => ({ label: c.name, value: c.id }))])
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const dmyTime = (v: string | null) => (v ? `${dmy(v.slice(0, 10))} ${v.slice(11, 16)}` : '—')
const shown = computed(() => (data.value?.rows ?? []).filter((r) => picked.value === undefined || r.company_id === picked.value))

function saveExcel() {
    const d = data.value
    if (!d) return
    const H = (v: string) => ({ v, s: 'header' as const })
    const title = `Ticket Override Issuance ${dmy(d.from)} – ${dmy(d.to)}`
    const ops: XlsxRow[] = [
        [{ v: title, s: 'title' }],
        ['Bus operator', 'Overrides'].map(H),
        ...d.operators.map((o): XlsxRow => [o.operator, { v: o.overrides, s: 'int' }]),
        [{ v: 'Total', s: 'total' }, { v: d.total, s: 'totalInt' }],
    ]
    const rows: XlsxRow[] = [
        [{ v: title, s: 'title' }],
        ['Issued at', 'Bus operator', 'Reference keyed in', 'Trip no', 'Trip departed', 'Destination', 'Seat', 'Passenger', 'Counter', 'Input by', 'Status'].map(H),
        ...d.rows.map((r): XlsxRow => [dmyTime(r.issued_at), r.operator ?? '', r.reference ?? '', r.trip_no ?? '', dmyTime(r.departs_at), r.destination ?? '',
            r.seat_no ?? '', r.passenger ?? '', r.counter ?? '', r.issued_by ?? '', r.status]),
    ]
    downloadXlsx(`Ticket Override Issuance ${d.from} to ${d.to}.xlsx`, [
        { name: 'By operator', widths: [32, 12], rows: ops },
        { name: 'Overrides', widths: [17, 28, 20, 12, 17, 18, 7, 24, 16, 22, 10], rows },
    ])
}

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const cardTitle = 'border-b border-default px-4 py-3 text-sm font-semibold text-highlighted'
const thLeft = 'border border-accented bg-elevated px-4 py-3 text-left font-bold text-highlighted whitespace-nowrap'
const th = 'border border-accented bg-elevated px-4 py-3 text-right font-bold text-highlighted whitespace-nowrap'
const tdLeft = 'px-4 py-2.5 text-highlighted whitespace-nowrap'
const td = 'px-4 py-2.5 text-right tabular-nums text-toned whitespace-nowrap'
const footRow = 'border-t border-default bg-elevated font-semibold'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Ticket Override Issuance" />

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
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">Collections issued with Override at the counter (trip keyed in by staff), by the time they were issued.</p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <div :class="card">
                <h3 :class="cardTitle">{{ dmy(data.from) }} – {{ dmy(data.to) }} — {{ data.total }} override tickets</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="th">Overrides</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr
                                v-for="o in data.operators"
                                :key="o.company_id ?? 0"
                                class="cursor-pointer border-b border-default hover:bg-elevated/50"
                                :class="picked === o.company_id ? 'bg-primary/5' : ''"
                                @click="picked = picked === o.company_id ? undefined : o.company_id"
                            >
                                <td :class="tdLeft" class="font-medium">{{ o.operator }}</td>
                                <td :class="td" class="font-medium text-highlighted">{{ o.overrides }}</td>
                            </tr>
                            <tr v-if="!data.operators.length">
                                <td colspan="2" class="px-4 py-6 text-center text-dimmed">No override tickets in this period.</td>
                            </tr>
                        </tbody>
                        <tfoot v-if="data.operators.length">
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="td">{{ data.total }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <div v-if="data.rows.length" :class="card">
                <h3 :class="cardTitle">
                    Override tickets{{ picked !== undefined ? ` — ${data.operators.find((o) => o.company_id === picked)?.operator ?? ''}` : '' }} ({{ shown.length }})
                    <span class="ml-2 font-normal text-muted">Click an operator above to see only theirs.</span>
                </h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Issued at</th>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="thLeft">Reference keyed in</th>
                                <th :class="thLeft">Trip no</th>
                                <th :class="thLeft">Trip departed</th>
                                <th :class="thLeft">Destination</th>
                                <th :class="thLeft">Seat</th>
                                <th :class="thLeft">Passenger</th>
                                <th :class="thLeft">Counter</th>
                                <th :class="thLeft">Input by</th>
                                <th :class="thLeft">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(r, i) in shown" :key="i" class="border-b border-default">
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(r.issued_at) }}</td>
                                <td :class="tdLeft">{{ r.operator ?? '—' }}</td>
                                <td :class="tdLeft" class="font-mono">{{ r.reference ?? '—' }}</td>
                                <td :class="tdLeft" class="font-mono">{{ r.trip_no ?? '—' }}</td>
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(r.departs_at) }}</td>
                                <td :class="tdLeft">{{ r.destination ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.seat_no ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.passenger ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.counter ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.issued_by ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.status }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
