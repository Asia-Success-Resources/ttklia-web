<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Operator dashboard, as ttklia-v2's operator dashboard (bo.ttklia.com, admin/bus/operator-dashboard): Credit Balance,
// Paid This Month, Topped Up This Month (and pending top-ups); Today's Trips (Time, Trip No, Destination, Plate,
// Platform, Seats, Status, Waybill) with "All trips"; Recent Credit Movements (Date, Type, Amount, Balance After,
// Reference) with "All logs". One operator may run from more than one terminal: the balance cards add them up and
// the per-terminal balances are listed under them.
// GET /api/operator-portal/dashboard (ttklia-api). Permission: operator.dashboard.read. Times in Malaysia time.
useHead({ title: 'Dashboard' })

interface Company { bus_company: number; name: string; terminal: string | null; balance_sen: number | null; paid_this_month_sen: number; topped_up_this_month_sen: number; pending_count: number }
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
const data = ref<Dashboard | null>(null)
const error = ref<string | null>(null)
onMounted(async () => {
    try {
        data.value = (await api.get<{ data: Dashboard }>('/operator-portal/dashboard'))?.data ?? null
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load the dashboard.'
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
    { id: 'type', header: 'Type', cell: ({ row }) => h(resolveComponent('UBadge'), { label: ENTRY[row.original.entry_type] ?? row.original.entry_type, color: row.original.amount_sen >= 0 ? 'success' : 'error', variant: 'soft' }) },
    { id: 'amount', header: 'Amount', cell: ({ row }) => h('span', { class: row.original.amount_sen >= 0 ? 'text-success' : 'text-error' }, `${row.original.amount_sen >= 0 ? '+' : '−'}${rm(Math.abs(row.original.amount_sen))}`) },
    { id: 'balance', header: 'Balance After', cell: ({ row }) => rm(row.original.balance_after_sen) },
    { id: 'reference', header: 'Reference', cell: ({ row }) => [row.original.memo, (data.value?.companies.length ?? 0) > 1 ? row.original.company : null].filter(Boolean).join(' · ') || '-' },
]
</script>

<template>
    <div>
        <OpsBreadcrumb title="Dashboard" />
        <UAlert v-if="error" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" class="mb-4" />

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3 md:gap-6">
            <OpsMetricCard label="Credit Balance" :value="data ? data.balance_sen / 100 : null" :money="true" icon="i-bx-wallet" />
            <OpsMetricCard label="Paid This Month" :value="data ? data.paid_this_month_sen / 100 : null" :money="true" icon="i-bx-receipt" />
            <OpsMetricCard label="Topped Up This Month" :value="data ? data.topped_up_this_month_sen / 100 : null" :money="true" icon="i-bx-coin" />
        </div>

        <UAlert
            v-if="data?.pending_count"
            color="warning"
            variant="soft"
            icon="i-bx-time"
            class="mt-4"
            :title="`${data.pending_count} top-up request${data.pending_count === 1 ? '' : 's'} waiting for approval`"
            :actions="[{ label: 'View', to: '/credit', color: 'warning', variant: 'outline' }]"
        />

        <div v-if="(data?.companies.length ?? 0) > 1" class="mt-4 rounded-2xl border border-(--ops-border) bg-(--ops-card) p-5">
            <h3 class="mb-3 text-sm font-semibold text-highlighted">Credit per terminal</h3>
            <ul class="divide-y divide-default text-sm">
                <li v-for="c in data!.companies" :key="c.bus_company" class="flex items-center justify-between py-2">
                    <span>{{ c.name }}<span v-if="c.terminal" class="text-muted"> · {{ c.terminal }}</span></span>
                    <span class="font-medium text-highlighted">{{ rm(c.balance_sen) }}</span>
                </li>
            </ul>
        </div>

        <div class="mt-6 rounded-2xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex items-center justify-between px-5 py-4">
                <h3 class="text-lg font-semibold text-highlighted">Today's Trips</h3>
                <UButton label="All trips" variant="link" to="/trips" trailing-icon="i-bx-chevron-right" />
            </div>
            <UTable :data="data?.today_trips ?? []" :columns="tripColumns" empty="No trips scheduled for today.">
                <template v-if="!data && !error" #empty><AppFetching /></template>
            </UTable>
        </div>

        <div class="mt-6 rounded-2xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex items-center justify-between px-5 py-4">
                <h3 class="text-lg font-semibold text-highlighted">Recent Credit Movements</h3>
                <UButton label="All logs" variant="link" to="/credit-logs" trailing-icon="i-bx-chevron-right" />
            </div>
            <UTable :data="data?.recent_logs ?? []" :columns="logColumns" empty="No credit movements yet.">
                <template v-if="!data && !error" #empty><AppFetching /></template>
            </UTable>
        </div>
    </div>
</template>
