<script setup lang="ts">
import type { LthRevenueCells, LthRevenueReport } from '~/types/reports'
import { LTH_REVENUE_HEADERS, lthRevenueProfitSen, lthRevenueSheets } from '~/utils/lthRevenueWorkbook'

// LTH Revenue Report, Lalaport only (ttklia-v2 report `chai`): the partner's revenue sheet (v2 "CHAI"), one row per day and a
// TOTAL per month. The system fills buses (arrivals are the drop-off buses the gate let in), departing passengers, bus entry fee, passenger fee and ticket commission; arriving passengers,
// other income and OPEX are for the partner to complete in the Excel file. GET /bus/reports/lth-revenue?from&to.
// Permission: bus.reports.read.
useHead({ title: 'LTH Revenue' })

const api = useApi()
const { slug } = useWorkspace()
const today = isoDateKL()
const from = ref(`${today.slice(0, 7)}-01`)
const to = ref(today)
const data = ref<LthRevenueReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: LthRevenueReport }>(api.workspacePath(slug.value, '/bus/reports/lth-revenue'), { from: from.value, to: to.value })).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

function saveExcel() {
    const d = data.value
    if (d) downloadXlsx(`LTH Revenue Report ${d.from} to ${d.to}.xlsx`, lthRevenueSheets(d))
}
const printReport = () => window.print()

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }).replace(' ', '-')
const cols = (c: LthRevenueCells, total = false) => [n(c.buses), c.buses_arrival === null ? '' : n(c.buses_arrival), n(c.pax), '', rm(c.entry_fee_sen), rm(c.passenger_fee_sen), rm(c.commission_sen),
    '', '', '', total ? rm(lthRevenueProfitSen(c)) : '', total ? rm(Math.round(lthRevenueProfitSen(c) * 0.05)) : '']
const monthDays = (m: LthRevenueReport['months'][number]) => data.value!.days.filter((x) => x.date >= m.from && x.date <= m.to)

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted whitespace-pre-line'
const td = 'border border-default px-3 py-2 text-center tabular-nums text-toned whitespace-nowrap'
const tdTotal = 'border border-default px-3 py-2 text-center tabular-nums font-semibold text-highlighted whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="LTH Revenue" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="printReport" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Buses = departures not cancelled or disabled, one per bus; passengers, passenger fee and ticket commission are paid tickets by travel date.
                Bus arrivals = drop-off buses recorded at the gate, from 17 Dec 2026. Passenger arrivals, Others Income, Manpower and Others are left blank for LTH to fill in the Excel file; Actual Profit there is (A − B), here A only.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <div v-if="data" :class="card">
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr>
                            <th :class="th" colspan="2" />
                            <th :class="th" colspan="2">Number of Buses</th>
                            <th :class="th" colspan="2">Number of Passenger</th>
                            <th :class="th" colspan="4">LTH Income Collection (A)</th>
                            <th :class="th" colspan="2">ASR - OPEX (B)</th>
                            <th :class="th" colspan="2">Profit</th>
                        </tr>
                        <tr>
                            <th v-for="h in LTH_REVENUE_HEADERS" :key="h" :class="th">{{ h }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <template v-for="m in data.months" :key="m.month">
                            <tr v-for="(x, i) in monthDays(m)" :key="x.date">
                                <td v-if="i === 0" :class="td" :rowspan="monthDays(m).length">{{ monthLabel(m.month) }}</td>
                                <td :class="td">{{ dmy(x.date) }}</td>
                                <td v-for="(v, k) in cols(x)" :key="k" :class="td">{{ v }}</td>
                            </tr>
                            <tr class="bg-elevated">
                                <td :class="tdTotal" colspan="2">TOTAL</td>
                                <td v-for="(v, k) in cols(m, true)" :key="k" :class="tdTotal">{{ v }}</td>
                            </tr>
                        </template>
                    </tbody>
                </table>
            </div>
        </div>
    </div>
</template>
