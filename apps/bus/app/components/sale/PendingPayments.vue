<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { BookingRow } from '~/utils/bookingWorkbook'

// Pending Payment (user, 29 Dec 2026): kiosk bookings whose card payment failed and that the customer now pays at the
// counter. The seats are kept until Pay Before; after that the booking leaves this list. Scan the QR on the kiosk's slip
// (or type its code) in the search; Take Payment is on the booking page. A tab of the Sale Dashboard beside Ticket
// Collection (user, 30 Dec 2026), no longer a page of its own.
// GET /api/ops/w/{workspace}/bus/bookings?status=pending_payment (ttklia-api). Permission: bus.bookings.read (doc 27).
/** `active`: the tab is open; the list is read only then. */
const props = defineProps<{ active: boolean }>()

const { resolveTo } = useOpsShell()
const search = ref('')
const list = useApiList<BookingRow>({ search, path: '/bus/bookings', workspaceScoped: true, query: () => ({ status: 'pending_payment' }) })

const columns: TableColumn<BookingRow>[] = [
    { accessorKey: 'code', header: 'Code', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: resolveTo(`/bookings/${row.original.uuid}`), class: 'font-medium text-primary hover:underline' }, () => row.original.code) },
    { id: 'pay_before', header: 'Pay Before', cell: ({ row }) => klTime(row.original.pay_before ?? null, { hour: '2-digit', minute: '2-digit' }) },
    { accessorKey: 'total_sen', header: 'Amount', cell: ({ row }) => formatSen(row.original.total_sen) },
    { id: 'kiosk', header: 'Kiosk', cell: ({ row }) => row.original.kiosk ?? '-' },
    { id: 'zone', header: 'Zone', cell: ({ row }) => row.original.zone ?? '-' },
    { id: 'operator', header: 'Operator', cell: ({ row }) => row.original.operator ?? '-' },
    { id: 'date', header: 'Date', cell: ({ row }) => klTime(row.original.departs_at, { day: '2-digit', month: '2-digit', year: 'numeric' }) },
    { id: 'time', header: 'Time', cell: ({ row }) => klTime(row.original.departs_at, { hour: '2-digit', minute: '2-digit' }) },
    { id: 'seats', header: 'Seat', cell: ({ row }) => row.original.seats.join(', ') || '-' },
    { accessorKey: 'total_pax', header: 'Pax' },
    { id: 'action', header: () => h('div', { class: 'text-right' }, 'Action') },
]

// The customer walks over within minutes: keep the list current.
let timer: ReturnType<typeof setInterval> | null = null
watch(() => props.active, (open) => open && list.load(), { immediate: true })
onMounted(() => {
    timer = setInterval(() => {
        if (props.active && !document.hidden && !list.pending.value) list.load(list.pagination.value?.current_page)
    }, 15_000)
})
onUnmounted(() => {
    if (timer) clearInterval(timer)
})
</script>

<template>
    <div>
        <UInput v-model="search" icon="i-bx-search" placeholder="Scan the kiosk slip or type the booking code" size="lg" class="mb-4 w-full sm:max-w-md" />
        <UAlert v-if="list.error.value" class="mb-4" color="error" variant="soft" :title="list.error.value" />
        <div class="overflow-x-auto rounded-xl border border-(--ops-border)">
            <UTable :data="list.rows.value" :columns="columns" :loading="list.pending.value" empty="No pending payments.">
                <template v-if="list.pending.value" #empty><AppFetching /></template>
                <template #action-cell="{ row }">
                    <div class="text-right">
                        <UButton label="View" variant="link" size="sm" color="neutral" :to="resolveTo(`/bookings/${row.original.uuid}`)" />
                    </div>
                </template>
            </UTable>
        </div>
        <OpsPagination v-if="list.pagination.value && list.pagination.value.total > 0" :meta="list.pagination.value" :loading="list.pending.value" @page="list.load" />
    </div>
</template>
