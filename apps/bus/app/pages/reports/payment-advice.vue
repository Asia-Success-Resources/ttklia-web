<script setup lang="ts">
import type { PaymentAdviceReport } from '~/types/reports'
import { PAYMENT_ADVICE_NOTES, PAYMENT_ADVICE_PAYER, paymentAdviceSheets, salesMonth } from '~/utils/paymentAdviceWorkbook'

// Payment Advice (user, 30 Dec 2026): what one operator is owed for the tickets sold here, ticket by ticket, in the
// layout of the operators' reconciliation sheet. One operator at a time, so each file goes to one operator.
// GET /bus/reports/payment-advice?from&to&company_id. Permission: bus.reports.read.
useHead({ title: 'Payment Advice' })

const api = useApi()
const { slug } = useWorkspace()
const options = useBusOptions()
const today = isoDateKL()
const from = ref(`${today.slice(0, 8)}01`)
const to = ref(today)
const companyId = ref<string | undefined>(undefined)
const data = ref<PaymentAdviceReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
const operator = computed(() => data.value?.operators[0] ?? null)

async function run() {
    if (!slug.value || !from.value || !to.value || !companyId.value) return
    loading.value = true
    error.value = null
    try {
        const query = { from: from.value, to: to.value, company_id: companyId.value }
        data.value = (await api.get<{ data: PaymentAdviceReport }>(api.workspacePath(slug.value, '/bus/reports/payment-advice'), query)).data
    } catch (e) {
        data.value = null
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(() => options.load('operators'))

const fileName = (d: PaymentAdviceReport) => `Payment Advice - ${d.operators[0]?.name} ${d.from} to ${d.to}`
function saveExcel() {
    if (data.value && operator.value) downloadXlsx(`${fileName(data.value)}.xlsx`, paymentAdviceSheets(operator.value, data.value.from, data.value.to))
}
function savePdf() {
    if (data.value && operator.value) downloadPdf(`${fileName(data.value)}.pdf`, paymentAdviceSheets(operator.value, data.value.from, data.value.to, true))
}

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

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
        <OpsBreadcrumb title="Payment Advice" />

        <div :class="card">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Bus operator">
                    <USelectMenu v-model="companyId" :items="options.operators.value" value-key="value" placeholder="Choose an operator" class="w-64" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" :disabled="!companyId" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!operator" @click="saveExcel" />
                <UButton label="Save as PDF" icon="i-bx-file" color="neutral" variant="outline" :disabled="!operator" @click="savePdf" />
            </div>
            <ul class="list-disc px-8 pb-4 text-xs text-muted">
                <li v-for="note in PAYMENT_ADVICE_NOTES" :key="note">{{ note }}</li>
            </ul>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <div v-if="data && !operator" :class="card" class="px-4 py-6 text-center text-dimmed">No tickets sold for this operator in this period.</div>

        <template v-if="data && operator">
            <div :class="card">
                <h3 :class="cardTitle">
                    {{ operator.name }}
                    <span class="ml-2 text-xs font-normal text-dimmed">{{ PAYMENT_ADVICE_PAYER }}, {{ dmy(data.from) }} – {{ dmy(data.to) }}</span>
                </h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Month</th>
                                <th :class="th">Tickets</th>
                                <th :class="th">Ticket fare (RM)</th>
                                <th :class="th">Commission (RM)</th>
                                <th :class="th">Platform charges (RM)</th>
                                <th :class="th">Net amount (RM)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="m in operator.months" :key="m.month" class="border-b border-default">
                                <td :class="tdLeft"><a :href="`#m-${m.month}`" class="hover:underline">{{ salesMonth(m.month) }}</a></td>
                                <td :class="td">{{ n(m.totals.tickets) }}</td>
                                <td :class="td">{{ rm(m.totals.fare_sen) }}</td>
                                <td :class="td">{{ rm(m.totals.commission_sen) }}</td>
                                <td :class="td">{{ rm(m.totals.platform_sen) }}</td>
                                <td :class="td" class="font-semibold">{{ rm(m.totals.net_sen) }}</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft">Grand total</td>
                                <td :class="td">{{ n(operator.totals.tickets) }}</td>
                                <td :class="td">{{ rm(operator.totals.fare_sen) }}</td>
                                <td :class="td">{{ rm(operator.totals.commission_sen) }}</td>
                                <td :class="td">{{ rm(operator.totals.platform_sen) }}</td>
                                <td :class="td">{{ rm(operator.totals.net_sen) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <div v-for="m in operator.months" :id="`m-${m.month}`" :key="m.month" :class="card">
                <h3 :class="cardTitle">{{ salesMonth(m.month) }}</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Date</th>
                                <th :class="thLeft">Ticket</th>
                                <th :class="thLeft">Departure Date</th>
                                <th :class="thLeft">Dept Time</th>
                                <th :class="th">Ticket fare (RM)</th>
                                <th :class="th">Commission (RM)</th>
                                <th :class="th">Platform charges (RM)</th>
                                <th :class="th">Net amount (RM)</th>
                                <th :class="th">Net of the day (RM)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(r, i) in m.rows" :key="i" class="border-b border-default">
                                <td :class="tdLeft">{{ dmy(r.sold_date) }}</td>
                                <td :class="tdLeft">{{ r.ticket }}</td>
                                <td :class="tdLeft">{{ dmy(r.departure_date) }}</td>
                                <td :class="tdLeft">{{ r.departure_time }}</td>
                                <td :class="td">{{ rm(r.fare_sen) }}</td>
                                <td :class="td">{{ rm(r.commission_sen) }}</td>
                                <td :class="td">{{ rm(r.platform_sen) }}</td>
                                <td :class="td">{{ rm(r.net_sen) }}</td>
                                <td :class="td" class="font-semibold">{{ r.day_net_sen === null ? '' : rm(r.day_net_sen) }}</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft" colspan="4">Total</td>
                                <td :class="td">{{ rm(m.totals.fare_sen) }}</td>
                                <td :class="td">{{ rm(m.totals.commission_sen) }}</td>
                                <td :class="td">{{ rm(m.totals.platform_sen) }}</td>
                                <td :class="td">{{ rm(m.totals.net_sen) }}</td>
                                <td :class="td">{{ rm(m.totals.net_sen) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
