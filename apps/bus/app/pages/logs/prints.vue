<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Print Logs (ttklia-v2 print-receipt-logs): every printed receipt or pass, v2's copied in (table `print_logs`) and v3's
// own order prints from 16/12/2026. Search: staff, what was printed, IP address. GET /bus/logs/prints.
// Permission: bus.logs_prints.read (doc 27).
useHead({ title: 'Print Logs' })

interface Row extends Record<string, unknown> {
    id: number
    printed_at: string
    user_name: string | null
    subject_type: 'order' | 'tour_order' | 'cash_session' | 'other'
    subject_ref: string | null
    order_uuid: string | null
    ip_address: string | null
    user_agent: string | null
    url: string | null
}

const kinds: Record<Row['subject_type'], string> = { order: 'Booking', tour_order: 'Tour order', cash_session: 'Session', other: 'Other' }
const text = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))
const columns: TableColumn<Row>[] = [
    { accessorKey: 'printed_at', header: 'Printed At', cell: ({ row }) => formatDateTime(row.original.printed_at) },
    { accessorKey: 'user_name', header: 'Printed By', cell: ({ row }) => text(row.original.user_name) },
    { accessorKey: 'subject_type', header: 'Type', cell: ({ row }) => kinds[row.original.subject_type] ?? row.original.subject_type },
    {
        accessorKey: 'subject_ref',
        header: 'Printed',
        cell: ({ row }) => row.original.order_uuid
            ? h(resolveComponent('NuxtLink'), { to: `/bookings/${row.original.order_uuid}`, class: 'text-primary hover:underline' }, () => text(row.original.subject_ref))
            : text(row.original.subject_ref),
    },
    { accessorKey: 'ip_address', header: 'IP Address', cell: ({ row }) => h('span', { class: 'font-mono' }, text(row.original.ip_address)) },
    { accessorKey: 'user_agent', header: 'Device', cell: ({ row }) => h('span', { class: 'block max-w-80 truncate', title: row.original.user_agent ?? '' }, text(row.original.user_agent)) },
]

const filters: OpsListFilter[] = [
    { key: 'subject_type', label: 'Type', items: Object.entries(kinds).map(([value, label]) => ({ label, value })) },
    { key: 'date_from', label: 'Date From', type: 'date' },
    { key: 'date_to', label: 'Date To', type: 'date' },
]
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({ search, path: '/bus/logs/prints', workspaceScoped: true, query: () => chosen(filterValues.value) })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Print Logs"
        subject="prints"
        :filters="filters"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :export-all="list.loadAll"
        @filter="list.load()"
        @page="list.load"
    />
</template>
