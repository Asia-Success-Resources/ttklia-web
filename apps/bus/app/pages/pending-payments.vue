<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { BookingRow } from '~/utils/bookingWorkbook'

// Pending Payment (user, 29 Dec 2026): kiosk bookings whose card payment failed and that the customer now pays at the
// counter. The seats are kept until Pay Before; after that the booking leaves this list. Scan the QR on the kiosk's slip
// (or type its code) in the search; Take Payment is on the booking page.
// GET /api/ops/w/{workspace}/bus/bookings?status=pending_payment (ttklia-api). Permission: bus.bookings.read (doc 27).
useHead({ title: 'Pending Payment' })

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
]

// The customer walks over within minutes: keep the list current.
let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
    list.load()
    timer = setInterval(() => {
        if (!document.hidden && !list.pending.value) list.load(list.pagination.value?.current_page)
    }, 15_000)
})
onUnmounted(() => {
    if (timer) clearInterval(timer)
})
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Pending Payment"
        subject="pending payments"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :show-to="(row) => resolveTo(`/bookings/${row.uuid}`)"
        @page="list.load"
    />
</template>
