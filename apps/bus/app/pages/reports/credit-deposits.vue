<script setup lang="ts">
import type { CreditDepositReport } from '~/types/reports'
import { CREDIT_DEPOSIT_HEADERS, CREDIT_DEPOSIT_SOURCES, creditDepositSheets } from '~/utils/creditDepositWorkbook'

// Credit Deposits (user, 16 Dec 2026): every deposit into the bus operators' credit: top-up requests approved here,
// requests approved on v2 and matched here, admin reloads, and (for the record) requests approved on v2 before the
// import. Totals per source and per operator, then every deposit, newest first.
// GET /bus/reports/credit-deposits?from&to&company_id&source. Permission: bus.reports.read.
useHead({ title: 'Credit Deposits' })

const api = useApi()
const { slug } = useWorkspace()
const options = useBusOptions()
const today = isoDateKL()
const from = ref(`${today.slice(0, 8)}01`)
const to = ref(today)
const companyId = ref<string | undefined>(undefined)
const source = ref<string | undefined>(undefined)
const data = ref<CreditDepositReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
const operatorItems = computed(() => [{ label: 'All operators', value: '' }, ...options.operators.value])
const sourceItems = [
    { label: 'All sources', value: '' },
    { label: 'Top-up request', value: 'request' },
    { label: 'Approved on v2', value: 'v2' },
    { label: 'Admin reload', value: 'admin' },
    { label: 'v2 (before import)', value: 'history' },
]

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        const query: Record<string, string> = { from: from.value, to: to.value }
        if (companyId.value) query.company_id = companyId.value
        if (source.value) query.source = source.value
        data.value = (await api.get<{ data: CreditDepositReport }>(api.workspacePath(slug.value, '/bus/reports/credit-deposits'), query)).data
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
    downloadXlsx(`Credit Deposits${who} ${d.from} to ${d.to}.xlsx`, creditDepositSheets(d))
}
/** The same sheets as the Excel file, as a PDF (utils/pdf). */
function savePdf() {
    const d = data.value
    if (!d) return
    const who = d.company_id ? `-${d.companies[0]?.company ?? d.company_id}` : ''
    downloadPdf(`Credit Deposits${who} ${d.from} to ${d.to}.pdf`, creditDepositSheets(d))
}

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const sourceTone: Record<string, string> = {
    request: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    v2: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
    admin: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    history: 'bg-gray-500/15 text-gray-600 dark:text-gray-400',
}
const sourceLabel = computed(() => Object.fromEntries((data.value?.sources ?? []).map((s) => [s.source, s.label])) as Record<string, string>)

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
        <OpsBreadcrumb title="Credit Deposits" />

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
                <UFormField label="Source">
                    <USelectMenu v-model="source" :items="sourceItems" value-key="value" placeholder="All sources" class="w-52" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
                <UButton label="Save as PDF" icon="i-bx-file" color="neutral" variant="outline" :disabled="!data" @click="savePdf" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Every deposit into the bus operators' credit. v2 (before import): top-up requests approved on v2 before 27/11/2026,
                already inside the opening balance. Credit taken away and gate charges are not deposits and are not listed.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <!-- Totals: all deposits, then each source -->
            <div class="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
                <div class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                    <p class="text-xs text-muted">Total deposits</p>
                    <p class="mt-1 text-xl font-semibold tabular-nums text-highlighted">RM {{ rm(data.totals.amount_sen) }}</p>
                    <p class="text-xs text-dimmed">{{ n(data.totals.count) }} deposits</p>
                </div>
                <div v-for="s in data.sources" :key="s.source" class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                    <p class="text-xs text-muted">{{ s.label }}</p>
                    <p class="mt-1 text-xl font-semibold tabular-nums text-highlighted">RM {{ rm(s.amount_sen) }}</p>
                    <p class="text-xs text-dimmed">{{ n(s.count) }} deposits</p>
                </div>
            </div>

            <!-- By operator -->
            <div :class="card" class="break-inside-avoid">
                <h3 :class="cardTitle">{{ dmy(data.from) }} – {{ dmy(data.to) }} — by operator</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Bus Operator</th>
                                <th :class="th">Deposits</th>
                                <th :class="th">Amount (RM)</th>
                                <th v-for="s in CREDIT_DEPOSIT_SOURCES" :key="s" :class="th">{{ sourceLabel[s] }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="c in data.companies" :key="c.company_id" class="border-b border-default">
                                <td :class="tdLeft" class="font-medium">{{ c.company }}</td>
                                <td :class="td">{{ n(c.count) }}</td>
                                <td :class="td" class="font-medium text-highlighted">{{ rm(c.amount_sen) }}</td>
                                <td v-for="s in CREDIT_DEPOSIT_SOURCES" :key="s" :class="td">{{ rm(c.by_source[s] ?? 0) }}</td>
                            </tr>
                            <tr v-if="!data.companies.length">
                                <td :colspan="3 + CREDIT_DEPOSIT_SOURCES.length" class="px-4 py-6 text-center text-dimmed">No deposits in this period.</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="td">{{ n(data.totals.count) }}</td>
                                <td :class="td">{{ rm(data.totals.amount_sen) }}</td>
                                <td v-for="s in data.sources" :key="s.source" :class="td">{{ rm(s.amount_sen) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <!-- Every deposit -->
            <div :class="card">
                <h3 :class="cardTitle">Deposits</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="(h, i) in CREDIT_DEPOSIT_HEADERS" :key="h" :class="i === 2 ? th : thLeft">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="r in data.rows" :key="r.key" class="border-b border-default">
                                <td :class="tdLeft">{{ r.posted_at ?? '—' }}</td>
                                <td :class="tdLeft" class="font-medium">{{ r.company }}</td>
                                <td :class="td" class="font-medium text-highlighted">{{ rm(r.amount_sen) }}</td>
                                <td :class="tdLeft">{{ r.category ?? '—' }}</td>
                                <td :class="tdLeft">
                                    <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="sourceTone[r.source]">{{ r.source_label }}</span>
                                </td>
                                <td :class="tdLeft">{{ r.bank_reference ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.request_id ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.requested_by ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.requested_at ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.approved_by ?? '—' }}</td>
                                <td class="px-4 py-2.5 text-toned">{{ r.memo ?? '—' }}</td>
                            </tr>
                            <tr v-if="!data.rows.length">
                                <td :colspan="CREDIT_DEPOSIT_HEADERS.length" class="px-4 py-6 text-center text-dimmed">No deposits in this period.</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="tdLeft">{{ n(data.totals.count) }} deposits</td>
                                <td :class="td">{{ rm(data.totals.amount_sen) }}</td>
                                <td :colspan="CREDIT_DEPOSIT_HEADERS.length - 3" />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
