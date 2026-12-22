<script setup lang="ts">
import type { BookingRow } from '~/utils/bookingWorkbook'

// Booking Report (user, 17/12/2026: "add proper booking report in the report section", "the one you made for the
// booking export yesterday night"): the Bookings Export's Summary on screen for a travel-date range, one operator or
// all: pax and amount per status, successful bookings by ticket type, by amount and by operator. Save as Excel gives
// the same workbook as the Bookings Export (Summary, Purchase, Collection, Cancelled, Pending); Save as PDF the same
// sheets. Counts are pax; money is successful bookings only (paid, partly refunded).
// GET /bus/bookings?from&to&company_id, every page. Permission: bus.bookings.read.
useHead({ title: 'Booking Report' })
// Not shared with the user's role (Roles page, user 22 Dec 2026): not found, as the Reports page leaves it out.
if (!useMe().reportShared('bookings')) throw createError({ statusCode: 403, statusMessage: 'This report is not shared with your role.', fatal: true })

const api = useApi()
const { slug } = useWorkspace()
const options = useBusOptions()
const from = ref(isoDateKL())
const to = ref(isoDateKL())
const companyId = ref<string | undefined>(undefined)
const rows = ref<BookingRow[] | null>(null)
const ran = reactive({ from: '', to: '' })
const error = ref<string | null>(null)
const loading = ref(false)
const fetched = ref(0)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    if (to.value < from.value) {
        error.value = 'Choose an end date on or after the start date.'
        return
    }
    loading.value = true
    error.value = null
    fetched.value = 0
    try {
        rows.value = await fetchAllBookings(api, api.workspacePath(slug.value, '/bus/bookings'),
            { from: from.value, to: to.value, company_id: companyId.value || undefined }, (n) => { fetched.value = n })
        Object.assign(ran, { from: from.value, to: to.value })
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

const s = computed(() => (rows.value ? bookingSummary(rows.value) : null))
const capped = computed(() => (rows.value?.length ?? 0) >= BOOKINGS_MAX)
const rm = (v: number) => `RM ${v.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const n = (v: number) => v.toLocaleString('en-MY')
const operatorName = computed(() => options.operators.value.find((o) => String(o.value) === String(companyId.value))?.label)
const title = computed(() => `Bookings, travel date ${bookingRange(ran.from, ran.to)}${operatorName.value ? ` — ${operatorName.value}` : ''}`)

function saveExcel() {
    if (rows.value) downloadXlsx(bookingFileName(ran.from, ran.to, 'xlsx'), bookingSheets(rows.value, ran.from, ran.to))
}
function savePdf() {
    if (rows.value) downloadPdf(bookingFileName(ran.from, ran.to, 'pdf'), bookingSheets(rows.value, ran.from, ran.to))
}

const cards = computed(() => {
    const x = s.value
    if (!x) return []
    return [
        { label: 'Success', pax: bookingPax(x.success), amount: bookingRm(x.success), tint: 'text-success' },
        { label: 'Purchase', pax: bookingPax(x.purchases), amount: bookingRm(x.purchases), tint: 'text-primary' },
        { label: 'Collection', pax: bookingPax(x.collections), amount: bookingRm(x.collections), tint: 'text-info' },
        { label: 'Cancelled', pax: bookingPax(x.cancelled), amount: bookingRm(x.cancelled), tint: 'text-error' },
    ]
})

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
        <OpsBreadcrumb title="Booking Report" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date (travel)">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date (travel)">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Bus operator">
                    <USelectMenu v-model="companyId" :items="options.operators.value" value-key="value" placeholder="All operators" class="w-56" :search-input="{ placeholder: 'Search…' }" />
                </UFormField>
                <UButton v-if="companyId" label="All operators" color="neutral" variant="ghost" @click="companyId = undefined" />
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!rows || loading" @click="saveExcel" />
                <UButton label="Save as PDF" icon="i-bx-file" color="neutral" variant="outline" :disabled="!rows || loading" @click="savePdf" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Bookings by travel date. Counts are pax. Money is successful bookings only (paid, partly refunded); cancelled,
                refunded and expired bookings are under Cancelled. Excel holds the Summary and every booking on Purchase,
                Collection and Cancelled sheets, as the Bookings Export.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
            <UAlert v-if="capped" class="mx-4 mb-4 w-auto" color="warning" variant="soft" :title="`Stopped at ${BOOKINGS_MAX.toLocaleString()} bookings: choose a shorter date range for the full figures.`" />
        </div>

        <div v-if="loading" class="mb-6">
            <AppFetching />
            <p class="text-center text-sm text-muted">{{ n(fetched) }} bookings so far</p>
        </div>

        <template v-if="s && !loading">
            <h2 class="mb-3 text-base font-semibold text-highlighted">{{ title }}</h2>
            <div class="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div v-for="c in cards" :key="c.label" class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                    <p class="text-sm text-muted">{{ c.label }}</p>
                    <p class="mt-1 text-2xl font-semibold tabular-nums" :class="c.tint">{{ n(c.pax) }} <span class="text-sm font-normal text-muted">pax</span></p>
                    <p class="mt-1 text-sm tabular-nums text-toned">{{ rm(c.amount) }}</p>
                </div>
            </div>

            <div :class="card">
                <h3 :class="cardTitle">By status</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Status</th>
                                <th :class="th">Purchase pax</th>
                                <th :class="th">Collection pax</th>
                                <th :class="th">Pax</th>
                                <th :class="th">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="st in s.statuses" :key="st.label" class="border-b border-default">
                                <td :class="tdLeft" class="font-medium">{{ st.label }}</td>
                                <td :class="td">{{ n(st.purchasePax) }}</td>
                                <td :class="td">{{ n(st.collectionPax) }}</td>
                                <td :class="td">{{ n(st.pax) }}</td>
                                <td :class="td">{{ rm(st.amount) }}</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="td">{{ n(bookingPax(s.rows.filter((r) => !r.is_collection))) }}</td>
                                <td :class="td">{{ n(bookingPax(s.rows.filter((r) => r.is_collection))) }}</td>
                                <td :class="td">{{ n(bookingPax(s.rows)) }}</td>
                                <td :class="td">{{ rm(bookingRm(s.rows)) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <div :class="card">
                <h3 :class="cardTitle">Successful bookings by amount</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Ticket type</th>
                                <th :class="th">Pax</th>
                                <th :class="th">Amount</th>
                                <th :class="th">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            <template v-for="grp in [{ label: 'Purchase', lines: s.purchasePrices, list: s.purchases }, { label: 'Collection', lines: s.collectionPrices, list: s.collections }]" :key="grp.label">
                                <tr v-for="p in grp.lines" :key="`${grp.label}-${p.sen}`" class="border-b border-default">
                                    <td :class="tdLeft">{{ grp.label }}</td>
                                    <td :class="td">{{ n(p.pax) }}</td>
                                    <td :class="td">{{ rm(p.sen / 100) }}</td>
                                    <td :class="td">{{ rm(p.total) }}</td>
                                </tr>
                                <tr :class="footRow">
                                    <td :class="tdLeft">{{ grp.label }} total</td>
                                    <td :class="td">{{ n(bookingPax(grp.list)) }}</td>
                                    <td :class="td" />
                                    <td :class="td">{{ rm(bookingRm(grp.list)) }}</td>
                                </tr>
                            </template>
                        </tbody>
                    </table>
                </div>
            </div>

            <div :class="card">
                <h3 :class="cardTitle">Successful bookings by operator</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="th">Purchase pax</th>
                                <th :class="th">Purchase</th>
                                <th :class="th">Collection pax</th>
                                <th :class="th">Collection</th>
                                <th :class="th">Total pax</th>
                                <th :class="th">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="o in s.operators" :key="o.name" class="border-b border-default">
                                <td :class="tdLeft" class="font-medium">{{ o.name }}</td>
                                <td :class="td">{{ n(o.purchasePax) }}</td>
                                <td :class="td">{{ rm(o.purchase) }}</td>
                                <td :class="td">{{ n(o.collectionPax) }}</td>
                                <td :class="td">{{ rm(o.collection) }}</td>
                                <td :class="td">{{ n(o.purchasePax + o.collectionPax) }}</td>
                                <td :class="td" class="font-medium text-highlighted">{{ rm(o.purchase + o.collection) }}</td>
                            </tr>
                            <tr v-if="!s.operators.length">
                                <td colspan="7" class="px-4 py-6 text-center text-dimmed">No successful bookings in this period.</td>
                            </tr>
                        </tbody>
                        <tfoot v-if="s.operators.length">
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="td">{{ n(bookingPax(s.purchases)) }}</td>
                                <td :class="td">{{ rm(bookingRm(s.purchases)) }}</td>
                                <td :class="td">{{ n(bookingPax(s.collections)) }}</td>
                                <td :class="td">{{ rm(bookingRm(s.collections)) }}</td>
                                <td :class="td">{{ n(bookingPax(s.success)) }}</td>
                                <td :class="td">{{ rm(bookingRm(s.success)) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
