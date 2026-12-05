<script setup lang="ts">
import type { ChaiCells, ChaiReport } from '~/types/reports'
import { CHAI_HEADERS, chaiProfitSen, chaiSheets } from '~/utils/chaiWorkbook'

// LTH Revenue Report (CHAI), Lalaport only (ttklia-v2 report `chai`): the partner's CHAI sheet, one row per day and a
// TOTAL per month. The system fills buses, passengers, bus entry fee, passenger fee and ticket commission; arrivals,
// other income and OPEX are for the partner to complete in the Excel file. GET /bus/reports/chai?from&to.
// Permission: bus.reports.read.
useHead({ title: 'LTH Revenue (CHAI)' })

const api = useApi()
const { slug } = useWorkspace()
const today = isoDateKL()
const from = ref(`${today.slice(0, 7)}-01`)
const to = ref(today)
const data = ref<ChaiReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: ChaiReport }>(api.workspacePath(slug.value, '/bus/reports/chai'), { from: from.value, to: to.value })).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

function saveExcel() {
    const d = data.value
    if (d) downloadXlsx(`LTH Revenue Report CHAI ${d.from} to ${d.to}.xlsx`, chaiSheets(d))
}
const printReport = () => window.print()

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }).replace(' ', '-')
const cols = (c: ChaiCells, total = false) => [n(c.buses), '', n(c.pax), '', rm(c.entry_fee_sen), rm(c.passenger_fee_sen), rm(c.commission_sen),
    '', '', '', total ? rm(chaiProfitSen(c)) : '', total ? rm(Math.round(chaiProfitSen(c) * 0.05)) : '']
const monthDays = (m: ChaiReport['months'][number]) => data.value!.days.filter((x) => x.date >= m.from && x.date <= m.to)

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted whitespace-pre-line'
const td = 'border border-default px-3 py-2 text-center tabular-nums text-toned whitespace-nowrap'
const tdTotal = 'border border-default px-3 py-2 text-center tabular-nums font-semibold text-highlighted whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="LTH Revenue (CHAI)" />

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
                Arrivals, Others Income, Manpower and Others are left blank for LTH to fill in the Excel file; Actual Profit there is (A − B), here A only.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4" color="error" variant="soft" :title="error" />
        </div>

        <p v-if="loading && !data" class="py-8 text-center text-sm text-muted">Loading…</p>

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
                            <th v-for="h in CHAI_HEADERS" :key="h" :class="th">{{ h }}</th>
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
