<script setup lang="ts">
import type { BusEntryRow as Entry } from '~/types/reports'

// Bus Operator Payout Report: ttklia-v2 admin/bus/reports/bo-payout (All Bus Operators, then per operator Trips,
// Ticket Sales and Summary by travel day), plus one more table per operator: its bus entries at the gate with the time
// of each (user, 2 Dec 2026). GET /bus/reports/bo-payout?from&to&company_id. Permission: bus.reports.read (doc 27).
useHead({ title: 'Bus Operator Payout Report' })

interface Day {
    date?: string
    trips: number
    fee_sen: number
    tickets: number
    sales_sen: number
    terminal_fee_sen: number
    commission_sen: number
    payout_sen: number
    total_payout_sen: number
    entries: number
}
interface Operator { id: number; name: string; days: Required<Day>[]; totals: Day; entries: Entry[] }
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
const neg = (v: number) => (v < 0 ? 'text-red-500' : '')
const printReport = () => window.print()

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const cardTitle = 'border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90'
const headRow = 'border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/50'
const footRow = 'border-t border-gray-200 bg-gray-50 font-semibold dark:border-gray-700 dark:bg-gray-800/50'
const bodyRow = 'border-b border-gray-100 dark:border-gray-800'
const thLeft = 'px-4 py-3 text-left font-medium text-gray-600 dark:text-gray-400 whitespace-nowrap'
const th = 'px-4 py-3 text-right font-medium text-gray-600 dark:text-gray-400 whitespace-nowrap'
const tdLeft = 'px-4 py-3 text-gray-800 dark:text-white/80 whitespace-nowrap'
const td = 'px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300 whitespace-nowrap'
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

        <p v-if="loading && !data" class="py-8 text-center text-sm text-gray-500">Loading…</p>

        <template v-if="data">
            <p class="mb-4 text-sm text-gray-500">{{ dmy(data.from) }} – {{ dmy(data.to) }}</p>

            <div v-if="!data.operators.length" :class="card" class="px-4 py-6 text-center text-gray-400">No trips, bookings or bus entries found for this period.</div>

            <!-- All operators -->
            <div v-if="!data.company_id && data.operators.length" :class="card">
                <h3 :class="cardTitle">All Bus Operators</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr :class="headRow">
                                <th :class="thLeft">Bus Operator</th>
                                <th :class="th">Number of Trips</th>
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
                <h3 class="mb-3 mt-8 text-lg font-semibold text-gray-800 dark:text-white/90">{{ op.name }}</h3>

                <!-- 1. Trips and platform fees -->
                <div :class="card">
                    <h3 :class="cardTitle">{{ op.name }} — Trips</h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead>
                                <tr :class="headRow">
                                    <th :class="thLeft">Date</th>
                                    <th :class="th">Number of Trips</th>
                                    <th :class="th">Fee (RM)</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="d in op.days" :key="d.date" :class="bodyRow">
                                    <td :class="tdLeft">{{ dmy(d.date) }}</td>
                                    <td :class="td">{{ n(d.trips) }}</td>
                                    <td :class="td">{{ rm(d.fee_sen) }}</td>
                                </tr>
                            </tbody>
                            <tfoot>
                                <tr :class="footRow">
                                    <td :class="tdLeft">Total</td>
                                    <td :class="td">{{ n(op.totals.trips) }}</td>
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
                        <p class="px-4 py-3 text-xs text-gray-400">Total Payout = Payout − Platform Fees</p>
                    </div>
                </div>

                <!-- 4. Bus entries (new in v3) -->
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
