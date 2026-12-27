<script setup lang="ts">
import type { CommissionCells, CommissionReport } from '~/types/reports'
import { commissionSheets, commissionTitle, costColumns, counterRows, pnlBridge, ticketSalesSen } from '~/utils/commissionWorkbook'

// Full Complete Report (renamed from Commission Report, user 17 Dec 2026; user, 14 Dec 2026): ttklia-v2's "Commissions Report" and "Commission Report (With Commercial
// Charge)" merged into one, with a switch to take the commercial charge in or leave it out. Overview cards and the
// Per Operator table come from the old report; the Sales Report, the BO Payout Report and the PnL from the new one.
// GET /bus/reports/commissions?from&to&commercial_charge=0|1. Permission: bus.reports.read.
const api = useApi()
const { slug } = useWorkspace()
const today = isoDateKL()
const from = ref(`${today.slice(0, 7)}-01`)
const to = ref(today)
// Off by default (user, 22 Dec 2026: "make it off by default instead of on").
const withCommercial = ref(false)
const data = ref<CommissionReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
const tripsOpen = ref(false)
const showCheckins = ref(false)
const showUnpriced = ref(false)

const title = computed(() => commissionTitle(data.value ? data.value.commercial_charge : withCommercial.value))
useHead({ title })

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: CommissionReport }>(api.workspacePath(slug.value, '/bus/reports/commissions'),
            { from: from.value, to: to.value, commercial_charge: withCommercial.value ? 1 : 0 })).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)
// The switch changes the report's figures, so run it again at once.
watch(withCommercial, () => { if (data.value) run() })

function saveExcel() {
    const d = data.value
    if (d) downloadXlsx(`${commissionTitle(d.commercial_charge)} ${d.from} to ${d.to}.xlsx`, commissionSheets(d))
}
const printReport = () => window.print()

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

const cc = computed(() => !!data.value?.commercial_charge)
const t = computed(() => data.value!.totals)
const soldRoutes = computed(() => data.value?.routes.filter((r) => r.display_price_sen !== null) ?? [])
const checkinRoutes = computed(() => data.value?.routes.filter((r) => r.display_price_sen === null) ?? [])
const sumCheckins = (k: 'tickets' | 'checkin_pax' | 'checkin_sen' | 'revenue_sen') => checkinRoutes.value.reduce((s, r) => s + r[k], 0)

