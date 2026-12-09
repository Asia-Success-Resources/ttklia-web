<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Top up requests: operator credit top-ups by bank transfer (table `wallet_topup_requests`). Permission: bus.top_up_requests.read (doc 27).
// Every request is decided here, v2 Lalaport's too (user, 7 Dec 2026: "any topup request, redirect to v3 no matter
// what"; legacy:sync-lalaport-credit copies them in as pending). Approve credits the operator's wallet.
// GET /api/ops/w/{workspace}/top-up-requests, POST …/{id}/approve, POST …/{id}/reject (bus.top_up_requests.write).
// As in v2 (user, 8 Dec 2026): operators send them from the operator portal with the bank slip; the list shows the slip,
// who asked and who decided, and a pending row's status cell opens the picker (Approved / Rejected).
// CRUD (user, 9 Dec 2026: "Enable CRUD with approval and rejection"): staff add a request for a bus company (POST
// …/top-up-requests, multipart with the optional slip), edit a pending one (POST …/{id}) and delete a pending or
// rejected one (DELETE …/{id}); an approved request has credited the wallet and stays. The list opens on All.
useHead({ title: 'Top-up requests' })

interface Row extends Record<string, unknown> {
    id: number
    bus_company: number | null
    organisation_name: string | null
    amount_sen: number
    bank_reference: string | null
    status: string
    reject_reason: string | null
    review_note: string | null
    requested_by_name: string | null
    reviewed_by_name: string | null
    reviewed_at: string | null
    receipt_url: string | null
    receipt_name: string | null
    receipt_in_v2: boolean
    created_at: string
}

const { can } = useMe()
const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const toast = useToast()
const reason = useReasonAction()
const confirmRow = ref<Row | null>(null)
const note = ref('')
const canWrite = computed(() => can('bus.top_up_requests.write'))

const search = ref('')
const status = ref<string | undefined>(undefined)
const list = useApiList<Row>({ search, path: '/top-up-requests', workspaceScoped: true, query: () => ({ status: status.value }) })
onMounted(() => list.load())
watch(status, () => list.load())

// OpsModal emits confirm before it closes, so the row is taken first.
async function approve() {
    const row = confirmRow.value
    if (!row) return
    try {
        await api.post(path(`/top-up-requests/${row.id}/approve`), { note: note.value.trim() || null }, `topup-approve-${row.id}`)
        toast.add({ title: `RM${formatSen(row.amount_sen)} added to ${row.organisation_name ?? 'the operator'}'s credit`, color: 'success' })
        await list.load()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to approve', color: 'error' })
    }
}
function askApprove(row: Row) {
    note.value = ''
    confirmRow.value = row
}
function pickStatus(row: Row, status: string) {
    if (status === 'approved') askApprove(row)
    else if (status === 'rejected') reject(row)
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

// ---------------------------------------------------------------- add, edit, delete
const options = useBusOptions()
const upload = useUpload()
const editing = ref<Row | null>(null)
const slip = ref<File | null>(null)
const progress = ref<number | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({ bus_company: '', amount: '', bank_reference: '' }))
function openForm(row?: Row) {
    editing.value = row ?? null
    slip.value = null
    progress.value = null
    if (!options.operators.value.length) options.load('operators')
    show(row ? { bus_company: row.bus_company ? String(row.bus_company) : '', amount: (row.amount_sen / 100).toFixed(2), bank_reference: row.bank_reference ?? '' } : {})
}
function pickSlip(e: Event) {
    slip.value = (e.target as HTMLInputElement).files?.[0] ?? null
}
async function save() {
    const d = form.data
    const fd = new FormData()
    if (d.bus_company) fd.append('bus_company', d.bus_company)
    fd.append('amount', d.amount.trim())
    fd.append('bank_reference', d.bank_reference.trim())
    if (slip.value) fd.append('receipt', slip.value)
    const row = editing.value
    const ok = await submit(() => upload.post(path(row ? `/top-up-requests/${row.id}` : '/top-up-requests'), fd, (p) => { progress.value = p }))
    progress.value = null
    if (ok) {
        toast.add({ title: row ? 'Top-up request saved' : 'Top-up request added', color: 'success' })
        await list.load()
    }
}
const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: 'Delete Top-up Request',
    message: `RM${formatSen(row.amount_sen)} for ${row.organisation_name ?? 'the operator'}${row.bank_reference ? ` (${row.bank_reference})` : ''}. Nothing was credited for it. This cannot be undone.`,
    done: 'Top-up request deleted',
    run: async () => { await api.del(path(`/top-up-requests/${row.id}`)); await list.load() },
})

