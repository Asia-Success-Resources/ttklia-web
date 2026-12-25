<script setup lang="ts">
import { OUTCOME_LABEL, RIDE_CHANNEL, RIDE_COLUMNS, RIDE_METHOD, saveRideFullReport, sumFigure, type RideFigures, type RideFullData } from '~/utils/rideFullReport'

// Full Complete Report (user, 25 Dec 2026: "do a full report audit like how the bus gets it"): every Teeko booking of a
// period with the totals, breakdowns, audit checks, Excel and print, as the bus app's report of the same name.
// GET /reports/ride-full?from&to (RideFullReportController). Permission: ride.reports.read.
const api = useRideApi()
const today = todayYmd()
const from = ref(`${today.slice(0, 7)}-01`)
const to = ref(today)
const data = ref<RideFullData | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
async function run() {
    if (!from.value || !to.value) return
    loading.value = true
    try {
        data.value = (await api.get<{ data: RideFullData }>('/reports/ride-full', { from: from.value, to: to.value })).data
        error.value = null
        check.value = undefined
        page.value = 1
    } catch (e) {
        error.value = rideError(e, 'Unable to run the report.')
    } finally {
        loading.value = false
    }
}
onMounted(run)

const n = (v: number) => v.toLocaleString('en-MY')
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const cards = computed(() => {
    const t = data.value!.totals
    return [
        { label: 'Bookings', value: n(t.bookings) }, { label: 'Completed', value: n(t.completed) }, { label: 'Cancelled', value: n(t.cancelled) },
        { label: 'No driver', value: n(t.no_driver) }, { label: 'Expired', value: n(t.expired) }, { label: 'Open or under way', value: n(t.open + t.under_way) },
        { label: 'Fares', value: `RM ${rm(t.fares_sen)}` }, { label: 'Commission', value: `RM ${rm(t.commission_sen)}` }, { label: "Driver's share", value: `RM ${rm(t.driver_sen)}` },
        { label: 'Cash', value: `RM ${rm(t.cash_sen)}` }, { label: 'Card', value: `RM ${rm(t.card_sen)}` }, { label: 'Wallet and corporate', value: `RM ${rm(t.wallet_sen + t.corporate_sen)}` },
    ]
})
const tables = computed<{ title: string; heads: string[]; rows: RideFigures[]; cells: string[][] }[]>(() => {
    const d = data.value!
    return [
        { title: 'Breakdown by Day', heads: ['Date'], rows: d.daily, cells: d.daily.map((r) => [formatDate(r.date)]) },
        { title: 'Breakdown by Driver', heads: ['Driver', 'Code'], rows: d.drivers, cells: d.drivers.map((r) => [r.driver_name ?? `#${r.driver_id}`, r.driver_no ?? '—']) },
        { title: 'Breakdown by Payment', heads: ['Payment', 'Channel'], rows: d.payments, cells: d.payments.map((r) => [RIDE_METHOD[r.payment_method] ?? r.payment_method, RIDE_CHANNEL[r.channel] ?? r.channel]) },
        { title: 'Breakdown by Car Type', heads: ['Car type'], rows: d.cars, cells: d.cars.map((r) => [r.vehicle_class]) },
    ]
})

