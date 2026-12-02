<script setup lang="ts">
import type { CreditDifferenceCells, CreditDifferenceReport, CreditDifferenceRow } from '~/types/reports'
import { CREDIT_DIFFERENCE_HEADERS, creditDifferenceSheets } from '~/utils/creditDifferenceWorkbook'

// Credit Difference Daily (Research/"Daily trip template.xlsx"): per day and bus company, Trips pushed, Platform entry
// (successful gate entries), Differences, and what the entries took from the company's credit. From 01/12/2026, when
// the bus gate moved to v3. GET /bus/reports/credit-difference-daily?from&to&company_id. Permission: bus.reports.read.
useHead({ title: 'Credit Difference Daily' })

const FIRST_DAY = '2026-12-01'
const api = useApi()
const { slug } = useWorkspace()
const options = useBusOptions()
const today = isoDateKL()
const from = ref(isoDateKL(-6) < FIRST_DAY ? FIRST_DAY : isoDateKL(-6))
const to = ref(today)
const companyId = ref<string | undefined>(undefined)
const data = ref<CreditDifferenceReport | null>(null)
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
        data.value = (await api.get<{ data: CreditDifferenceReport }>(api.workspacePath(slug.value, '/bus/reports/credit-difference-daily'), query)).data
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

function saveExcel() {
    const d = data.value
    if (!d) return
    const who = d.company_id ? `-${d.companies[0]?.company ?? d.company_id}` : ''
    downloadXlsx(`Credit Difference Daily${who} ${d.from} to ${d.to}.xlsx`, creditDifferenceSheets(d))
}
const printReport = () => window.print()

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const diffClass = (v: number) => (v > 0 ? 'text-error' : v < 0 ? 'text-warning' : '')
const cols = (c: CreditDifferenceCells) => [n(c.trips), n(c.entries), n(c.differences), n(c.credit_count), rm(c.credit_sen), n(c.season), n(c.errors)]
const rowKey = (r: CreditDifferenceRow) => r.company_id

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
        <OpsBreadcrumb title="Credit Difference Daily" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :min="FIRST_DAY" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Bus operator">
                    <USelectMenu v-model="companyId" :items="operatorItems" value-key="value" placeholder="All operators" class="w-64" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="printReport" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Platform entry counts successful gate entries; Differences = Trips pushed − Platform entry. Trips the operator disabled are not counted.
                From 01/12/2026, when the bus gate moved to the new system.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4" color="error" variant="soft" :title="error" />
        </div>

        <p v-if="loading && !data" class="py-8 text-center text-sm text-muted">Loading…</p>

        <template v-if="data">
            <!-- All days by company -->
            <div :class="card">
                <h3 :class="cardTitle">{{ dmy(data.from) }} – {{ dmy(data.to) }} — by company</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="(h, i) in CREDIT_DIFFERENCE_HEADERS" :key="h" :class="i ? th : thLeft">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="r in data.companies" :key="rowKey(r)" class="border-b border-default">
                                <td :class="tdLeft" class="font-medium">{{ r.company }}</td>
                                <td v-for="(v, i) in cols(r)" :key="i" :class="[td, i === 2 ? diffClass(r.differences) : '']">{{ v }}</td>
                            </tr>
                            <tr v-if="!data.companies.length">
                                <td :colspan="CREDIT_DIFFERENCE_HEADERS.length" class="px-4 py-6 text-center text-dimmed">No trips or entries in this period.</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td v-for="(v, i) in cols(data.totals)" :key="i" :class="td">{{ v }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <!-- One table per day, as the template -->
            <div v-for="day in data.days" :key="day.date" :class="card" class="break-inside-avoid">
                <h3 :class="cardTitle">
                    {{ dmy(day.date) }}
                    <span class="ml-2 text-xs font-normal text-dimmed">Report from TTKLIA system</span>
                </h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="(h, i) in CREDIT_DIFFERENCE_HEADERS" :key="h" :class="i ? th : thLeft">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="r in day.rows" :key="rowKey(r)" class="border-b border-default">
                                <td :class="tdLeft">{{ r.company }}</td>
                                <td v-for="(v, i) in cols(r)" :key="i" :class="[td, i === 2 ? diffClass(r.differences) : '']">{{ v }}</td>
                            </tr>
                            <tr v-if="!day.rows.length">
                                <td :colspan="CREDIT_DIFFERENCE_HEADERS.length" class="px-4 py-6 text-center text-dimmed">No trips or entries.</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td v-for="(v, i) in cols(day.totals)" :key="i" :class="td">{{ v }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
