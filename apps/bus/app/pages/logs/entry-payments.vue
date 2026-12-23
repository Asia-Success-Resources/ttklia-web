<script setup lang="ts">
import type { EntryPaymentReport, EntryPaymentRow } from '~/types/reports'
import type { XlsxRow } from '../../../../../layers/bus-common/app/utils/xlsx'

// Bus Entry Payments (user, 15/12/2026: "in the bus entry log for payment, add a report with the card no and transaction
// date with which operator and bus plate number and amount paying"): buses refused at the entry gate that then paid at
// the terminal (TNG or bank card at the car park's Exit-201, or the gate's payment terminal). A car park payment that
// matched no refused bus is not in the payments. Under them, every card tried there, refused ones too, with the last
// plate scanned before it (user, 23/12/2026). GET /bus/reports/entry-payments?from&to&q.
// Permission: bus.logs_entries.read or bus.reports.read.
useHead({ title: 'Bus Entry Payments' })

const api = useApi()
const { slug } = useWorkspace()
const from = ref(isoDateKL())
const to = ref(isoDateKL())
const search = ref('')
const data = ref<EntryPaymentReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: EntryPaymentReport }>(api.workspacePath(slug.value, '/bus/reports/entry-payments'),
            { from: from.value, to: to.value, ...(search.value.trim() ? { q: search.value.trim() } : {}) })).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const rm = (v: number) => `RM ${v.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
// "2026-12-15 14:52:21" -> "15/12/2026 14:52:21"
const dmyTime = (v: string | null) => (v ? `${dmy(v.slice(0, 10))} ${v.slice(11, 19)}` : '—')
const dash = (v: string | null) => v || '—'

const HEADERS = ['Transaction date', 'Card no', 'Method', 'Bus operator', 'Plate number', 'Amount (RM)', 'Due (RM)', 'Reference', 'Gate entry']
function saveExcel() {
    const d = data.value
    if (!d) return
    const H = (v: string) => ({ v, s: 'header' as const })
    const line = (p: EntryPaymentRow): XlsxRow => [dmyTime(p.paid_at), p.card_no ?? '', p.method ?? '', p.operator || 'Not registered', p.plate_number ?? '',
        { v: p.amount, s: 'money' as const }, p.due === null ? '' : { v: p.due, s: 'money' as const }, p.reference ?? '', dmyTime(p.entry_at)]
    const rows: XlsxRow[] = [
        [{ v: `Bus Entry Payments — ${dmy(d.from)} – ${dmy(d.to)}`, s: 'title' }],
        HEADERS.map(H),
        ...d.payments.map(line),
        [{ v: 'Total', s: 'total' }, { v: `${d.totals.count} payments`, s: 'total' }, { v: '', s: 'total' }, { v: '', s: 'total' },
            { v: '', s: 'total' }, { v: d.totals.amount, s: 'totalMoney' as const }, { v: '', s: 'total' }, { v: '', s: 'total' }, { v: '', s: 'total' }],
    ]
    downloadXlsx(`Bus Entry Payments ${d.from} to ${d.to}.xlsx`, [{ name: 'Payments', widths: [20, 20, 10, 28, 14, 12, 10, 16, 20], rows },
        { name: 'Cards tried', widths: [20, 20, 10, 10, 34, 14, 28, 12, 16, 20], rows: [
            ['Tried at', 'Card no', 'Method', 'Result', 'Terminal message', 'Plate number', 'Bus operator', 'Amount (RM)', 'Reference', 'Plate scanned at'].map(H),
            ...d.attempts.map((a): XlsxRow => [dmyTime(a.attempted_at), a.card_no, a.method ?? '', a.result, a.message ?? '', a.plate_number ?? '', a.operator ?? '',
                a.amount === null ? '' : { v: a.amount, s: 'money' as const }, a.reference, a.entry_at ? dmyTime(a.entry_at) : '']),
        ] }])
}
const printReport = () => window.print()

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
        <OpsBreadcrumb title="Bus Entry Payments" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Search">
                    <UInput v-model="search" placeholder="Plate, operator, card or reference" icon="i-bx-search" class="w-64" @keyup.enter="run" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="printReport" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Buses refused at the entry gate that then paid at the terminal. Card no: the TNG card number, or the bank card's
                first 6 and last 4 digits. A car park payment that matched no refused bus is only under Cards tried.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <div v-if="data" :class="card">
            <h3 :class="cardTitle">
                {{ dmy(data.from) }} – {{ dmy(data.to) }} — {{ data.totals.count }} payments, {{ rm(data.totals.amount) }}
                <span v-for="m in data.totals.by_method" :key="m.method" class="ml-3 font-normal text-muted">{{ m.method }}: {{ m.count }} ({{ rm(m.amount) }})</span>
            </h3>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr>
                            <th :class="thLeft">Transaction date</th>
                            <th :class="thLeft">Card no</th>
                            <th :class="thLeft">Method</th>
                            <th :class="thLeft">Bus operator</th>
                            <th :class="thLeft">Plate number</th>
                            <th :class="th">Amount</th>
                            <th :class="thLeft">Reference</th>
                            <th :class="thLeft">Gate entry</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="p in data.payments" :key="`${p.reference}-${p.paid_at}`" class="border-b border-default">
                            <td :class="tdLeft" class="tabular-nums">{{ dmyTime(p.paid_at) }}</td>
                            <td :class="tdLeft" class="font-mono">{{ dash(p.card_no) }}</td>
                            <td :class="tdLeft">{{ dash(p.method) }}</td>
                            <td :class="tdLeft" class="font-medium">
                                <!-- A bus not registered to an operator: a red pill, to follow up later (user, 17/12/2026). -->
                                <template v-if="p.operator">{{ p.operator }}</template>
                                <UBadge v-else label="Not registered" color="error" variant="soft" />
                            </td>
                            <td :class="tdLeft">{{ dash(p.plate_number) }}</td>
                            <td :class="td" class="font-semibold text-highlighted">
                                {{ rm(p.amount) }}
                                <!-- The car park terminal took another amount than the entry was due (22/12/2026). -->
                                <div v-if="p.due !== null" class="text-xs font-normal text-warning">due {{ rm(p.due) }}</div>
                            </td>
                            <td :class="tdLeft" class="text-muted">{{ dash(p.reference) }}</td>
                            <td :class="tdLeft" class="tabular-nums text-muted">{{ dmyTime(p.entry_at) }}</td>
                        </tr>
                        <tr v-if="!data.payments.length">
                            <td colspan="8" class="px-4 py-6 text-center text-dimmed">No payments in this period.</td>
                        </tr>
                    </tbody>
                    <tfoot>
                        <tr :class="footRow">
                            <td :class="tdLeft" colspan="5">Total ({{ data.totals.count }})</td>
                            <td :class="td">{{ rm(data.totals.amount) }}</td>
                            <td colspan="2" />
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>

        <div v-if="data" :class="card">
            <h3 :class="cardTitle">
                Cards tried — {{ data.attempts.length }}
                <span class="ml-3 font-normal text-muted">Every card tapped at the terminal, with the last bus plate scanned in the 15 minutes before it.</span>
            </h3>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr>
                            <th v-for="h in ['Tried at', 'Card no', 'Method', 'Result', 'Plate number', 'Bus operator']" :key="h" :class="thLeft">{{ h }}</th>
                            <th :class="th">Amount</th>
                            <th :class="thLeft">Reference</th>
                            <th :class="thLeft">Plate scanned at</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="a in data.attempts" :key="a.reference" class="border-b border-default">
                            <td :class="tdLeft" class="tabular-nums">{{ dmyTime(a.attempted_at) }}</td>
                            <td :class="tdLeft" class="font-mono">{{ a.card_no }}</td>
                            <td :class="tdLeft">{{ dash(a.method) }}</td>
                            <td :class="tdLeft">
                                <UBadge :label="a.result" :color="a.result === 'Paid' ? 'success' : 'error'" variant="soft" />
                                <span v-if="a.result === 'Refused' && a.message" class="ml-2 text-xs text-muted">{{ a.message }}</span>
                            </td>
                            <td :class="tdLeft" class="font-medium">{{ dash(a.plate_number) }}</td>
                            <td :class="tdLeft">{{ dash(a.operator) }}</td>
                            <td :class="td">{{ a.amount === null ? '—' : rm(a.amount) }}</td>
                            <td :class="tdLeft" class="text-muted">{{ a.reference }}</td>
                            <td :class="tdLeft" class="tabular-nums text-muted">{{ dmyTime(a.entry_at) }}</td>
                        </tr>
                        <tr v-if="!data.attempts.length">
                            <td colspan="9" class="px-4 py-6 text-center text-dimmed">No cards tried in this period.</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    </div>
</template>