interface Card { label: string; value: string; icon: string; tone?: 'error' | 'success'; onClick?: () => void }
const TYPE_LABEL = { adult: 'Adult', child: 'Child', senior: 'Senior', oku: 'OKU' } as const
const CHANNEL_LABEL = { counter: 'Counter', kiosk: 'Kiosk', online: 'Online', ota: 'QR - OTA' } as const
const CHANNEL_ICON = { counter: 'i-bx-store', kiosk: 'i-bx-desktop', online: 'i-bx-globe', ota: 'i-bx-qr' } as const
const groups = computed<{ label: string; cards: Card[] }[]>(() => {
    const x = t.value
    const p = data.value!.passengers
    return [
        { label: 'Overview', cards: [
            { label: 'Total Ticket Sales (fare less discount)', value: `RM ${rm(ticketSalesSen(x))}`, icon: 'i-bx-cart' },
            { label: 'Total Commission', value: `RM ${rm(x.commission_sen)}`, icon: 'i-bx-receipt' },
            { label: 'Total Collected (incl. fees and collections)', value: `RM ${rm(x.sales_sen)}`, icon: 'i-bx-dollar-circle' },
            { label: 'Total Bookings', value: `${n(x.bookings)} (Pax: ${n(x.bookings_pax)})`, icon: 'i-bx-book' },
            { label: 'Number of Collections (incl OTA)', value: `${n(x.collections)} (Pax: ${n(x.collections_pax)})`, icon: 'i-bx-tickets' },
            { label: 'Terminal Fees', value: `RM ${rm(x.terminal_fee_sen)}`, icon: 'i-bx-chip' },
            { label: 'QR Fees', value: `RM ${rm(x.qr_fee_sen)}`, icon: 'i-bx-qr' },
            { label: 'Cancelled', value: `${n(x.cancelled)} bookings`, icon: 'i-bx-x-circle', tone: x.cancelled ? 'error' : undefined },
        ] },
        { label: 'What Total Collected Is Made Of', cards: costColumns(data.value!.commercial_charge)
            .filter((c) => c.key !== 'pax' && c.key !== 'amount_sen')
            .map((c) => ({ label: c.label, value: `RM ${rm(data.value!.costs.total[c.key])}`, icon: c.icon, tone: c.key === 'ttklia_sen' ? 'success' as const : undefined })) },
        { label: 'Passengers', cards: [
            { label: 'Total Passengers', value: n(p.total), icon: 'i-bx-group' },
            { label: 'Purchase Pax', value: n(p.purchase), icon: 'i-bx-cart' },
            { label: 'Collection Pax', value: n(p.collection), icon: 'i-bx-tickets' },
            ...(['adult', 'child', 'senior', 'oku'] as const).filter((k) => p.by_type.purchase[k] + p.by_type.collection[k] > 0 || k === 'adult')
                .map((k) => ({ label: `${TYPE_LABEL[k]} (Purchase ${n(p.by_type.purchase[k])} · Collection ${n(p.by_type.collection[k])})`, value: n(p.by_type.purchase[k] + p.by_type.collection[k]), icon: 'i-bx-user' })),
            ...(['counter', 'kiosk', 'online', 'ota'] as const).filter((k) => p.by_channel.purchase[k] + p.by_channel.collection[k] > 0)
                .map((k) => ({ label: `${CHANNEL_LABEL[k]} Pax (Purchase ${n(p.by_channel.purchase[k])} · Collection ${n(p.by_channel.collection[k])})`, value: n(p.by_channel.purchase[k] + p.by_channel.collection[k]), icon: CHANNEL_ICON[k] })),
        ] },
        { label: 'Commission & Payout', cards: [
            { label: 'Total Commission', value: `RM ${rm(x.commission_sen)}`, icon: 'i-bx-receipt' },
            ...(cc.value ? [{ label: `Commercial Charge (Tickets sold: ${n(data.value?.commercial.pax ?? 0)})`, value: `RM ${rm(x.commercial_charge_sen)}`, icon: 'i-bx-briefcase' }] : []),
            { label: 'Payout', value: `RM ${rm(x.payout_sen)}`, icon: 'i-bx-arrow-left-right', tone: 'success' as const },
            { label: 'Debt by BO', value: `RM ${rm(x.debt_sen)}`, icon: 'i-bx-alert-circle', tone: x.debt_sen ? 'error' as const : undefined },
        ] },
        { label: 'Payment Breakdown', cards: [
            { label: 'Cash', value: `RM ${rm(x.cash_sen)}`, icon: 'i-bx-dollar-circle' },
            { label: 'Card', value: `RM ${rm(x.card_sen)}`, icon: 'i-bx-credit-card' },
            { label: 'e-Wallet (TNG / QR)', value: `RM ${rm(x.ewallet_sen)}`, icon: 'i-bx-qr-scan' },
            ...(x.wallet_sen ? [{ label: 'TTKLIA Wallet', value: `RM ${rm(x.wallet_sen)}`, icon: 'i-bx-wallet' }] : []),
            { label: 'Online', value: `RM ${rm(x.online_payment_sen)}`, icon: 'i-bx-globe' },
            { label: 'Other', value: `RM ${rm(x.other_payment_sen)}`, icon: 'i-bx-dots-horizontal-rounded' },
            { label: 'Pending Payment', value: `RM ${rm(x.pending_sen)}`, icon: 'i-bx-clock' },
        ] },
        { label: 'Collections Revenue', cards: [
            { label: 'Total Collections Rev', value: `RM ${rm(x.counter_collection_sen + x.kiosk_collection_sen + x.online_collection_sen + x.ota_collection_sen)}`, icon: 'i-bx-receipt' },
            { label: `Counter (Pax: ${n(x.counter_collection_pax)})`, value: `RM ${rm(x.counter_collection_sen)}`, icon: 'i-bx-store' },
            { label: `Kiosk (Pax: ${n(x.kiosk_collection_pax)})`, value: `RM ${rm(x.kiosk_collection_sen)}`, icon: 'i-bx-desktop' },
            { label: `Online (Pax: ${n(x.online_collection_pax)})`, value: `RM ${rm(x.online_collection_sen)}`, icon: 'i-bx-globe' },
            { label: `QR - OTA, incl. terminal fees (Pax: ${n(x.ota_collection_pax)})`, value: `RM ${rm(x.ota_collection_sen)}`, icon: 'i-bx-qr' },
        ] },
        { label: 'Operations', cards: [
            { label: 'Total Trips', value: `${n(x.trips)} trips`, icon: 'i-bx-bus', onClick: () => { tripsOpen.value = true } },
            { label: 'Platform Charges', value: `RM ${rm(x.platform_charge_sen)}`, icon: 'i-bx-server' },
            { label: 'Platform Charges (Paid via Credit)', value: `RM ${rm(x.platform_charge_paid_sen)}`, icon: 'i-bx-check-circle' },
            { label: 'Platform Charges (Unpaid)', value: `RM ${rm(x.platform_charge_unpaid_sen)}`, icon: 'i-bx-alert-circle', tone: x.platform_charge_unpaid_sen ? 'error' as const : undefined },
        ] },
        { label: 'Platform Fees (Bus Entries)', cards: [
            { label: `Total (Entries: ${n(x.entry_deduction_count + x.entry_terminal_count)})`, value: `RM ${rm(x.entry_fee_sen)}`, icon: 'i-bx-arrow-in-right-square-half' },
            { label: `Credit Deduction (Entries: ${n(x.entry_deduction_count)})`, value: `RM ${rm(x.entry_deduction_sen)}`, icon: 'i-bx-wallet' },
            { label: `Terminal Payment (Entries: ${n(x.entry_terminal_count)})`, value: `RM ${rm(x.entry_terminal_sen)}`, icon: 'i-bx-credit-card' },
        ] },
    ]
})