const columns: TableColumn<Row>[] = [
    { accessorKey: 'created_at', header: 'Requested at', cell: ({ row }) => formatDateTime(row.original.created_at) },
    { accessorKey: 'organisation_name', header: 'Operator' },
    { accessorKey: 'amount_sen', header: 'Amount (RM)', cell: ({ row }) => formatSen(row.original.amount_sen as number | null) },
    { accessorKey: 'bank_reference', header: 'Reference' },
    {
        id: 'receipt',
        header: 'Receipt',
        cell: ({ row }) => (row.original.receipt_url
            ? h('a', { href: row.original.receipt_url, target: '_blank', rel: 'noopener', class: 'text-primary hover:underline', title: row.original.receipt_name ?? undefined }, 'View')
            : h('span', { class: 'text-gray-500', title: row.original.receipt_in_v2 ? 'The slip was sent on v2; open it there.' : undefined }, row.original.receipt_in_v2 ? 'In v2' : '-')),
    },
    { accessorKey: 'requested_by_name', header: 'Requested by', cell: ({ row }) => row.original.requested_by_name ?? '-' },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('OpsStatusCell'), {
            status: row.original.status,
            options: row.original.status === 'pending' && canWrite.value ? ['approved', 'rejected'] : [],
            onChange: (status: string) => pickStatus(row.original, status),
        }),
    },
    { accessorKey: 'reviewed_by_name', header: 'Reviewed by', cell: ({ row }) => row.original.reviewed_by_name ?? '-' },
    { accessorKey: 'reviewed_at', header: 'Reviewed at', cell: ({ row }) => formatDateTime(row.original.reviewed_at) },
    { id: 'note', header: 'Note', cell: ({ row }) => row.original.reject_reason ?? row.original.review_note ?? '-' },
    actionsColumn<Row>((row) => (!canWrite.value ? [] : [
        ...(row.status === 'pending'
            ? [
                { label: 'Approve', icon: 'i-bx-check', onSelect: () => askApprove(row) },
                { label: 'Reject', icon: 'i-bx-x', onSelect: () => reject(row) },
                { label: 'Edit', icon: 'i-bx-edit', onSelect: () => openForm(row) },
            ]
            : []),
        ...(row.status !== 'approved' ? [{ label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askDelete(row) }] : []),
    ])),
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
            <UButton v-if="canWrite" label="Add Request" icon="i-bx-plus" @click="openForm()" />
        </template>
    </OpsListPage>
    <OpsModal :open="!!confirmRow" title="Approve Top-up Request" confirm-label="Approve" @update:open="(v: boolean) => { if (!v) confirmRow = null }" @confirm="approve">
        <p v-if="confirmRow">
            Add <strong>RM{{ formatSen(confirmRow.amount_sen) }}</strong> to {{ confirmRow.organisation_name ?? 'the operator' }}'s credit?
            <span v-if="confirmRow.bank_reference">Bank reference {{ confirmRow.bank_reference }}.</span>
        </p>
        <p v-if="confirmRow && !confirmRow.receipt_url" class="mt-2 text-sm text-warning">
            {{ confirmRow.receipt_in_v2 ? 'The bank slip was sent on v2: check it there first.' : 'No bank slip attached.' }}
        </p>
        <a v-else-if="confirmRow?.receipt_url" :href="confirmRow.receipt_url" target="_blank" rel="noopener" class="mt-2 inline-block text-sm text-primary hover:underline">View the bank slip</a>
        <UFormField label="Note" class="mt-4">
            <UInput v-model="note" maxlength="500" placeholder="Optional" class="w-full" />
        </UFormField>
    </OpsModal>
    <OpsReasonModal :action="reason" />
    <OpsFormModal v-model:open="form.open" :title="editing ? 'Edit Top-up Request' : 'Add Top-up Request'" :saving="form.saving" :error="form.error" submit-label="Save" @submit="save">
        <OpsFormField label="Bus company" required full :error="fieldError('bus_company')">
            <USelectMenu v-model="form.data.bus_company" :items="options.operators.value" value-key="value" placeholder="Choose the bus company" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Amount (RM)" required :error="fieldError('amount')"><UInput v-model="form.data.amount" type="number" min="1" step="0.01" class="w-full" /></OpsFormField>
        <OpsFormField label="Bank reference" :error="fieldError('bank_reference')"><UInput v-model="form.data.bank_reference" maxlength="80" class="w-full" /></OpsFormField>
        <OpsFormField :label="editing?.receipt_url ? 'Bank slip (choose a file to replace it)' : 'Bank slip'" full :error="fieldError('receipt')">
            <input type="file" accept=".jpg,.jpeg,.png,.webp,.heic,.pdf" class="block w-full text-sm" @change="pickSlip">
            <a v-if="editing?.receipt_url" :href="editing.receipt_url" target="_blank" rel="noopener" class="mt-1 inline-block text-sm text-primary hover:underline">View the current slip</a>
            <p v-if="progress !== null" class="mt-1 text-xs text-gray-500">Uploading {{ progress }}%</p>
        </OpsFormField>
    </OpsFormModal>
    <OpsDeleteModal :action="del" />
</template>
