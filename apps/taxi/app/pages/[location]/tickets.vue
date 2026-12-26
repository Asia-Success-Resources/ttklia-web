<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Tickets: queue tickets (chee), lines A and B (table `taxi_tickets`). Permission: taxi.tickets.read (doc 27).
// GET /api/ops/w/{workspace}/taxi/tickets (ttklia-api TaxiTicketController).
useHead({ title: 'Tickets' })

interface Row extends Record<string, unknown> {
    number: string
    line: string | null
    status: string
    plate_no: string | null
    driver_name: string | null
    vehicle_class: string | null
    kind: string
    fee_sen: number
    sst_sen: number
    fee_outcome: string
    issued_at: string
}

const words = (value: unknown) => String(value ?? '—').replaceAll('_', ' ')
const columns: TableColumn<Row>[] = [
    { accessorKey: 'number', header: 'Number' },
    { accessorKey: 'line', header: 'Line' },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => words(row.original.status) },
    { accessorKey: 'plate_no', header: 'Plate' },
    { accessorKey: 'driver_name', header: 'Driver' },
    { accessorKey: 'vehicle_class', header: 'Vehicle type', cell: ({ row }) => words(row.original.vehicle_class) },
    { accessorKey: 'kind', header: 'Kind', cell: ({ row }) => words(row.original.kind) },
    { accessorKey: 'fee_sen', header: 'Fee (RM)', cell: ({ row }) => formatSen(row.original.fee_sen) },
    { accessorKey: 'sst_sen', header: 'SST (RM)', cell: ({ row }) => formatSen(row.original.sst_sen) },
    { accessorKey: 'fee_outcome', header: 'Fee outcome' },
    { accessorKey: 'issued_at', header: 'Taken', cell: ({ row }) => new Date(row.original.issued_at).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) },
]

const search = ref('')
const list = useApiList<Row>({ search, path: '/taxi/tickets', workspaceScoped: true })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Tickets"
        subject="tickets"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :export-all="list.loadAll"
    
        @page="list.load"
    />
</template>