// Per Operator (v2 Commissions Report): columns that are zero for every operator are hidden, as v2.
type Col = { label: string; get: (o: CommissionCells) => string; always?: boolean; key?: keyof CommissionCells }
const opCols = computed<Col[]>(() => {
    const all: Col[] = [
        { label: 'Bookings', get: (o) => `${n(o.bookings)} (Pax: ${n(o.bookings_pax)})`, always: true },
        { label: 'Collections', get: (o) => `${n(o.collections)} (Pax: ${n(o.collections_pax)})`, always: true },
        { label: 'Total Ticket Sales', get: (o) => rm(ticketSalesSen(o)), always: true },
        { label: 'Total Collected', get: (o) => rm(o.sales_sen), always: true },
        { label: 'Cash', get: (o) => rm(o.cash_sen), key: 'cash_sen' },
        { label: 'Card', get: (o) => rm(o.card_sen), key: 'card_sen' },
        { label: 'e-Wallet', get: (o) => rm(o.ewallet_sen), key: 'ewallet_sen' },
        { label: 'TTKLIA Wallet', get: (o) => rm(o.wallet_sen), key: 'wallet_sen' },
        { label: 'Online', get: (o) => rm(o.online_payment_sen), key: 'online_payment_sen' },
        { label: 'Other', get: (o) => rm(o.other_payment_sen), key: 'other_payment_sen' },
        { label: 'Pending Revenue', get: (o) => rm(o.pending_sen), key: 'pending_sen' },
        { label: 'Total Commission', get: (o) => rm(o.commission_sen), always: true },
        ...(cc.value ? [{ label: 'Commercial Charge', get: (o: CommissionCells) => rm(o.commercial_charge_sen), always: true }] : []),
        { label: 'Collections Rev (Counter)', get: (o) => `${rm(o.counter_collection_sen)} (Pax: ${n(o.counter_collection_pax)})`, key: 'counter_collection_sen' },
        { label: 'Collections Rev (Kiosk)', get: (o) => `${rm(o.kiosk_collection_sen)} (Pax: ${n(o.kiosk_collection_pax)})`, key: 'kiosk_collection_sen' },
        { label: 'Collections Rev (Online)', get: (o) => `${rm(o.online_collection_sen)} (Pax: ${n(o.online_collection_pax)})`, always: true },
        { label: 'Collections Rev (QR - OTA)', get: (o) => `${rm(o.ota_collection_sen)} (Pax: ${n(o.ota_collection_pax)})`, always: true },
        { label: 'Platform', get: (o) => rm(o.platform_charge_sen), key: 'platform_charge_sen' },
        { label: 'Platform (Paid)', get: (o) => rm(o.platform_charge_paid_sen), key: 'platform_charge_paid_sen' },
        { label: 'Platform (Unpaid)', get: (o) => rm(o.platform_charge_unpaid_sen), always: true },
        { label: 'Trips', get: (o) => n(o.trips), always: true },
        { label: 'Entry Fees (Credit)', get: (o) => `${rm(o.entry_deduction_sen)} (${n(o.entry_deduction_count)})`, key: 'entry_deduction_sen' },
        { label: 'Entry Fees (Terminal)', get: (o) => `${rm(o.entry_terminal_sen)} (${n(o.entry_terminal_count)})`, key: 'entry_terminal_sen' },
        { label: 'Terminal Fee', get: (o) => rm(o.terminal_fee_sen), always: true },
        { label: 'QR Fee', get: (o) => rm(o.qr_fee_sen), key: 'qr_fee_sen' },
        { label: 'Payout', get: (o) => rm(o.payout_sen), always: true },
        { label: 'Debt by BO', get: (o) => rm(o.debt_sen), key: 'debt_sen' },
    ]
    return all.filter((c) => c.always || (c.key && t.value[c.key] !== 0))
})

const MONEY_KEYS = ['cash_sen', 'card_sen', 'ewallet_sen', 'wallet_sen', 'online_sen', 'other_sen'] as const
const DAY_KEYS = ['purchase_orders', 'purchase_pax', 'purchase_sen', 'collection_orders', 'collection_pax', 'collection_sen', 'total_sen'] as const
const sumOf = <T extends object>(rows: T[], k: keyof T) => rows.reduce((s, r) => s + Number(r[k] ?? 0), 0)

