<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'
import type { BusEntryRow } from '~/types/reports'

// The Bus Entry Logs list (Bus → Bus Entries and Logs → Bus Entry Logs), as ttklia-v2's admin/bus/bus-entry-logs (BusEntryLog $indexFields, Lalaport layout): Input, Plate
// Number, Company, Status, Message, Trip Time, Express Type, Platform Charges, Payment Status, Paid By (Deduction / Terminal), Card No (Terminal), Created At. Search: plate
// number, company, input. Filters: Status, Paid By, Date From, Date To. Rows are v2's own until the gate moved to v3 on 1 Dec
// 2026, then v3's in the same wording. GET /bus/entry-logs. Permission: bus.logs_entries.read (doc 27).

type Row = BusEntryRow & Record<string, unknown>

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const columns: TableColumn<Row>[] = [
    { accessorKey: 'input', header: 'Input' },
    { accessorKey: 'plate_number', header: 'Plate Number', cell: ({ row }) => text(row.original.plate_number) },
    { accessorKey: 'company_name', header: 'Company', cell: ({ row }) => text(row.original.company_name) },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), { color: row.original.status === 'Success' ? 'success' : 'error', variant: 'soft', size: 'sm' }, () => row.original.status),
    },
    { accessorKey: 'message', header: 'Message', cell: ({ row }) => text(row.original.message) },
    { accessorKey: 'trip_time', header: 'Trip Time', cell: ({ row }) => text(row.original.trip_time) },
    { accessorKey: 'express_type', header: 'Express Type', cell: ({ row }) => text(row.original.express_type) },
    { accessorKey: 'platform_charges', header: 'Platform Charges', cell: ({ row }) => text(row.original.platform_charges) },
    { accessorKey: 'payment_status', header: 'Payment Status', cell: ({ row }) => text(row.original.payment_status) },
    // User, 15/12/2026: "put it as deduction or terminal. If terminal, add the card no".
    { accessorKey: 'paid_by', header: 'Paid By', cell: ({ row }) => text(row.original.paid_by) },
    { accessorKey: 'card_no', header: 'Card No', cell: ({ row }) => h('span', { class: 'font-mono' }, text(row.original.card_no)) },
    // Already Malaysia time as v2 showed it (YYYY-MM-DD HH:MM:SS).
    { accessorKey: 'created_at', header: 'Created At', cell: ({ row }) => text(row.original.created_at) },
]

const filters: OpsListFilter[] = [
    { key: 'status', label: 'Status', items: [{ label: 'Success', value: 'Success' }, { label: 'Error', value: 'Error' }] },
    { key: 'paid_by', label: 'Paid By', items: [{ label: 'Deduction', value: 'Deduction' }, { label: 'Terminal', value: 'Terminal' }] },
    { key: 'date_from', label: 'Date From', type: 'date' },
    { key: 'date_to', label: 'Date To', type: 'date' },
]
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({ search, path: '/bus/entry-logs', workspaceScoped: true, query: () => chosen(filterValues.value) })
// New gate entries show up without a reload: page 1 is fetched again every 30 s.
let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
    list.load()
    timer = setInterval(() => {
        if (!list.pending.value && (list.pagination.value?.current_page ?? 1) === 1) list.load(1)
    }, 30_000)
})
onBeforeUnmount(() => timer && clearInterval(timer))
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Bus Entry Logs"
        subject="entries"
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
