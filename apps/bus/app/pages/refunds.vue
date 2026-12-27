<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Refund Requests (table `refunds`): cancelling a paid booking makes one (user, 27 Dec 2026, as v2's Refund Pending).
// The waiting ones show first; someone other than the requester approves or rejects them with bus.refunds.approve.
// Permission: bus.refunds.read (doc 27). TODO(pending: C1) see doc 30.
// GET /api/ops/w/{workspace}/refunds, POST …/{id}/approve, POST …/{id}/reject (ttklia-api).
useHead({ title: 'Refund Requests' })

interface Row extends Record<string, unknown> {
    id: number
    order_uuid: string | null
    amount_sen: number
    reason: string
    status: string
    requested_by_uuid: string | null
    requested_by_name: string | null
    approved_by_name: string | null
    created_at: string
}

const { me, can } = useMe()
const { resolveTo } = useOpsShell()
const search = ref('')
const status = ref('requested')
const list = useApiList<Row>({ search, path: '/refunds', workspaceScoped: true, query: () => ({ status: status.value === 'all' ? undefined : status.value }) })
onMounted(() => list.load())
watch(status, () => list.load())
const decision = useRefundDecision(() => list.load())

const columns: TableColumn<Row>[] = [
    {
        accessorKey: 'order_uuid',
        header: 'Booking',
        cell: ({ row }) => row.original.order_uuid
            ? h(resolveComponent('NuxtLink'), { to: resolveTo(`/bookings/${row.original.order_uuid}`), class: 'font-medium text-primary hover:underline' }, () => row.original.order_uuid!.slice(0, 8).toUpperCase())
            : '-',
    },
    { accessorKey: 'amount_sen', header: 'Amount', cell: ({ row }) => formatSen(row.original.amount_sen) },
    { accessorKey: 'reason', header: 'Reason' },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), { label: refundStatusLabels[row.original.status] ?? row.original.status, color: refundStatusColor(row.original.status), variant: 'soft' }),
    },
    { accessorKey: 'requested_by_name', header: 'Requested by' },
    { accessorKey: 'approved_by_name', header: 'Decided by' },
    actionsColumn<Row>((row) =>
        row.status === 'requested' && row.requested_by_uuid !== me.value?.uuid && can('bus.refunds.approve')
            ? [
                  { label: 'Approve', icon: 'i-bx-check', onSelect: () => decision.approve(row) },
                  { label: 'Reject', icon: 'i-bx-x', color: 'error', onSelect: () => decision.reject(row) },
              ]
            : [],
    ),
]
</script>

<template>
    <div>
        <OpsListPage
            v-model:search="search"
            title="Refund Requests"
            subject="refunds"
            :rows="list.rows.value"
            :columns="columns"
            :loading="list.pending.value"
            :pagination="list.pagination.value"
            :export-all="list.loadAll"
            @page="list.load"
        >
            <template #actions>
                <USelect
                    v-model="status"
                    :items="[{ label: 'Refund Pending', value: 'requested' }, { label: 'Refunded', value: 'succeeded' }, { label: 'Refund Processing', value: 'processing' }, { label: 'Refund Rejected', value: 'failed' }, { label: 'All', value: 'all' }]"
                    class="w-44"
                />
            </template>
        </OpsListPage>
        <RefundDecisionModals :decision="decision" />
    </div>
</template>