const statusLabel = (s: string) => ({ paid: 'Paid', unpaid: 'Unpaid', pay_at_terminal: 'Pay at terminal', season_pass: 'Season pass', skip_charge: 'Skipped', not_due: 'Not due' } as Record<string, string>)[s] ?? s

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const h3 = 'mb-3 text-lg font-semibold text-highlighted'
const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const sub = 'block text-xs font-normal text-muted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap'
const tdL = 'border border-default px-3 py-2 text-left text-toned'
const tdTotal = 'border border-default px-3 py-2 text-right tabular-nums font-semibold text-highlighted whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb :title="title" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Commercial charge">
                    <USwitch v-model="withCommercial" :label="withCommercial ? 'With commercial charge' : 'Without commercial charge'" :disabled="loading" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="printReport" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Every figure is by the time the transaction was logged, not the departure: tickets by when they were sold or collected,
                bus entry fees by entry time, trip platform charges by the gate entry that charged them (v2 trips by departure, the only time they have).
                With the commercial charge on, the operator pays RM1 on every collection ticket and it comes off the payout; off, it is left out of the payout and the PnL.
                Platform fees in the PnL are what bus entries paid in the period (by entry time): taken from credit, or paid at the terminal.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <h2 class="mb-4 hidden text-xl font-semibold print:block">{{ title }}: {{ dmy(data.from) }} to {{ dmy(data.to) }}</h2>

            <!-- Overview cards (v2 Commissions Report) -->
            <div v-for="g in groups" :key="g.label" class="mb-6">
                <h4 class="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{{ g.label }}</h4>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                    <component
                        :is="c.onClick ? 'button' : 'div'"
                        v-for="c in g.cards"
                        :key="c.label"
                        type="button"
                        class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4 text-left"
                        :class="c.onClick ? 'cursor-pointer transition hover:border-primary' : ''"
                        @click="c.onClick?.()"
                    >
                        <div class="flex items-center gap-2 text-xs text-muted">
                            <UIcon :name="c.icon" class="size-4" />
                            <span>{{ c.label }}</span>
                            <UIcon v-if="c.onClick" name="i-bx-chevron-right" class="ml-auto size-4" />
                        </div>
                        <p class="mt-2 text-lg font-semibold tabular-nums" :class="c.tone === 'error' ? 'text-error' : c.tone === 'success' ? 'text-success' : 'text-highlighted'">{{ c.value }}</p>
                    </component>
                </div>
            </div>

            <!-- Every amount split into its costs (user, 26/12/2026: "separate the cost in the full report") -->
            <CostBreakdown :sections="data.costs.sections" :commercial="data.commercial_charge" />

            <!-- Every successful transaction where it was made (user, 24/12/2026: "Session count only on counters. Kiosk counts in kiosk and so on") -->
            <div :class="card" class="p-4">
                <h3 :class="h3">Successful Transactions</h3>
                <p class="mb-3 text-sm text-muted">One transaction is one paid order, counted where it was made. Cancelled and refunded orders are left out.</p>
                <p v-if="!data.transactions.length" class="text-sm text-muted">No successful transactions in this period.</p>
                <div v-else class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="h in ['Channel', 'Counter / Kiosk', 'Sessions', 'Transactions', 'Ticket Sales', 'Collections', 'Tours / Codes', 'Amount (RM)']" :key="h" :class="th">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="x in data.transactions" :key="x.channel + x.place">
                                <td :class="tdL">{{ CHANNEL_LABEL[x.channel] }}</td>
                                <td :class="tdL">{{ x.place }}</td>
                                <td :class="td">{{ x.sessions === null ? '—' : n(x.sessions) }}</td>
                                <td :class="td">{{ n(x.transactions) }}</td>
                                <td :class="td">{{ n(x.sales) }}</td>
                                <td :class="td">{{ n(x.collections) }}</td>
                                <td :class="td">{{ n(x.others) }}</td>
                                <td :class="td">{{ rm(x.amount_sen) }}</td>
                            </tr>
                            <tr>
                                <td :class="tdTotal" class="text-left" colspan="2">Total</td>
                                <td v-for="k in (['sessions', 'transactions', 'sales', 'collections', 'others'] as const)" :key="k" :class="tdTotal">{{ n(sumOf(data.transactions, k)) }}</td>
                                <td :class="tdTotal">{{ rm(sumOf(data.transactions, 'amount_sen')) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Breakdown by channel (Full Complete Report, 17/12/2026) -->
            <div :class="card" class="p-4">
                <h3 :class="h3">Breakdown by Channel</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="h in ['Channel', 'Type', 'Orders', 'Pax', 'Amount (RM)', 'Cash', 'Card', 'e-Wallet', 'TTKLIA Wallet', 'Online', 'Other']" :key="h" :class="th">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="c in data.channels" :key="c.channel + c.kind">
                                <td :class="tdL">{{ CHANNEL_LABEL[c.channel] }}</td>
                                <td :class="tdL">{{ c.kind === 'purchase' ? 'Purchase' : 'Collection' }}</td>
                                <td :class="td">{{ n(c.orders) }}</td>
                                <td :class="td">{{ n(c.pax) }}</td>
                                <td :class="td">{{ rm(c.amount_sen) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="td">{{ rm(c[k]) }}</td>
                            </tr>
                            <tr v-if="data.channels.length">
                                <td :class="tdTotal" class="text-left" colspan="2">Total</td>
                                <td :class="tdTotal">{{ n(sumOf(data.channels, 'orders')) }}</td>
                                <td :class="tdTotal">{{ n(sumOf(data.channels, 'pax')) }}</td>
                                <td :class="tdTotal">{{ rm(sumOf(data.channels, 'amount_sen')) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="tdTotal">{{ rm(sumOf(data.channels, k)) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Kiosk and counter split further (user, 19/12/2026: "For kiosk section, split even more for the report. Same with counter report") -->
            <div :class="card" class="p-4">
                <h3 :class="h3">Breakdown by Kiosk</h3>
                <p v-if="!data.kiosks.length" class="text-sm text-muted">No kiosk sales in this period.</p>
                <div v-else class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="h in ['Kiosk', 'Type', 'Orders', 'Pax', 'Amount (RM)', 'Cash', 'Card', 'e-Wallet', 'TTKLIA Wallet', 'Online', 'Other']" :key="h" :class="th">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="c in data.kiosks" :key="c.kiosk + c.kind">
                                <td :class="tdL">{{ c.kiosk }}</td>
                                <td :class="tdL">{{ c.kind === 'purchase' ? 'Purchase' : 'Collection' }}</td>
                                <td :class="td">{{ n(c.orders) }}</td>
                                <td :class="td">{{ n(c.pax) }}</td>
                                <td :class="td">{{ rm(c.amount_sen) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="td">{{ rm(c[k]) }}</td>
                            </tr>
                            <tr>
                                <td :class="tdTotal" class="text-left" colspan="2">Total</td>
                                <td :class="tdTotal">{{ n(sumOf(data.kiosks, 'orders')) }}</td>
                                <td :class="tdTotal">{{ n(sumOf(data.kiosks, 'pax')) }}</td>
                                <td :class="tdTotal">{{ rm(sumOf(data.kiosks, 'amount_sen')) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="tdTotal">{{ rm(sumOf(data.kiosks, k)) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div :class="card" class="p-4">
                <h3 :class="h3">Breakdown by Counter</h3>
                <p v-if="!data.counters.length" class="text-sm text-muted">No counter sales in this period.</p>
                <div v-else class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="h in ['Counter', 'Staff', 'Type', 'Orders', 'Pax', 'Amount (RM)', 'Cash', 'Card', 'e-Wallet', 'TTKLIA Wallet', 'Online', 'Other']" :key="h" :class="th">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="c in counterRows(data.counters)" :key="c.counter + c.staff + c.kind">
                                <td v-if="c.counterSpan" :class="tdL" :rowspan="c.counterSpan">{{ c.counter }}</td>
                                <td v-if="c.staffSpan" :class="tdL" :rowspan="c.staffSpan">{{ c.staff }}</td>
                                <td :class="tdL">{{ c.kind === 'purchase' ? 'Purchase' : 'Collection' }}</td>
                                <td :class="td">{{ n(c.orders) }}</td>
                                <td :class="td">{{ n(c.pax) }}</td>
                                <td :class="td">{{ rm(c.amount_sen) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="td">{{ rm(c[k]) }}</td>
                            </tr>
                            <tr>
                                <td :class="tdTotal" class="text-left" colspan="3">Total</td>
                                <td :class="tdTotal">{{ n(sumOf(data.counters, 'orders')) }}</td>
                                <td :class="tdTotal">{{ n(sumOf(data.counters, 'pax')) }}</td>
                                <td :class="tdTotal">{{ rm(sumOf(data.counters, 'amount_sen')) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="tdTotal">{{ rm(sumOf(data.counters, k)) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Breakdown by day (transaction day) -->
            <div :class="card" class="p-4">
                <h3 :class="h3">Breakdown by Day</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="h in ['Date', 'Purchase Orders', 'Purchase Pax', 'Purchase (RM)', 'Collection Orders', 'Collection Pax', 'Collection (RM)', 'Total (RM)', 'Cash', 'Card', 'e-Wallet', 'TTKLIA Wallet', 'Online', 'Other']" :key="h" :class="th">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="d in data.daily" :key="d.date">
                                <td :class="tdL" class="whitespace-nowrap">{{ dmy(d.date) }}</td>
                                <td :class="td">{{ n(d.purchase_orders) }}</td>
                                <td :class="td">{{ n(d.purchase_pax) }}</td>
                                <td :class="td">{{ rm(d.purchase_sen) }}</td>
                                <td :class="td">{{ n(d.collection_orders) }}</td>
                                <td :class="td">{{ n(d.collection_pax) }}</td>
                                <td :class="td">{{ rm(d.collection_sen) }}</td>
                                <td :class="td" class="font-medium text-highlighted">{{ rm(d.total_sen) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="td">{{ rm(d[k]) }}</td>
                            </tr>
                            <tr v-if="data.daily.length">
                                <td :class="tdTotal" class="text-left">Total</td>
                                <td v-for="k in DAY_KEYS" :key="k" :class="tdTotal">{{ k.endsWith('_sen') ? rm(sumOf(data.daily, k)) : n(sumOf(data.daily, k)) }}</td>
                                <td v-for="k in MONEY_KEYS" :key="k" :class="tdTotal">{{ rm(sumOf(data.daily, k)) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- How payout is calculated -->
            <div :class="card" class="p-4">
                <h3 :class="h3">How Payout Is Calculated</h3>
                <table class="text-sm">
                    <tbody>
                        <tr><td class="py-0.5 pr-6 font-medium text-highlighted">Online ticket sales (I)</td></tr>
                        <tr><td class="py-0.5 pr-6 text-toned">+ Offline (counter) ticket sales (J)</td></tr>
                        <tr><td class="py-0.5 pr-6 text-toned">+ Kiosk ticket sales (K)</td></tr>
                        <tr><td class="py-0.5 pr-6 text-toned">Less: Commission (G)</td></tr>
                        <tr v-if="cc"><td class="py-0.5 pr-6 text-toned">Less: Commercial Charge (H), on every check-in (E)</td></tr>
                        <tr><td class="border-t border-default py-0.5 pr-6 font-semibold text-highlighted">= Payout</td></tr>
                    </tbody>
                </table>
                <ul class="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">
                    <li>Ticket sales are the fare less any discount: the terminal fee, QR fee and SST stay with the terminal.</li>
                    <li>Payout is worked out per operator. If the deductions are more than the sales, Payout shows 0.00 and the shortfall is listed under Debt by BO.</li>
                    <li>Platform charges are shown per operator but not taken off the payout: paid ones were already taken from credit.</li>
                </ul>
            </div>

            <!-- Sales Report (v2 With Commercial Charge) -->
            <div :class="card" class="p-4">
                <h3 :class="h3">Sales Report</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="th" rowspan="2">Route - Zone - BO</th>
                                <th :class="th" rowspan="2">Ticket Display Price<span :class="sub">per pax, incl. terminal fee</span></th>
                                <th :class="th" rowspan="2">Total Revenue<span :class="sub">B + D + K + F</span></th>
                                <th :class="th" rowspan="2">Total Ticket Issued<span :class="sub">A + C + L + E</span></th>
                                <th :class="th" colspan="2">Online Sales<span :class="sub">ttklia.com and the app</span></th>
                                <th :class="th" colspan="2">Offline Sales<span :class="sub">bus ticket sold at counter</span></th>
                                <th :class="th" colspan="2">Kiosk Sales</th>
                                <th :class="th" colspan="2">Ticket Check-in<span :class="sub">terminal fee + QR fee</span></th>
                            </tr>
                            <tr>
                                <th :class="th">No. Ticket Issued (A)</th>
                                <th :class="th">Sales Amount (B)</th>
                                <th :class="th">No. Ticket Sold (C)</th>
                                <th :class="th">Sales Amount (D)</th>
                                <th :class="th">No. Ticket Sold (L)</th>
                                <th :class="th">Sales Amount (K)</th>
                                <th :class="th">No. Check-in (E)</th>
                                <th :class="th">Sales Amount (F)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="r in soldRoutes" :key="r.route + r.display_price_sen">
                                <td :class="tdL">{{ r.route }}</td>
                                <td :class="td">{{ rm(r.display_price_sen!) }}</td>
                                <td :class="td">{{ rm(r.revenue_sen) }}</td>
                                <td :class="td">{{ n(r.tickets) }}</td>
                                <td :class="td">{{ n(r.online_pax) }}</td>
                                <td :class="td">{{ rm(r.online_sen) }}</td>
                                <td :class="td">{{ n(r.offline_pax) }}</td>
                                <td :class="td">{{ rm(r.offline_sen) }}</td>
                                <td :class="td">{{ n(r.kiosk_pax) }}</td>
                                <td :class="td">{{ rm(r.kiosk_sen) }}</td>
                                <td :class="td">{{ n(r.checkin_pax) }}</td>
                                <td :class="td">{{ rm(r.checkin_sen) }}</td>
                            </tr>
                            <tr v-if="checkinRoutes.length" class="cursor-pointer bg-elevated/50 print:hidden" @click="showCheckins = !showCheckins">
                                <td :class="tdL" colspan="2">
                                    <UIcon name="i-bx-chevron-right" class="size-4 align-middle transition" :class="showCheckins ? 'rotate-90' : ''" />
                                    {{ showCheckins ? 'Hide' : 'Show' }} Check-ins <span class="text-muted">({{ checkinRoutes.length }} routes)</span>
                                </td>
                                <td :class="td">{{ rm(sumCheckins('revenue_sen')) }}</td>
                                <td :class="td">{{ n(sumCheckins('tickets')) }}</td>
                                <td :class="td" colspan="6" />
                                <td :class="td">{{ n(sumCheckins('checkin_pax')) }}</td>
                                <td :class="td">{{ rm(sumCheckins('checkin_sen')) }}</td>
                            </tr>
                            <template v-if="showCheckins">
                                <tr v-for="r in checkinRoutes" :key="'c' + r.route">
                                    <td :class="tdL">{{ r.route }}</td>
                                    <td :class="td"><span class="text-muted">Check-in</span></td>
                                    <td :class="td">{{ rm(r.revenue_sen) }}</td>
                                    <td :class="td">{{ n(r.tickets) }}</td>
                                    <td :class="td" colspan="6" />
                                    <td :class="td">{{ n(r.checkin_pax) }}</td>
                                    <td :class="td">{{ rm(r.checkin_sen) }}</td>
                                </tr>
                            </template>
                            <tr v-if="!data.routes.length"><td :class="tdL" colspan="12">No sales found for this period.</td></tr>
                        </tbody>
                        <tfoot v-if="data.routes.length">
                            <tr class="bg-elevated">
                                <td :class="tdTotal" class="text-left" colspan="2">Total</td>
                                <td :class="tdTotal">{{ rm(data.route_totals.revenue_sen) }}</td>
                                <td :class="tdTotal">{{ n(data.route_totals.tickets) }}</td>
                                <td :class="tdTotal">{{ n(data.route_totals.online_pax) }}</td>
                                <td :class="tdTotal">{{ rm(data.route_totals.online_sen) }}</td>
                                <td :class="tdTotal">{{ n(data.route_totals.offline_pax) }}</td>
                                <td :class="tdTotal">{{ rm(data.route_totals.offline_sen) }}</td>
                                <td :class="tdTotal">{{ n(data.route_totals.kiosk_pax) }}</td>
                                <td :class="tdTotal">{{ rm(data.route_totals.kiosk_sen) }}</td>
                                <td :class="tdTotal">{{ n(data.route_totals.checkin_pax) }}</td>
                                <td :class="tdTotal">{{ rm(data.route_totals.checkin_sen) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <!-- Bus Operator Payout Report (v2 With Commercial Charge) -->
            <div :class="card" class="p-4">
                <h3 :class="h3">Bus Operator Payout Report</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="th" rowspan="2">Bus Operator</th>
                                <th :class="th" rowspan="2">Payout<span :class="sub">{{ cc ? 'I + J + K − G − H' : 'I + J + K − G' }}</span></th>
                                <th :class="th" colspan="2">Online</th>
                                <th :class="th" colspan="2">Offline</th>
                                <th :class="th" colspan="2">Kiosk</th>
                                <th :class="th" rowspan="2">Total Sales<span :class="sub">I + J + K</span></th>
                                <th :class="th" rowspan="2">No. Check-in<span :class="sub">E</span></th>
                                <th :class="th" rowspan="2">Total Commission<span :class="sub">G</span></th>
                                <th v-if="cc" :class="th" rowspan="2">Commercial Charge<span :class="sub">H, on check-ins (E)</span></th>
                                <th :class="th" rowspan="2">Debt by BO</th>
                            </tr>
                            <tr>
                                <th :class="th">No. Ticket Issued (A)</th>
                                <th :class="th">Sales Amount (I)</th>
                                <th :class="th">No. Ticket Sold (C)</th>
                                <th :class="th">Sales Amount (J)</th>
                                <th :class="th">No. Ticket Sold</th>
                                <th :class="th">Sales Amount (K)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="o in data.operators" :key="o.id ?? 0">
                                <td :class="tdL">{{ o.name }}</td>
                                <td :class="td" class="font-semibold">{{ rm(o.payout_sen) }}</td>
                                <td :class="td">{{ n(o.online_pax) }}</td>
                                <td :class="td">{{ rm(o.online_sales_sen) }}</td>
                                <td :class="td">{{ n(o.offline_pax) }}</td>
                                <td :class="td">{{ rm(o.offline_sales_sen) }}</td>
                                <td :class="td">{{ n(o.kiosk_pax) }}</td>
                                <td :class="td">{{ rm(o.kiosk_sales_sen) }}</td>
                                <td :class="td" class="font-semibold">{{ rm(ticketSalesSen(o)) }}</td>
                                <td :class="td">{{ n(o.checkin_pax) }}</td>
                                <td :class="td">{{ rm(o.commission_sen) }}</td>
                                <td v-if="cc" :class="td">{{ rm(o.commercial_charge_sen) }}</td>
                                <td :class="td" :style="o.debt_sen ? 'color: var(--ui-error)' : ''">{{ rm(o.debt_sen) }}</td>
                            </tr>
                            <tr v-if="!data.operators.length"><td :class="tdL" :colspan="cc ? 13 : 12">No operator sales found for this period.</td></tr>
                        </tbody>
                        <tfoot v-if="data.operators.length">
                            <tr class="bg-elevated">
                                <td :class="tdTotal" class="text-left">Total</td>
                                <td :class="tdTotal">{{ rm(t.payout_sen) }}</td>
                                <td :class="tdTotal">{{ n(t.online_pax) }}</td>
                                <td :class="tdTotal">{{ rm(t.online_sales_sen) }}</td>
                                <td :class="tdTotal">{{ n(t.offline_pax) }}</td>
                                <td :class="tdTotal">{{ rm(t.offline_sales_sen) }}</td>
                                <td :class="tdTotal">{{ n(t.kiosk_pax) }}</td>
                                <td :class="tdTotal">{{ rm(t.kiosk_sales_sen) }}</td>
                                <td :class="tdTotal">{{ rm(ticketSalesSen(t)) }}</td>
                                <td :class="tdTotal">{{ n(t.checkin_pax) }}</td>
                                <td :class="tdTotal">{{ rm(t.commission_sen) }}</td>
                                <td v-if="cc" :class="tdTotal">{{ rm(t.commercial_charge_sen) }}</td>
                                <td :class="tdTotal">{{ rm(t.debt_sen) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
                <div class="mt-3 space-y-1 text-xs text-muted">
                    <p>I, J, K = the fare less discount of the tickets sold (terminal fee excluded).</p>
                    <p v-if="cc">
                        H = commercial charge on every collection ticket (E), by booking date: {{ data.commercial.rate_text }}.
                    </p>
                    <p v-if="cc && data.commercial.unpriced" class="text-warning">
                        {{ n(data.commercial.unpriced) }} check-in pax had no fare for their zone and ticket type, so no commercial charge was counted for them.
                        <button type="button" class="text-primary underline print:hidden" @click="showUnpriced = !showUnpriced">{{ showUnpriced ? 'Hide' : 'View' }} bookings</button>
                    </p>
                </div>
                <div v-if="cc && showUnpriced && data.commercial.unpriced_rows.length" class="mt-3 overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="h in ['Created', 'Reference', 'Ticket Type', 'Operator', 'Route', 'Zone', 'Trip No', 'Departure']" :key="h" :class="th">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="u in data.commercial.unpriced_rows" :key="u.order_uuid + u.reference + u.ticket_type">
                                <td :class="tdL">{{ dmy(u.created_at.slice(0, 10)) }} {{ u.created_at.slice(11, 16) }}</td>
                                <td :class="tdL"><NuxtLink :to="`/bookings/${u.order_uuid}`" class="text-primary">{{ u.reference ?? '-' }}</NuxtLink></td>
                                <td :class="tdL" class="capitalize">{{ u.ticket_type }}</td>
                                <td :class="tdL">{{ u.company ?? '-' }}</td>
                                <td :class="tdL">{{ u.route ?? '-' }}</td>
                                <td :class="tdL">{{ u.zone ?? '-' }}</td>
                                <td :class="tdL">{{ u.trip_no ?? '-' }}</td>
                                <td :class="tdL">{{ dmy(u.departure.slice(0, 10)) }} {{ u.departure.slice(11) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Per Operator (v2 Commissions Report) -->
            <div :class="card" class="p-4 print:break-before-page">
                <h3 :class="h3">Per Operator</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="th">Operator</th>
                                <th v-for="c in opCols" :key="c.label" :class="th">{{ c.label }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="o in data.operators" :key="o.id ?? 0">
                                <td :class="tdL">{{ o.name }}</td>
                                <td v-for="c in opCols" :key="c.label" :class="td">{{ c.get(o) }}</td>
                            </tr>
                        </tbody>
                        <tfoot v-if="data.operators.length">
                            <tr class="bg-elevated">
                                <td :class="tdTotal" class="text-left">Total</td>
                                <td v-for="c in opCols" :key="c.label" :class="tdTotal">{{ c.get(t) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <!-- PnL (v2 LalaportPnl) -->
            <div :class="card" class="p-4">
                <h3 :class="h3">PnL (Profit and Loss)</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th v-for="h in ['#', 'Item', 'Rate', 'Applies To', 'Borne By', 'Amount (RM)']" :key="h" :class="th">{{ h }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(p, i) in data.pnl" :key="p.item">
                                <td :class="td">{{ i + 1 }}</td>
                                <td :class="tdL" class="font-medium">{{ p.item }}</td>
                                <td :class="tdL">{{ p.rate }}</td>
                                <td :class="tdL">{{ p.applies_to }}</td>
                                <td :class="tdL">{{ p.borne_by }}</td>
                                <td :class="td">
                                    {{ rm(p.amount_sen) }} <span class="text-xs text-muted">({{ n(p.count) }} {{ p.unit }})</span>
                                    <div v-for="x in p.parts ?? []" :key="x.label" class="text-xs text-muted">
                                        {{ x.label }}: {{ rm(x.amount_sen) }} ({{ n(x.count) }})
                                    </div>
                                </td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr class="bg-elevated">
                                <td :class="tdTotal" class="text-left" colspan="5">Total</td>
                                <td :class="tdTotal">{{ rm(data.pnl_total_sen) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                <h4 class="mb-2 mt-6 font-semibold text-highlighted">Why the PnL Differs from the Sales</h4>
                <p class="mb-3 text-sm text-muted">Sales are everything passengers paid. The PnL is only what TTKLIA keeps, so the operators' share and SST come off, and bus entry fees are added.</p>
                <table class="text-sm">
                    <tbody>
                        <tr v-for="b in pnlBridge(data)" :key="b.label" :class="b.total ? 'bg-elevated' : ''">
                            <td :class="[tdL, b.total ? 'font-semibold' : '']">{{ b.label }}</td>
                            <td :class="b.total ? tdTotal : td">{{ rm(b.sen) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <UModal v-model:open="tripsOpen" :title="`All Trips (${n(data.trips.length)})`" :ui="{ content: 'sm:max-w-5xl' }">
                <template #body>
                    <div class="max-h-[70vh] overflow-auto">
                        <table class="min-w-full text-sm">
                            <thead class="sticky top-0">
                                <tr>
                                    <th v-for="h in ['Operator', 'Trip No', 'Date', 'Time', 'Zone', 'Platform Charges', 'Payment Status']" :key="h" :class="th">{{ h }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(x, i) in data.trips" :key="i">
                                    <td :class="tdL">{{ x.company }}</td>
                                    <td :class="tdL">{{ x.trip_no ?? '-' }}</td>
                                    <td :class="tdL">{{ dmy(x.date) }}</td>
                                    <td :class="tdL">{{ x.time }}</td>
                                    <td :class="tdL">{{ x.zone ?? '-' }}</td>
                                    <td :class="td">{{ rm(x.platform_charge_sen) }}</td>
                                    <td :class="tdL">
                                        <UBadge :label="statusLabel(x.payment_status)" :color="x.payment_status === 'paid' ? 'success' : x.payment_status === 'unpaid' ? 'error' : 'neutral'" variant="soft" class="rounded-full" />
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </template>
            </UModal>
        </template>
    </div>
</template>
