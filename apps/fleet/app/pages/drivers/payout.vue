<script setup lang="ts">
// Driver payout (user, 3 Dec 2026): every trip a driver made, listed under the DRIVER'S NAME, never the car (a car
// can pass to another driver). The left list is every driver with trips in the days and what they earn; picking one
// lists each trip: time, booking / trip no., RSVN, from → to, the car that day (for reference), job status,
// commission, the limo waiting pay (fleet settings: RM 8 once the wait reaches 30 min) and the toll, which is in the
// total (user, 23 Dec 2026). Export CSV per driver.
// GET /fleet/driver-payouts?from&to, …/{driverId}?from&to. Permission: fleet.reports_drivers.read (doc 27).

useHead({ title: 'Driver payout' })

interface DriverRow { driver_id: number; driver_name: string; driver_no: string | null; trips: number; limo_trips: number; van_trips: number; commission_sen: number; waiting_sen: number; toll_sen: number; total_sen: number }
interface Trip {
    assignment_id: number
    service: string
    pickup_at: string | null
    reference: string | null
    client_reference: string | null
    booking_uuid: string | null
    from: string | null
    to: string | null
    vehicle_plate: string | null
    job_status: string
    limo_status_label: string | null
    waiting_minutes: number | null
    commission_sen: number
    commission_source: 'keyed' | 'rule' | 'none'
    waiting_sen: number
    toll_sen: number
    toll_source: 'keyed' | 'rate' | 'none'
    total_sen: number
}
interface Totals { trips: number; commission_sen: number; waiting_sen: number; toll_sen: number; total_sen: number }

const api = useFleetApi()
const today = todayYmd()
const from = ref(`${today.slice(0, 7)}-01`)
const to = ref(today)
const search = ref('')

const drivers = ref<DriverRow[]>([])
const totals = ref<Totals | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
async function load() {
    loading.value = true
    error.value = null
    try {
        const d = (await api.get<{ data: { drivers: DriverRow[]; totals: Totals } }>('/fleet/driver-payouts', { from: from.value, to: to.value })).data
        drivers.value = d.drivers
        totals.value = d.totals
        if (selected.value) await open(selected.value)
    } catch (e) {
        error.value = fleetError(e, 'Unable to load the payout.')
    } finally {
        loading.value = false
    }
}
const shownDrivers = computed(() => {
    const q = search.value.trim().toLowerCase()
    return q ? drivers.value.filter((d) => d.driver_name.toLowerCase().includes(q) || (d.driver_no ?? '').toLowerCase().includes(q)) : drivers.value
})

const selected = ref<number | null>(null)
const detail = ref<{ driver: { id: number; name: string; driver_no: string | null; phone: string | null }; waiting_rule: { after_minutes: number; pay_sen: number }; trips: Trip[]; totals: Totals } | null>(null)
const detailLoading = ref(false)
async function open(driverId: number) {
    selected.value = driverId
    detailLoading.value = true
    try {
        detail.value = (await api.get<{ data: NonNullable<typeof detail.value> }>(`/fleet/driver-payouts/${driverId}`, { from: from.value, to: to.value })).data
    } catch (e) {
        error.value = fleetError(e, 'Unable to load the trips.')
    } finally {
        detailLoading.value = false
    }
}
watch([from, to], load)
onMounted(load)

const money = (sen: number) => formatSen(sen)
const when = (iso: string | null) => (iso ? formatDateTime(iso) : '-')
const sourceNote = { keyed: 'Pay keyed on the job', rule: 'From the driver commission rates', none: 'No commission rate for this zone and vehicle' }
const tollNote = { keyed: 'Toll recorded on the job', rate: 'From the toll rates', none: 'No toll on record for this trip' }

