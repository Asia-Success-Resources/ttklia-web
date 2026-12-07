<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Top up requests: operator credit top-ups by bank transfer (table `wallet_topup_requests`). Permission: bus.top_up_requests.read (doc 27).
// Every request is decided here, v2 Lalaport's too (user, 7 Dec 2026: "any topup request, redirect to v3 no matter
// what"; legacy:sync-lalaport-credit copies them in as pending). Approve credits the operator's wallet.
// GET /api/ops/w/{workspace}/top-up-requests, POST …/{id}/approve, POST …/{id}/reject (bus.top_up_requests.write).
useHead({ title: 'Top-up requests' })

interface Row extends Record<string, unknown> {
    id: number
    organisation_name: string | null
    amount_sen: number
    bank_reference: string | null
    status: string
    reject_reason: string | null
    reviewed_at: string | null
    created_at: string
}

const { can } = useMe()
const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const toast = useToast()
const reason = useReasonAction()
const confirmRow = ref<Row | null>(null)

const search = ref('')
const status = ref<string | undefined>('pending')
const list = useApiList<Row>({ search, path: '/top-up-requests', workspaceScoped: true, query: () => ({ status: status.value }) })
onMounted(() => list.load())
watch(status, () => list.load())

// OpsModal emits confirm before it closes, so the row is taken first.
async function approve() {
    const row = confirmRow.value
    if (!row) return
    try {
        await api.post(path(`/top-up-requests/${row.id}/approve`), {}, `topup-approve-${row.id}`)
        toast.add({ title: `RM${formatSen(row.amount_sen)} added to ${row.organisation_name ?? 'the operator'}'s credit`, color: 'success' })
        await list.load()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to approve', color: 'error' })
    }
}
function reject(row: Row) {
    reason.ask({
        title: 'Reject Top-up Request',
        label: 'Reason',
        required: true,
        submitLabel: 'Reject',
        run: async (text) => {
            await api.post(path(`/top-up-requests/${row.id}/reject`), { reason: text }, `topup-reject-${row.id}`)
            toast.add({ title: 'Top-up request rejected', color: 'success' })
            await list.load()
        },
    })
}

const columns: TableColumn<Row>[] = [
    { accessorKey: 'organisation_name', header: 'Operator' },
    { accessorKey: 'amount_sen', header: 'Amount (RM)', cell: ({ row }) => formatSen(row.original.amount_sen as number | null) },
    { accessorKey: 'bank_reference', header: 'Bank reference' },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => statusLabel(row.original.status) },
    { accessorKey: 'reject_reason', header: 'Reject reason' },
    { accessorKey: 'created_at', header: 'Requested at', cell: ({ row }) => formatDateTime(row.original.created_at) },
    actionsColumn<Row>((row) => row.status === 'pending' && can('bus.top_up_requests.write')
        ? [
            { label: 'Approve', icon: 'i-bx-check', onSelect: () => { confirmRow.value = row } },
            { label: 'Reject', icon: 'i-bx-x', onSelect: () => reject(row) },
        ]
        : []),
]
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Top up requests"
        subject="top up requests"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        @page="list.load"
    >
        <template #actions>
            <USelect
                v-model="status"
                :items="[{ label: 'All', value: undefined }, { label: 'Pending', value: 'pending' }, { label: 'Approved', value: 'approved' }, { label: 'Rejected', value: 'rejected' }]"
                class="w-36"
            />
        </template>
    </OpsListPage>
    <OpsModal :open="!!confirmRow" title="Approve Top-up Request" confirm-label="Approve" @update:open="(v: boolean) => { if (!v) confirmRow = null }" @confirm="approve">
        <p v-if="confirmRow">
            Add <strong>RM{{ formatSen(confirmRow.amount_sen) }}</strong> to {{ confirmRow.organisation_name ?? 'the operator' }}'s credit?
            <span v-if="confirmRow.bank_reference">Bank reference {{ confirmRow.bank_reference }}.</span>
        </p>
    </OpsModal>
    <OpsReasonModal :action="reason" />
</template>
