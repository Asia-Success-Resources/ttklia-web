<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Operator dashboard, as ttklia-v2's operator dashboard (bo.ttklia.com, admin/bus/operator-dashboard): Credit Balance,
// Paid This Month, Topped Up This Month (and pending top-ups); Today's Trips (Time, Trip No, Destination, Plate,
// Platform, Seats, Status, Waybill) with "All trips"; Recent Credit Movements (Date, Type, Amount, Balance After,
// Reference) with "All logs". One operator may run from more than one terminal: the balance cards add them up and
// the per-terminal balances are listed under them.
// GET /api/operator-portal/dashboard (ttklia-api). Permission: operator.dashboard.read. Times in Malaysia time.
useHead({ title: 'Dashboard' })

interface Company { bus_company: number; name: string; terminal: string | null; logo_url: string | null; balance_sen: number | null; paid_this_month_sen: number; topped_up_this_month_sen: number; pending_count: number }
interface TodayTrip { uuid: string; trip_no: string | null; zone: string | null; destination: string | null; departs_at: string | null; plate_no: string | null; platform: string | null; available_seats: number | null; capacity: number | null; sold_seats: number; status: string; display_status?: string; legs?: unknown[] }
interface Log { company: string | null; entry_type: string; memo: string | null; amount_sen: number; balance_after_sen: number; posted_at: string }
interface Dashboard {
    companies: Company[]
    balance_sen: number
    paid_this_month_sen: number
    topped_up_this_month_sen: number
    pending_count: number
    today_trips: TodayTrip[]
    recent_logs: Log[]
}

const api = useApi()
const { can } = useMe()
const canEditLogo = computed(() => can('operator.dashboard.write') || can('operator.users.write'))
const data = ref<Dashboard | null>(null)
const error = ref<string | null>(null)
onMounted(async () => {
    try {
        data.value = (await api.get<{ data: Dashboard }>('/operator-portal/dashboard'))?.data ?? null
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load the dashboard.'
    }
})

// The operator licence to renew (user, 2 Jan 2027): from 120 days before it expires, as APAD wants it 90 days before. GET /operator-portal/permits.
interface Permit { id: number; name: string; expires_on: string | null; renew_by: string | null; days_left: number | null; state: string; submitted: boolean; missing_terminal: string | null }
const permits = ref<Permit[]>([])
const licences = ref<Permit[]>([]) // in force, not yet due for renewal: only its end date is shown
const missing = ref<Permit[]>([]) // the terminal is not on the latest permit uploaded
onMounted(async () => {
    if (!can('operator.permits.read')) return
    try {
        const res = await api.get<{ data: { operators: Permit[] } }>('/operator-portal/permits')
        licences.value = res.data.operators.filter((p) => p.state === 'valid')
        missing.value = res.data.operators.filter((p) => p.missing_terminal)
        permits.value = res.data.operators.filter((p) => ['renew', 'expired'].includes(p.state) && !p.submitted)
    } catch {
        permits.value = [] // the Permits page shows the error
    }
})

