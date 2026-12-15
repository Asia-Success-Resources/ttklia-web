<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Credit Logs, as ttklia-v2's bus operator portal (bo.ttklia.com): the company's credit movements (company-credit-logs,
// own company only) and the Credit Logs report (Reports, the one report operators could run): a period and Save as
// Excel. Columns as v2: Date, Type, Amount, Old Balance, New Balance, Reference, By. An operator running from more
// than one terminal picks the terminal (one credit wallet each).
// GET /api/operator-portal/credit/logs?bus_company&from&to (ttklia-api). Permission: operator.credit.read.
useHead({ title: 'Credit Logs' })

interface Company { bus_company: number; name: string; terminal: string | null; balance_sen: number | null }
interface Log extends Record<string, unknown> {
    uuid: string
    entry_type: string
    category: string | null
    memo: string | null
    amount_sen: number
    old_balance_sen: number
    new_balance_sen: number
    posted_by: string | null
    posted_at: string
}

const api = useApi()
const toast = useToast()
const companies = ref<Company[]>([])
const company = ref<string | undefined>()
const from = ref('')
const to = ref('')

const rm = (sen: number | null | undefined) => sen == null ? '-' : `RM ${(sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const ENTRY: Record<string, string> = { wallet_topup: 'Top-up', wallet_deduction: 'Deduction', gate_charge: 'Entry charge', legacy_catchup: 'Brought forward', payout: 'Payout' }
const typeOf = (l: Log) => ENTRY[l.entry_type] ?? l.entry_type
const when = (iso: string) => klTime(iso, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

const columns: TableColumn<Log>[] = [
    { id: 'date', header: 'Date', cell: ({ row }) => when(row.original.posted_at) },
    { id: 'type', header: 'Type', cell: ({ row }) => h(resolveComponent('UBadge'), { label: typeOf(row.original), color: row.original.amount_sen >= 0 ? 'success' : 'error', variant: 'soft' }) },
    { id: 'amount', header: 'Amount', cell: ({ row }) => h('span', { class: row.original.amount_sen >= 0 ? 'text-success' : 'text-error' }, `${row.original.amount_sen >= 0 ? '+' : '−'}${rm(Math.abs(row.original.amount_sen))}`) },
    { id: 'old', header: 'Old Balance', cell: ({ row }) => rm(row.original.old_balance_sen) },
    { id: 'new', header: 'New Balance', cell: ({ row }) => rm(row.original.new_balance_sen) },
    { id: 'reference', header: 'Reference', cell: ({ row }) => row.original.memo ?? '-' },
    { id: 'by', header: 'By', cell: ({ row }) => row.original.posted_by ?? 'System' },
]

const search = ref('')
const query = () => ({ bus_company: company.value, from: from.value || undefined, to: to.value || undefined })
const list = useApiList<Log>({ search, path: '/operator-portal/credit/logs', query })
watch([company, from, to], () => list.load())

const companyItems = computed(() => companies.value.map((c) => ({ label: `${c.name}${c.terminal ? ` · ${c.terminal}` : ''}`, value: String(c.bus_company) })))
const chosenCompany = computed(() => companies.value.find((c) => String(c.bus_company) === company.value))
onMounted(async () => {
    try {
        const res = await api.get<{ data: Company[] }>('/operator-portal/credit')
        companies.value = (Array.isArray(res?.data) ? res.data : [])
    } catch {
        companies.value = []
    }
    if (companies.value[0]) company.value = String(companies.value[0].bus_company)
    else list.load()
})

// Save as Excel (v2 Credit Logs report): every movement in the period, oldest first, with totals.
const exporting = ref(false)
async function exportExcel() {
    exporting.value = true
    try {
        const rows: Log[] = []
        for (let page = 1; page <= 500; page++) {
            const res = await api.get<{ data: Log[]; meta?: { last_page: number } }>('/operator-portal/credit/logs', { ...query(), q: search.value.trim() || undefined, page, limit: 100 })
            rows.push(...(res?.data ?? []))
            if (!res?.meta || page >= res.meta.last_page) break
        }
        rows.reverse()
        const added = rows.filter((r) => r.amount_sen > 0).reduce((s, r) => s + r.amount_sen, 0)
        const used = rows.filter((r) => r.amount_sen < 0).reduce((s, r) => s - r.amount_sen, 0)
        const name = chosenCompany.value ? `${chosenCompany.value.name}${chosenCompany.value.terminal ? ` (${chosenCompany.value.terminal})` : ''}` : 'Credit'
        const period = from.value || to.value ? `${from.value || '…'} to ${to.value || '…'}` : 'All dates'
        downloadXlsx(`credit-logs-${from.value || 'start'}-to-${to.value || 'today'}.xlsx`, [{
            name: 'Credit Logs',
            widths: [18, 16, 14, 14, 14, 40, 20],
            rows: [
                [{ v: `Credit Logs: ${name}`, s: 'title' }],
                [period],
                [],
                ['Date', 'Type', 'Amount (RM)', 'Old Balance (RM)', 'New Balance (RM)', 'Reference', 'By'].map((v) => ({ v, s: 'header' as const })),
                ...rows.map((r) => [when(r.posted_at), typeOf(r), { v: r.amount_sen / 100, s: 'cellMoney' as const }, { v: r.old_balance_sen / 100, s: 'cellMoney' as const }, { v: r.new_balance_sen / 100, s: 'cellMoney' as const }, r.memo ?? '', r.posted_by ?? 'System']),
                [],
                [{ v: 'Topped up', s: 'total' }, '', { v: added / 100, s: 'totalMoney' }],
                [{ v: 'Used', s: 'total' }, '', { v: -used / 100, s: 'totalMoney' }],
            ],
        }])
        toast.add({ title: `${rows.length} movements exported`, color: 'success' })
    } catch (e) {
        toast.add({ title: 'Unable to export', description: toProblem(e)?.detail ?? 'Please try again.', color: 'error' })
    } finally {
        exporting.value = false
    }
}
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Credit Logs"
        subject="credit movement"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        @page="list.load"
    >
        <template #actions>
            <USelect v-if="companyItems.length > 1" v-model="company" :items="companyItems" class="w-64" aria-label="Terminal" />
            <UInput v-model="from" type="date" aria-label="From" title="From" />
            <UInput v-model="to" type="date" aria-label="To" title="To" />
            <UButton label="Save as Excel" icon="i-bx-download" color="neutral" variant="outline" :loading="exporting" @click="exportExcel" />
        </template>
        <template #table>
            <div v-if="chosenCompany" class="px-5 py-3 text-sm text-muted">
                Balance now: <span class="font-semibold text-highlighted">{{ rm(chosenCompany.balance_sen) }}</span>
            </div>
            <UTable :data="list.rows.value" :columns="columns" :loading="list.pending.value" empty="No credit movements yet.">
                <template v-if="list.pending.value" #empty><AppFetching /></template>
            </UTable>
        </template>
    </OpsListPage>
</template>
