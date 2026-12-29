<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Tour orders: list (table `orders`). Permission: bus.tour_orders.read (doc 27).
// GET /api/ops/w/{workspace}/orders?kind=tour (ttklia-api): orders with a tour line.
useHead({ title: 'Tour orders' })

interface Row extends Record<string, unknown> {
    uuid: string
    title: string | null
    travel_date: string | null
    departure: { origin: string | null; destination: string | null; date: string; time: string | null } | null
    contact_name: string | null
    channel: string
    total_pax: number | null
    total_sen: number
    status: string
    created_at: string
}

const { resolveTo } = useOpsShell()
const columns: TableColumn<Row>[] = [
    { accessorKey: 'uuid', header: 'Code', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: resolveTo(`/bookings/${row.original.uuid}`), class: 'font-medium text-primary hover:underline' }, () => row.original.uuid.slice(0, 8).toUpperCase()) },
    { accessorKey: 'title', header: 'Tour', cell: ({ row }) => row.original.title?.replace(/ - [^-]*$/, '') ?? '-' },
    { id: 'route', header: 'Route', cell: ({ row }) => [row.original.departure?.origin, row.original.departure?.destination].filter(Boolean).join(' → ') || '-' },
    { id: 'date', header: 'Date', cell: ({ row }) => (row.original.departure ? formatDate(row.original.departure.date) : '-') },
    { id: 'time', header: 'Time', cell: ({ row }) => (row.original.departure?.time ? klTime(row.original.travel_date, { hour: '2-digit', minute: '2-digit' }) : '-') },
    { accessorKey: 'contact_name', header: 'Customer', cell: ({ row }) => row.original.contact_name ?? '-' },
    { accessorKey: 'total_pax', header: 'Pax' },
    { accessorKey: 'total_sen', header: 'Total', cell: ({ row }) => formatSen(row.original.total_sen) },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => h(resolveComponent('UBadge'), { label: orderStatusLabel(row.original), color: orderStatusColor(row.original.status), variant: 'soft' }) },
    { accessorKey: 'channel', header: 'Channel', cell: ({ row }) => row.original.channel.charAt(0).toUpperCase() + row.original.channel.slice(1) },
    { accessorKey: 'created_at', header: 'Sold At', cell: ({ row }) => formatDateTime(row.original.created_at) },
]

const search = ref('')
const list = useApiList<Row>({ search, path: '/orders', workspaceScoped: true, query: { kind: 'tour' } })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Tour orders"
        subject="tour orders"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :export-all="list.loadAll"
        :show-to="(row) => resolveTo(`/bookings/${row.uuid}`)"
        @page="list.load"
    />
</template>