const rm = (sen: number | null | undefined) => sen == null ? '-' : `RM ${(sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const ENTRY: Record<string, string> = { wallet_topup: 'Top-up', wallet_deduction: 'Deduction', gate_charge: 'Entry charge', legacy_catchup: 'Brought forward', payout: 'Payout' }
const statusOf = (t: TodayTrip) => t.display_status ?? t.status

const tripColumns: TableColumn<TodayTrip>[] = [
    { id: 'time', header: 'Time', cell: ({ row }) => klTime(row.original.departs_at, { hour: '2-digit', minute: '2-digit' }) },
    { accessorKey: 'trip_no', header: 'Trip No', cell: ({ row }) => row.original.trip_no ?? '-' },
    { id: 'destination', header: 'Destination', cell: ({ row }) => (row.original.legs?.length ?? 0) > 0 ? `${row.original.legs!.length} zones` : row.original.zone ?? row.original.destination ?? '-' },
    { accessorKey: 'plate_no', header: 'Plate', cell: ({ row }) => row.original.plate_no ?? '-' },
    { accessorKey: 'platform', header: 'Platform', cell: ({ row }) => row.original.platform ?? '-' },
    { id: 'seats', header: 'Seats', cell: ({ row }) => `${row.original.sold_seats} / ${row.original.capacity ?? '-'}` },
    { id: 'status', header: 'Status', cell: ({ row }) => h(resolveComponent('UBadge'), { label: tripStatusLabels[statusOf(row.original)] ?? statusOf(row.original), color: tripStatusColor(statusOf(row.original)), variant: 'soft', class: 'rounded-full' }) },
    { id: 'waybill', header: 'Waybill', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: `/trips/${row.original.uuid}`, class: 'inline-flex items-center gap-1 text-primary hover:underline' }, () => [h(resolveComponent('UIcon'), { name: 'i-bx-printer', class: 'size-4' }), 'Waybill']) },
]
const logColumns: TableColumn<Log>[] = [
    { id: 'date', header: 'Date', cell: ({ row }) => klTime(row.original.posted_at, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) },
    { id: 'type', header: 'Type', cell: ({ row }) => h(resolveComponent('UBadge'), { label: ENTRY[row.original.entry_type] ?? row.original.entry_type, color: 'neutral', variant: 'soft', class: 'rounded-full' }) },
    { id: 'amount', header: 'Amount', cell: ({ row }) => `${row.original.amount_sen >= 0 ? '+' : '−'}${rm(Math.abs(row.original.amount_sen))}` },
    { id: 'balance', header: 'Balance After', cell: ({ row }) => rm(row.original.balance_after_sen) },
    { id: 'reference', header: 'Reference', cell: ({ row }) => [row.original.memo, (data.value?.companies.length ?? 0) > 1 ? row.original.company : null].filter(Boolean).join(' · ') || '-' },
]
</script>

<template>
    <div>
        <OpsBreadcrumb title="Dashboard" />
        <UAlert v-if="error" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" class="mb-4" />

        <!-- v3 dashboard look (user, 15 Dec 2026: keep the original v3 style and colouring): four metric cards, then cards. -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 md:gap-6">
            <OpsMetricCard label="Credit balance" :value="data ? data.balance_sen : null" :money="true" icon="i-bx-wallet" />
            <OpsMetricCard label="Paid this month" :value="data ? data.paid_this_month_sen : null" :money="true" icon="i-bx-receipt" />
            <OpsMetricCard label="Topped up this month" :value="data ? data.topped_up_this_month_sen : null" :money="true" icon="i-bx-coin" />
            <OpsMetricCard label="My trips today" :value="data ? data.today_trips.length : null" icon="i-bx-bus" />
        </div>

        <UAlert
            v-if="data?.pending_count"
            color="warning"
            variant="soft"
            icon="i-bx-clock"
            class="mt-4"
            :title="`${data.pending_count} top-up request${data.pending_count === 1 ? '' : 's'} waiting for approval`"
            :actions="[{ label: 'View', to: '/credit', color: 'warning', variant: 'outline' }]"
        />

        <UAlert
            v-for="p in permits"
            :key="p.id"
            :color="p.state === 'expired' ? 'error' : 'warning'"
            variant="soft"
            icon="i-bx-file"
            class="mt-4"
            :title="p.state === 'expired' ? `${p.name}: your APAD operator licence expired on ${formatDate(p.expires_on!)}` : `${p.name}: renew your APAD operator licence by ${formatDate(p.renew_by!)} (it ends on ${formatDate(p.expires_on!)})`"
            :actions="[{ label: 'Upload renewal', to: '/permits', color: p.state === 'expired' ? 'error' : 'warning', variant: 'outline' }]"
        />

        <p v-for="p in licences" :key="`licence-${p.id}`" class="mt-4 text-sm text-gray-500">
            {{ p.name }}: your APAD operator licence ends on <NuxtLink to="/permits" class="font-medium text-gray-800 hover:underline dark:text-white/90">{{ formatDate(p.expires_on!) }}</NuxtLink>
        </p>
        <UAlert
            v-for="p in missing"
            :key="`missing-${p.id}`"
            color="warning"
            variant="soft"
            icon="i-bx-file"
            class="mt-4"
            :title="`${p.name}: ${p.missing_terminal} is not on your APAD permit`"
            description="Ask APAD to add it, then upload the new permit."
            :actions="[{ label: 'View', to: '/permits', color: 'warning', variant: 'outline' }]"
        />

        <!-- Company logo (user, 18 Dec 2026: operators could not update their logo): one per terminal the operator runs from. -->
        <div v-if="data?.companies.length" class="mt-6 rounded-2xl border border-(--ops-border) bg-(--ops-card) px-5 py-4">
            <h3 class="mb-3 text-lg font-semibold text-gray-800 dark:text-white/90">Company logo</h3>
            <div class="flex flex-wrap gap-6">
                <div v-for="c in data.companies" :key="c.bus_company" class="flex items-center gap-3">
                    <CompanyLogoEditor
                        :logo-url="c.logo_url"
                        :endpoint="`/operator-portal/companies/${c.bus_company}/logo`"
                        :name="c.name"
                        :editable="canEditLogo"
                        @updated="(url) => { c.logo_url = url }"
                    />
                    <div v-if="data.companies.length > 1" class="text-sm">
                        <p class="font-medium text-gray-800 dark:text-white/90">{{ c.name }}</p>
                        <p class="text-gray-500">{{ c.terminal }}</p>
                    </div>
                </div>
            </div>
        </div>

        <OpsListCard
            v-if="(data?.companies.length ?? 0) > 1"
            class="mt-6"
            title="Credit per terminal"
            :items="data!.companies.map((c) => ({ label: c.terminal ? `${c.name} · ${c.terminal}` : c.name, value: rm(c.balance_sen) }))"
        />

        <div class="mt-6 rounded-2xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex items-center justify-between px-5 py-4">
                <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Today's trips</h3>
                <UButton label="All trips" variant="link" to="/trips" trailing-icon="i-bx-chevron-right" />
            </div>
            <UTable :data="data?.today_trips ?? []" :columns="tripColumns" empty="No trips scheduled for today.">
                <template v-if="!data && !error" #empty><AppFetching /></template>
            </UTable>
        </div>

        <div class="mt-6 rounded-2xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex items-center justify-between px-5 py-4">
                <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Recent credit movements</h3>
                <UButton label="All logs" variant="link" to="/credit-logs" trailing-icon="i-bx-chevron-right" />
            </div>
            <UTable :data="data?.recent_logs ?? []" :columns="logColumns" empty="No credit movements yet.">
                <template v-if="!data && !error" #empty><AppFetching /></template>
            </UTable>
        </div>
    </div>
</template>
