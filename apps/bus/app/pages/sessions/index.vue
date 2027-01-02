<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { ClosingFix } from '~/types/sale'

// Sessions: counter cash sessions (table `cash_sessions`). Permission: bus.sessions.read (doc 27).
// GET /api/ops/w/{workspace}/cash-sessions (ttklia-api). View opens the session (v2 sessions/show) with its receipt.
useHead({ title: 'Sessions' })

interface Row extends Record<string, unknown> {
    id: number
    opened_at: string
    closed_at: string | null
    opening_float_sen: number
    expected_sen: number | null
    counted_sen: number | null
    variance_sen: number | null
    card_system_sen: number | null
    ewallet_system_sen: number | null
    card_settled_sen: number | null
    ewallet_settled_sen: number | null
    closing_fixes: ClosingFix[] | null
    /** Who ran the session and at which counter (GET /cash-sessions adds both). */
    user_name: string | null
    counter_name: string | null
}

const columns: TableColumn<Row>[] = [
    // { accessorKey: 'id', header: 'ID' },
    { accessorKey: 'user_name', header: 'Staff', cell: ({ row }) => h('span', { class: 'font-medium' }, row.original.user_name ?? '-') },
    { accessorKey: 'counter_name', header: 'Counter', cell: ({ row }) => row.original.counter_name ?? '-' },
    { accessorKey: 'opened_at', header: 'Opened at', cell: ({ row }) => formatDateTime(row.original.opened_at) },
    {
        accessorKey: 'closed_at',
        header: 'Closed at',
        cell: ({ row }) => (row.original.closed_at
            ? formatDateTime(row.original.closed_at)
            : h(resolveComponent('UBadge'), { label: 'Open', color: 'success', variant: 'soft' })),
    },
    { accessorKey: 'opening_float_sen', header: 'Opening float (RM)', cell: ({ row }) => formatSen(row.original.opening_float_sen as number | null) },
    { accessorKey: 'expected_sen', header: 'Expected (RM)', cell: ({ row }) => formatSen(row.original.expected_sen as number | null) },
    { accessorKey: 'counted_sen', header: 'Counted (RM)', cell: ({ row }) => formatSen(row.original.counted_sen as number | null) },
    { accessorKey: 'variance_sen', header: 'Variance (RM)', cell: ({ row }) => formatSen(row.original.variance_sen as number | null) },
    { accessorKey: 'card_settled_sen', header: 'Card settled (RM)', cell: ({ row }) => formatSen(row.original.card_settled_sen) },
    { accessorKey: 'ewallet_settled_sen', header: 'E-wallet settled (RM)', cell: ({ row }) => formatSen(row.original.ewallet_settled_sen) },
    {
        id: 'settlement_difference',
        header: 'Settled - system (RM)',
        cell: ({ row: { original: r } }) => formatSen(r.card_settled_sen === null ? null
            : r.card_settled_sen + (r.ewallet_settled_sen ?? 0) - (r.card_system_sen ?? 0) - (r.ewallet_system_sen ?? 0)),
    },
    { id: 'fixed_by', header: 'Fixed by', cell: ({ row }) => row.original.closing_fixes?.at(-1)?.name ?? '-' },
]

const { resolveTo } = useOpsShell()
const search = ref('')
const list = useApiList<Row>({ search, path: '/cash-sessions', workspaceScoped: true })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Sessions"
        subject="sessions"
        :rows="list.rows.value"
        :columns="columns"
        :show-to="(r: Row) => resolveTo(`/sessions/${r.id}`)"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :export-all="list.loadAll"
    
        @page="list.load"
    />
</template>