// The bookings, or only those failing one check.
const PAGE = 50
const check = ref<string | undefined>(undefined)
const page = ref(1)
const labels = computed(() => new Map(data.value?.checks.map((c) => [c.key, c.label]) ?? []))
const bookings = computed(() => (data.value?.bookings ?? []).filter((b) => !check.value || b.checks.includes(check.value)))
const shown = computed(() => bookings.value.slice((page.value - 1) * PAGE, page.value * PAGE))
function pick(key: string) {
    check.value = check.value === key ? undefined : key
    page.value = 1
}
const print = () => window.print()

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const h3 = 'mb-3 text-lg font-semibold text-highlighted'
const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap'
const tdL = 'border border-default px-3 py-2 text-left text-toned'
const total = 'border border-default px-3 py-2 text-right tabular-nums font-semibold text-highlighted whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Full Complete Report" />
        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date"><UInput v-model="from" type="date" :max="to" class="w-40" /></UFormField>
                <UFormField label="End date"><UInput v-model="to" type="date" :min="from" class="w-40" /></UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="data && saveRideFullReport(data)" />
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="print" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">Every booking by the day it was made. Only completed rides count as money. The fare is what was charged; where that was not recorded, the quoted fare.</p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />
        <template v-if="data">
            <h2 class="mb-4 hidden text-xl font-semibold print:block">Teeko Full Complete Report: {{ formatDate(data.from) }} to {{ formatDate(data.to) }}</h2>
            <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
                <div v-for="c in cards" :key="c.label" class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                    <span class="text-xs text-muted">{{ c.label }}</span>
                    <p class="mt-2 text-lg font-semibold tabular-nums text-highlighted">{{ c.value }}</p>
                </div>
            </div>

            <div :class="card" class="p-4">
                <h3 :class="h3">Audit: {{ n(data.flagged) }} of {{ n(data.totals.bookings) }} bookings need checking</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead><tr><th v-for="h in ['Check', 'Bookings', 'Fares (RM)']" :key="h" :class="th">{{ h }}</th></tr></thead>
                        <tbody>
                            <tr v-for="c in data.checks" :key="c.key">
                                <td :class="tdL">
                                    <button v-if="c.count" type="button" class="cursor-pointer text-left hover:underline" :class="check === c.key ? 'font-semibold text-primary' : ''" @click="pick(c.key)">{{ c.label }}</button>
                                    <template v-else>{{ c.label }}</template>
                                </td>
                                <td :class="[td, c.count ? 'text-error' : '']">{{ n(c.count) }}</td>
                                <td :class="td">{{ rm(c.fares_sen) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div v-for="x in tables" :key="x.title" :class="card" class="p-4">
                <h3 :class="h3">{{ x.title }}</h3>
                <p v-if="!x.rows.length" class="text-sm text-muted">Nothing in this period.</p>
                <div v-else class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead><tr><th v-for="h in [...x.heads, ...RIDE_COLUMNS.map((c) => c.label)]" :key="h" :class="th">{{ h }}</th></tr></thead>
                        <tbody>
                            <tr v-for="(r, i) in x.rows" :key="i">
                                <td v-for="(v, j) in x.cells[i]" :key="j" :class="tdL">{{ v }}</td>
                                <td v-for="c in RIDE_COLUMNS" :key="c.key" :class="td">{{ c.money ? rm(r[c.key]) : n(r[c.key]) }}</td>
                            </tr>
                            <tr>
                                <td :class="total" class="text-left" :colspan="x.heads.length">Total</td>
                                <td v-for="c in RIDE_COLUMNS" :key="c.key" :class="total">{{ c.money ? rm(sumFigure(x.rows, c.key)) : n(sumFigure(x.rows, c.key)) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div :class="card" class="p-4">
                <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-lg font-semibold text-highlighted">Bookings ({{ n(bookings.length) }})</h3>
                    <UButton v-if="check" :label="`Only: ${labels.get(check)}`" trailing-icon="i-bx-x" size="sm" color="neutral" variant="soft" @click="pick(check)" />
                </div>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead><tr><th v-for="h in ['Made', 'Booking', 'Result', 'Rider', 'Pickup', 'Drop-off', 'Driver', 'Plate', 'Payment', 'Quoted', 'Charged', 'Fare', 'Commission', 'Audit']" :key="h" :class="th">{{ h }}</th></tr></thead>
                        <tbody>
                            <tr v-for="b in shown" :key="b.uuid">
                                <td :class="tdL" class="whitespace-nowrap">{{ formatDate(b.date) }} {{ b.time }}</td>
                                <td :class="tdL"><NuxtLink :to="`/requests/${b.uuid}`" class="hover:underline">{{ b.reference }}</NuxtLink></td>
                                <td :class="tdL">{{ OUTCOME_LABEL[b.outcome] }}</td>
                                <td :class="tdL">{{ b.rider_name ?? '—' }}</td>
                                <td :class="tdL">{{ b.pickup }}</td>
                                <td :class="tdL">{{ b.dropoff }}</td>
                                <td :class="tdL">{{ b.driver_name ?? '—' }}</td>
                                <td :class="tdL">{{ b.plate_no ?? '—' }}</td>
                                <td :class="tdL">{{ RIDE_METHOD[b.payment_method] ?? b.payment_method }}</td>
                                <td :class="td">{{ rm(b.quoted_sen) }}</td>
                                <td :class="td">{{ rm(b.charged_sen) }}</td>
                                <td :class="td">{{ rm(b.fare_sen) }}</td>
                                <td :class="td">{{ rm(b.commission_sen) }}</td>
                                <td :class="tdL" class="min-w-56 text-xs text-error">{{ b.checks.map((k) => labels.get(k) ?? k).join('; ') }}</td>
                            </tr>
                            <tr v-if="!bookings.length"><td colspan="14" class="px-4 py-8 text-center text-muted">Nothing in this period.</td></tr>
                        </tbody>
                    </table>
                </div>
                <UPagination v-if="bookings.length > PAGE" v-model:page="page" :total="bookings.length" :items-per-page="PAGE" class="mt-3 print:hidden" />
            </div>
        </template>
    </div>
</template>