function exportCsv() {
    const d = detail.value
    if (!d) return
    const head = ['Date/time', 'Service', 'Booking / trip', 'RSVN', 'From', 'To', 'Car (that day)', 'Job status', 'Waiting (min)', 'Commission (RM)', 'Waiting pay (RM)', 'Toll (RM)', 'Total (RM)']
    const rm = (sen: number) => (sen / 100).toFixed(2)
    const rows = d.trips.map((t) => [when(t.pickup_at), t.service, t.reference ?? '', t.client_reference ?? '', t.from ?? '', t.to ?? '', t.vehicle_plate ?? '', t.job_status,
        t.waiting_minutes ?? '', rm(t.commission_sen), rm(t.waiting_sen), rm(t.toll_sen), rm(t.total_sen)])
    rows.push(['Total', '', '', '', '', '', '', '', '', rm(d.totals.commission_sen), rm(d.totals.waiting_sen), rm(d.totals.toll_sen), rm(d.totals.total_sen)])
    const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `payout-${d.driver.name.replace(/[^A-Za-z0-9]+/g, '-')}-${from.value}-${to.value}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
}
</script>

<template>
    <div>
        <OpsBreadcrumb title="Driver payout" />
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--ops-border) bg-(--ops-card) px-5 py-4">
            <div>
                <h3 class="text-base font-medium text-gray-800 dark:text-white/90">Driver payout</h3>
                <p class="text-sm text-gray-500">Every trip under the driver who drove it, whatever car they used. Cancelled, transferred and taken-off jobs are left out.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <AppDateInput v-model="from" class="w-40" />
                <span class="text-gray-500">to</span>
                <AppDateInput v-model="to" class="w-40" />
            </div>
        </div>
        <UAlert v-if="error" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />

        <div class="grid gap-4 lg:grid-cols-[360px_1fr]">
            <!-- Drivers -->
            <div class="rounded-xl border border-(--ops-border) bg-(--ops-card)">
                <div class="border-b border-(--ops-border) p-3">
                    <UInput v-model="search" icon="i-bx-search" placeholder="Driver name or code" class="w-full" />
                </div>
                <AppFetching v-if="loading && !drivers.length" />
                <p v-else-if="!shownDrivers.length" class="p-5 text-sm text-gray-500">No trips in these days.</p>
                <ul class="max-h-[70vh] divide-y lg:max-h-[max(22rem,calc(100dvh-23.5rem))] divide-(--ops-border) overflow-y-auto">
                    <li v-for="d in shownDrivers" :key="d.driver_id">
                        <button type="button" class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-white/5" :class="selected === d.driver_id ? 'bg-primary/10' : ''" @click="open(d.driver_id)">
                            <div class="min-w-0">
                                <p class="truncate text-sm font-medium text-gray-800 dark:text-white">{{ d.driver_name }}</p>
                                <p class="text-xs text-gray-500">{{ d.driver_no ?? '-' }} · {{ d.trips }} trip{{ d.trips === 1 ? '' : 's' }} ({{ d.limo_trips }} limo, {{ d.van_trips }} van)</p>
                            </div>
                            <span class="shrink-0 text-sm font-semibold tabular-nums">{{ money(d.total_sen) }}</span>
                        </button>
                    </li>
                </ul>
                <div v-if="totals && drivers.length" class="flex justify-between border-t-2 border-(--ops-border) px-4 py-3 text-sm font-semibold">
                    <span>{{ drivers.length }} drivers · {{ totals.trips }} trips</span>
                    <span class="tabular-nums">{{ money(totals.total_sen) }}</span>
                </div>
            </div>

            <!-- One driver's trips: they scroll in the box, as the drivers list, with the headings and the total in view.
                 The box keeps its height, which fits the screen, so the total stays at the bottom with few trips too
                 (user, 2 Jan 2027). -->
            <div class="min-w-0 rounded-xl border border-(--ops-border) bg-(--ops-card)">
                <p v-if="!detail && !detailLoading" class="p-8 text-center text-sm text-gray-500">Pick a driver to list their trips.</p>
                <AppFetching v-else-if="detailLoading && !detail" />
                <template v-if="detail">
                    <div class="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                        <div>
                            <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ detail.driver.name }}</h4>
                            <p class="text-sm text-gray-500">{{ detail.driver.driver_no ?? '-' }}<template v-if="detail.driver.phone"> · {{ detail.driver.phone }}</template></p>
                            <p class="mt-1 text-xs text-gray-500">Limo waiting pay: {{ money(detail.waiting_rule.pay_sen) }} per trip from {{ detail.waiting_rule.after_minutes }} minutes of waiting (Settings).</p>
                        </div>
                        <UButton label="Export" icon="i-bx-arrow-out-up-square-half" color="neutral" variant="outline" :disabled="!detail.trips.length" @click="exportCsv" />
                    </div>
                    <div :key="selected ?? 0" class="max-h-[70vh] overflow-auto border-t border-(--ops-border) lg:h-[calc(100dvh-26rem)] lg:max-h-none lg:min-h-80">
                        <table class="h-full w-full text-sm">
                            <thead class="sticky top-0 z-10 bg-(--ops-card) text-left text-xs uppercase text-gray-500 shadow-[0_1px_0_var(--ops-border)]">
                                <tr>
                                    <th class="px-3 py-2">When</th>
                                    <th class="px-3 py-2">Booking / trip</th>
                                    <th class="px-3 py-2">From → To</th>
                                    <th class="px-3 py-2">Car that day</th>
                                    <th class="px-3 py-2">Status</th>
                                    <th class="px-3 py-2 text-right">Commission</th>
                                    <th class="px-3 py-2 text-right">Waiting</th>
                                    <th class="px-3 py-2 text-right">Toll</th>
                                    <th class="px-3 py-2 text-right">Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="t in detail.trips" :key="t.assignment_id" class="border-t border-(--ops-border)">
                                    <td class="whitespace-nowrap px-3 py-2">{{ when(t.pickup_at) }}</td>
                                    <td class="px-3 py-2">
                                        <NuxtLink v-if="t.booking_uuid" :to="`/limo/${t.booking_uuid}`" class="font-medium text-primary hover:underline">{{ t.reference }}</NuxtLink>
                                        <span v-else class="font-medium">{{ t.reference ?? '-' }}</span>
                                        <span class="ml-1 text-xs uppercase text-gray-400">{{ t.service }}</span>
                                        <p v-if="t.client_reference" class="text-xs text-gray-500">RSVN {{ t.client_reference }}</p>
                                    </td>
                                    <td class="px-3 py-2">{{ t.from ?? '-' }}<template v-if="t.to"> → {{ t.to }}</template></td>
                                    <td class="px-3 py-2 text-gray-500">{{ t.vehicle_plate ?? '-' }}</td>
                                    <td class="px-3 py-2">
                                        <span class="capitalize">{{ t.job_status.replace(/_/g, ' ') }}</span>
                                        <p v-if="t.limo_status_label" class="text-xs text-gray-500">{{ t.limo_status_label }}</p>
                                    </td>
                                    <td class="px-3 py-2 text-right tabular-nums" :title="sourceNote[t.commission_source]">
                                        {{ money(t.commission_sen) }}<span v-if="t.commission_source === 'none'" class="ml-1 text-warning">!</span>
                                    </td>
                                    <td class="px-3 py-2 text-right tabular-nums">
                                        {{ t.waiting_sen ? money(t.waiting_sen) : '-' }}
                                        <p v-if="t.waiting_minutes" class="text-xs text-gray-500">{{ t.waiting_minutes }} min</p>
                                    </td>
                                    <td class="px-3 py-2 text-right tabular-nums" :title="tollNote[t.toll_source]">{{ t.toll_sen ? money(t.toll_sen) : '-' }}</td>
                                    <td class="px-3 py-2 text-right font-medium tabular-nums">{{ money(t.total_sen) }}</td>
                                </tr>
                                <!-- Takes the height the trips leave, so their rows keep their own. -->
                                <tr v-if="detail.trips.length" aria-hidden="true" class="h-full"><td colspan="9" class="p-0" /></tr>
                                <tr v-if="!detail.trips.length"><td colspan="9" class="px-3 py-8 text-center text-gray-500">No trips in these days.</td></tr>
                            </tbody>
                            <tfoot v-if="detail.trips.length" class="sticky bottom-0 z-10 bg-(--ops-card) font-semibold shadow-[0_-2px_0_var(--ops-border)]">
                                <tr>
                                    <td class="px-3 py-2" colspan="5">Total · {{ detail.totals.trips }} trips</td>
                                    <td class="px-3 py-2 text-right tabular-nums">{{ money(detail.totals.commission_sen) }}</td>
                                    <td class="px-3 py-2 text-right tabular-nums">{{ money(detail.totals.waiting_sen) }}</td>
                                    <td class="px-3 py-2 text-right tabular-nums">{{ money(detail.totals.toll_sen) }}</td>
                                    <td class="px-3 py-2 text-right tabular-nums">{{ money(detail.totals.total_sen) }}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                    <p class="px-5 py-3 text-xs text-gray-500"><span class="text-warning">!</span> = no commission rate for that zone and vehicle class (add it under Driver commission, or key the pay on the job). Toll “-” = no toll on record for that trip.</p>
                </template>
            </div>
        </div>
    </div>
</template>
