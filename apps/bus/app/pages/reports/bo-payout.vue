<script setup lang="ts">
import type { BusEntryRow as Entry } from '~/types/reports'

// Bus Operator Payout Report: ttklia-v2 admin/bus/reports/bo-payout (All Bus Operators, then per operator Trips,
// Ticket Sales and Summary by travel day), plus one more table per operator: its bus entries at the gate with the time
// of each (user, 2 Dec 2026). GET /bus/reports/bo-payout?from&to&company_id. Permission: bus.reports.read (doc 27).
useHead({ title: 'Bus Operator Payout Report' })

interface Day {
    date?: string
    trips: number
    entered: number
    fee_sen: number
    tickets: number
    sales_sen: number
    terminal_fee_sen: number
    commission_sen: number
    payout_sen: number
    total_payout_sen: number
    entries: number
}
interface TripRow {
    date: string
    time: string
    trip_no: string | null
    plate_number: string | null
    status: string
    platform_charges: string
    payment_status: string
    entered: boolean
    entry_at: string | null
    entry_status: string | null
    entry_message: string | null
}
interface Operator { id: number; name: string; days: Required<Day>[]; totals: Day; trips: TripRow[]; entries: Entry[] }
interface Result { from: string; to: string; company_id: number | null; operators: Operator[]; grand_totals: Day; other_entries: Entry[] }

const api = useApi()
const { slug } = useWorkspace()
const options = useBusOptions()
const today = isoDateKL()
const from = ref(`${today.slice(0, 7)}-01`)
const to = ref(today)
const companyId = ref<string | undefined>(undefined)
const data = ref<Result | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

const operatorItems = computed(() => [{ label: 'All operators', value: '' }, ...options.operators.value])

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        const query: Record<string, string> = { from: from.value, to: to.value }
        if (companyId.value) query.company_id = companyId.value
        data.value = (await api.get<{ data: Result }>(api.workspacePath(slug.value, '/bus/reports/bo-payout'), query)).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(() => {
    options.load('operators')
    run()
})

const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const n = (v: number) => v.toLocaleString('en-MY')
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const neg = (v: number) => (v < 0 ? 'text-error' : '')
const printReport = () => window.print()

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const cardTitle = 'border-b border-default px-4 py-3 text-sm font-semibold text-highlighted'
const headRow = 'border-b border-default bg-elevated'
const footRow = 'border-t border-default bg-elevated font-semibold'
const bodyRow = 'border-b border-default'
const thLeft = 'px-4 py-3 text-left font-medium text-muted whitespace-nowrap'
const th = 'px-4 py-3 text-right font-medium text-muted whitespace-nowrap'
const tdLeft = 'px-4 py-3 text-highlighted whitespace-nowrap'
const td = 'px-4 py-3 text-right tabular-nums text-toned whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Bus Operator Payout Report" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Bus operator">
                    <USelectMenu v-model="companyId" :items="operatorItems" value-key="value" placeholder="All operators" class="w-64" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="printReport" />
            </div>
            <UAlert v-if="error" class="mx-4 mb-4" color="error" variant="soft" :title="error" />
        </div>

        <p v-if="loading && !data" class="py-8 text-center text-sm text-muted">Loading…</p>

        <template v-if="data">
            <p class="mb-4 text-sm text-muted">{{ dmy(data.from) }} – {{ dmy(data.to) }}</p>

            <div v-if="!data.operators.length" :class="card" class="px-4 py-6 text-center text-dimmed">No trips, bookings or bus entries found for this period.</div>

            <!-- All operators -->
            <div v-if="!data.company_id && data.operators.length" :class="card">
                <h3 :class="cardTitle">All Bus Operators</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr :class="headRow">
                                <th :class="thLeft">Bus Operator</th>
                                <th :class="th">Number of Trips</th>
                                <th :class="th">Trips Entered</th>
                                <th :class="th">Tickets Sold</th>
                                <th :class="th">Ticket Sales (RM)</th>
                                <th :class="th">Terminal Fee (RM)</th>
                                <th :class="th">Commission (RM)</th>
                                <th :class="th">Payout (RM)</th>
                                <th :class="th">Platform Fees (RM)</th>
                                <th :class="th">Total Payout (RM)</th>
                                <th :class="th">Bus Entries</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="op in data.operators" :key="op.id" :class="bodyRow">
                                <td :class="tdLeft" class="font-medium">
                                    <a :href="`#op-${op.id}`" class="hover:underline">{{ op.name }}</a>
                                </td>
                                <td :class="td">{{ n(op.totals.trips) }}</td>
                                <td :class="td">{{ n(op.totals.entered) }}</td>
                                <td :class="td">{{ n(op.totals.tickets) }}</td>
                                <td :class="td">{{ rm(op.totals.sales_sen) }}</td>
                                <td :class="td">{{ rm(op.totals.terminal_fee_sen) }}</td>
                                <td :class="td">{{ rm(op.totals.commission_sen) }}</td>
                                <td :class="[td, neg(op.totals.payout_sen)]">{{ rm(op.totals.payout_sen) }}</td>
                                <td :class="td">{{ rm(op.totals.fee_sen) }}</td>
                                <td :class="[td, neg(op.totals.total_payout_sen)]" class="font-semibold">{{ rm(op.totals.total_payout_sen) }}</td>
                                <td :class="td">{{ n(op.totals.entries) }}</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="td">{{ n(data.grand_totals.trips) }}</td>
                                <td :class="td">{{ n(data.grand_totals.entered) }}</td>
                                <td :class="td">{{ n(data.grand_totals.tickets) }}</td>
                                <td :class="td">{{ rm(data.grand_totals.sales_sen) }}</td>
                                <td :class="td">{{ rm(data.grand_totals.terminal_fee_sen) }}</td>
                                <td :class="td">{{ rm(data.grand_totals.commission_sen) }}</td>
                                <td :class="[td, neg(data.grand_totals.payout_sen)]">{{ rm(data.grand_totals.payout_sen) }}</td>
                                <td :class="td">{{ rm(data.grand_totals.fee_sen) }}</td>
                                <td :class="[td, neg(data.grand_totals.total_payout_sen)]">{{ rm(data.grand_totals.total_payout_sen) }}</td>
                                <td :class="td">{{ n(data.grand_totals.entries) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <section v-for="op in data.operators" :id="`op-${op.id}`" :key="op.id" class="break-before-page">
                <h3 class="mb-3 mt-8 text-lg font-semibold text-highlighted">{{ op.name }}</h3>

                <!-- 1. Trips and platform fees -->
                <div :class="card">
                    <h3 :class="cardTitle">{{ op.name }} — Trips</h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead>
                                <tr :class="headRow">
                                    <th :class="thLeft">Date</th>
                                    <th :class="th">Number of Trips</th>
                                    <th :class="th">Trips Entered</th>
                                    <th :class="th">Fee (RM)</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="d in op.days" :key="d.date" :class="bodyRow">
                                    <td :class="tdLeft">{{ dmy(d.date) }}</td>
                                    <td :class="td">{{ n(d.trips) }}</td>
                                    <td :class="td">{{ n(d.entered) }}</td>
                                    <td :class="td">{{ rm(d.fee_sen) }}</td>
                                </tr>
                            </tbody>
                            <tfoot>
                                <tr :class="footRow">
                                    <td :class="tdLeft">Total</td>
                                    <td :class="td">{{ n(op.totals.trips) }}</td>
                                    <td :class="td">{{ n(op.totals.entered) }}</td>
                                    <td :class="td">{{ rm(op.totals.fee_sen) }}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>

                <!-- 2. Ticket sales -->
                <div :class="card">
                    <h3 :class="cardTitle">{{ op.name }} — Ticket Sales</h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead>
                                <tr :class="headRow">
                                    <th :class="thLeft">Date</th>
                                    <th :class="th">Number of Tickets Sold</th>
                                    <th :class="th">Ticket Sales (RM)</th>
                                    <th :class="th">Terminal Fee (RM)</th>
                                    <th :class="th">Commission (RM)</th>
                                    <th :class="th">Payout (RM)</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="d in op.days" :key="d.date" :class="bodyRow">
                                    <td :class="tdLeft">{{ dmy(d.date) }}</td>
                                    <td :class="td">{{ n(d.tickets) }}</td>
                                    <td :class="td">{{ rm(d.sales_sen) }}</td>
                                    <td :class="td">{{ rm(d.terminal_fee_sen) }}</td>
                                    <td :class="td">{{ rm(d.commission_sen) }}</td>
                                    <td :class="[td, neg(d.payout_sen)]">{{ rm(d.payout_sen) }}</td>
                                </tr>
                            </tbody>
                            <tfoot>
                                <tr :class="footRow">
                                    <td :class="tdLeft">Total</td>
                                    <td :class="td">{{ n(op.totals.tickets) }}</td>
                                    <td :class="td">{{ rm(op.totals.sales_sen) }}</td>
                                    <td :class="td">{{ rm(op.totals.terminal_fee_sen) }}</td>
                                    <td :class="td">{{ rm(op.totals.commission_sen) }}</td>
                                    <td :class="[td, neg(op.totals.payout_sen)]">{{ rm(op.totals.payout_sen) }}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>

                <!-- 3. Summary -->
                <div :class="card">
                    <h3 :class="cardTitle">{{ op.name }} — Summary</h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead>
                                <tr :class="headRow">
                                    <th :class="thLeft">Date</th>
                                    <th :class="th">Payout (RM)</th>
                                    <th :class="th">Platform Fees (RM)</th>
                                    <th :class="th">Total Payout (RM)</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="d in op.days" :key="d.date" :class="bodyRow">
                                    <td :class="tdLeft">{{ dmy(d.date) }}</td>
                                    <td :class="[td, neg(d.payout_sen)]">{{ rm(d.payout_sen) }}</td>
                                    <td :class="td">{{ rm(d.fee_sen) }}</td>
                                    <td :class="[td, neg(d.total_payout_sen)]" class="font-semibold">{{ rm(d.total_payout_sen) }}</td>
                                </tr>
                            </tbody>
                            <tfoot>
                                <tr :class="footRow">
                                    <td :class="tdLeft">Total</td>
                                    <td :class="[td, neg(op.totals.payout_sen)]">{{ rm(op.totals.payout_sen) }}</td>
                                    <td :class="td">{{ rm(op.totals.fee_sen) }}</td>
                                    <td :class="[td, neg(op.totals.total_payout_sen)]">{{ rm(op.totals.total_payout_sen) }}</td>
                                </tr>
                            </tfoot>
                        </table>
                        <p class="px-4 py-3 text-xs text-dimmed">Total Payout = Payout − Platform Fees</p>
                    </div>
                </div>

                <!-- 4. Every trip with the bus entry it got (new in v3) -->
                <div :class="card">
                    <h3 :class="cardTitle">
                        {{ op.name }} — Trip List
                        <span class="ml-2 text-xs font-normal text-dimmed">{{ n(op.totals.trips) }} trips, {{ n(op.totals.entered) }} entered</span>
                    </h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead>
                                <tr :class="headRow">
                                    <th :class="thLeft">#</th>
                                    <th :class="thLeft">Date</th>
                                    <th :class="thLeft">Trip Time</th>
                                    <th :class="thLeft">Trip No</th>
                                    <th :class="thLeft">Plate Number</th>
                                    <th :class="thLeft">Trip Status</th>
                                    <th :class="th">Platform Charges</th>
                                    <th :class="thLeft">Payment Status</th>
                                    <th :class="thLeft">Bus Entry</th>
                                    <th :class="thLeft">Entry Message</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(t, i) in op.trips" :key="i" :class="bodyRow">
                                    <td :class="tdLeft">{{ i + 1 }}</td>
                                    <td :class="tdLeft">{{ dmy(t.date) }}</td>
                                    <td :class="tdLeft">{{ t.time }}</td>
                                    <td :class="tdLeft">{{ t.trip_no ?? '' }}</td>
                                    <td :class="tdLeft">{{ t.plate_number ?? '' }}</td>
                                    <td :class="tdLeft" class="capitalize">{{ t.status.replace('_', ' ') }}</td>
                                    <td :class="td">{{ t.platform_charges }}</td>
                                    <td :class="tdLeft">{{ t.payment_status }}</td>
                                    <td :class="tdLeft">
                                        <span v-if="t.entry_at" class="tabular-nums">{{ t.entry_at }}</span>
                                        <span v-else-if="t.entered" class="text-muted">Paid, no gate read</span>
                                        <span v-else class="rounded-full bg-error/10 px-2 py-0.5 text-xs font-medium text-error">No entry</span>
                                    </td>
                                    <td class="px-4 py-3 text-toned">{{ t.entry_message ?? '' }}</td>
                                </tr>
                                <tr v-if="!op.trips.length">
                                    <td colspan="10" class="px-4 py-6 text-center text-dimmed">No trips in this period.</td>
                                </tr>
                            </tbody>
                        </table>
                        <p class="px-4 py-3 text-xs text-dimmed">Platform fees count only trips whose bus came in (a gate entry, or the charge paid).</p>
                    </div>
                </div>

                <!-- 5. Bus entries: every gate entry under this company, with or without a trip (new in v3) -->
                <ReportBusEntries :title="`${op.name} — Bus Entries`" :entries="op.entries" />
            </section>

            <ReportBusEntries
                v-if="data.other_entries.length"
                class="break-before-page"
                title="Bus Entries Without a Matched Operator"
                :entries="data.other_entries"
            />
        </template>
    </div>
</template>
