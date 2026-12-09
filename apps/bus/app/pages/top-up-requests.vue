<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Top up requests: operator credit top-ups by bank transfer (table `wallet_topup_requests`). Permission: bus.top_up_requests.read (doc 27).
// Every request is decided here, v2 Lalaport's too (user, 7 Dec 2026: "any topup request, redirect to v3 no matter
// what"; legacy:sync-lalaport-credit copies them in as pending). Approve credits the operator's wallet.
// GET /api/ops/w/{workspace}/top-up-requests, POST …/{id}/approve, POST …/{id}/reject (bus.top_up_requests.write).
// As in v2 (user, 8 Dec 2026): operators send them from the operator portal with the bank slip; the list shows the slip,
// who asked and who decided. Layout as v2's Top-up Requests page (user, 9 Dec 2026: "Same layout as v2. Reviewed by who
// with the time and reason for rejection"): pending first, company and status pickers, "N pending" badge, Reviewed
// cell (who, when, “reason”), and Approve / Reason + Reject buttons on pending rows.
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
const confirmRow = ref<Row | null>(null)
const note = ref('')
const canWrite = computed(() => can('bus.top_up_requests.write'))

const search = ref('')
const status = ref<string | undefined>(undefined)
const company = ref<string | undefined>(undefined)
const list = useApiList<Row>({ search, path: '/top-up-requests', workspaceScoped: true, query: () => ({ status: status.value, bus_company: company.value }) })
onMounted(() => list.load())
watch([status, company], () => list.load())

// Pending count for the header badge, as v2's "N pending".
const pendingCount = ref(0)
async function loadPending() {
    try {
        pendingCount.value = (await api.get<{ meta?: { total?: number } }>(path('/top-up-requests'), { status: 'pending', limit: 1 })).meta?.total ?? 0
    } catch {
        pendingCount.value = 0
    }
}
const reload = async () => { await Promise.all([list.load(list.pagination.value?.current_page ?? 1), loadPending()]) }
onMounted(loadPending)

// OpsModal emits confirm before it closes, so the row is taken first.
async function approve() {
    const row = confirmRow.value
    if (!row) return
    try {
        await api.post(path(`/top-up-requests/${row.id}/approve`), { note: note.value.trim() || null }, `topup-approve-${row.id}`)
        toast.add({ title: `RM${formatSen(row.amount_sen)} added to ${row.organisation_name ?? 'the operator'}'s credit`, color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to approve', color: 'error' })
    }
}
function askApprove(row: Row) {
    note.value = ''
    confirmRow.value = row
}
// v2: the reason is typed in the row, next to Reject, and is required.
const reasons = reactive<Record<number, string>>({})
const rejectRow = ref<Row | null>(null)
function askReject(row: Row) {
    if (!(reasons[row.id] ?? '').trim()) {
        toast.add({ title: 'Please give a reason for rejecting.', color: 'error' })
        return
    }
    rejectRow.value = row
}
async function reject() {
    const row = rejectRow.value
    if (!row) return
    try {
        await api.post(path(`/top-up-requests/${row.id}/reject`), { reason: (reasons[row.id] ?? '').trim() }, `topup-reject-${row.id}`)
        delete reasons[row.id]
        toast.add({ title: 'Request rejected.', color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to reject', color: 'error' })
    }
}

// ---------------------------------------------------------------- add, edit, delete
const options = useBusOptions()
onMounted(() => options.load('operators'))
const companyItems = computed(() => [{ label: 'All Companies', value: undefined }, ...options.operators.value.map((o) => ({ label: o.label, value: String(o.value) }))])
const upload = useUpload()
const editing = ref<Row | null>(null)
const slip = ref<File | null>(null)
const progress = ref<number | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({ bus_company: '', amount: '', bank_reference: '' }))
function openForm(row?: Row) {
    editing.value = row ?? null
    slip.value = null
    progress.value = null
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
        await reload()
    }
}
const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: 'Delete Top-up Request',
    message: `RM${formatSen(row.amount_sen)} for ${row.organisation_name ?? 'the operator'}${row.bank_reference ? ` (${row.bank_reference})` : ''}. Nothing was credited for it. This cannot be undone.`,
    done: 'Top-up request deleted',
    run: async () => { await api.del(path(`/top-up-requests/${row.id}`)); await reload() },
})

const STATUS_COLOR: Record<string, 'warning' | 'success' | 'error' | 'neutral'> = { pending: 'warning', approved: 'success', rejected: 'error' }
const STATUS_TEXT: Record<string, string> = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' }
const UButton = resolveComponent('UButton')
const UInput = resolveComponent('UInput')
const UBadge = resolveComponent('UBadge')
const NuxtLink = resolveComponent('NuxtLink')
const muted = (text = '—') => h('span', { class: 'text-gray-400' }, text)

// v2's columns: # · Submitted · Company · Requested By · Amount · Reference · Slip · Status · Reviewed (who, when,
// “reason”) · Action (Approve, or the reason and Reject, on pending rows). Edit and delete sit under them (v3 CRUD).
const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'id', header: '#', cell: ({ row }) => h('span', { class: 'text-gray-500' }, String(row.original.id)) },
    { accessorKey: 'created_at', header: 'Submitted', cell: ({ row }) => h('span', { class: 'whitespace-nowrap' }, formatDateTime(row.original.created_at)) },
    {
        accessorKey: 'organisation_name',
        header: 'Company',
        cell: ({ row }) => (row.original.bus_company
            ? h(NuxtLink, { to: `/operators/${row.original.bus_company}`, class: 'font-medium hover:underline' }, () => row.original.organisation_name ?? '—')
            : h('span', { class: 'font-medium' }, row.original.organisation_name ?? '—')),
    },
    { accessorKey: 'requested_by_name', header: 'Requested By', cell: ({ row }) => row.original.requested_by_name ?? '—' },
    {
        accessorKey: 'amount_sen',
        header: () => h('div', { class: 'text-right' }, 'Amount'),
        cell: ({ row }) => h('div', { class: 'text-right font-semibold whitespace-nowrap' }, `RM ${formatSen(row.original.amount_sen)}`),
    },
    { accessorKey: 'bank_reference', header: 'Reference', cell: ({ row }) => h('span', { class: 'max-w-56 break-words' }, row.original.bank_reference || '—') },
    {
        id: 'receipt',
        header: 'Slip',
        cell: ({ row }) => (row.original.receipt_url
            ? h('a', { href: row.original.receipt_url, target: '_blank', rel: 'noopener', class: 'inline-flex items-center gap-1 text-primary hover:underline', title: row.original.receipt_name ?? undefined }, [h('i', { class: 'i-bx-file' }), 'View'])
            : row.original.receipt_in_v2 ? h('span', { class: 'text-gray-500', title: 'The slip was sent on v2; open it there.' }, 'In v2') : muted()),
    },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(UBadge, { color: STATUS_COLOR[row.original.status] ?? 'neutral', variant: 'soft', class: 'rounded-full' }, () => STATUS_TEXT[row.original.status] ?? row.original.status),
    },
    {
        id: 'reviewed',
        header: 'Reviewed',
        cell: ({ row }) => {
            const r = row.original
            if (!r.reviewed_at) return muted()
            const why = r.reject_reason ?? r.review_note
            return h('div', { class: 'text-xs' }, [
                h('div', r.reviewed_by_name ?? '—'),
                h('div', { class: 'text-gray-500' }, formatDateTime(r.reviewed_at)),
                ...(why ? [h('div', { class: `mt-1 italic ${r.status === 'rejected' ? 'text-error' : 'text-gray-500'}` }, `“${why}”`)] : []),
            ])
        },
    },
    ...(canWrite.value ? [{
        id: 'action',
        header: () => h('div', { class: 'text-right' }, 'Action'),
        cell: ({ row }: { row: { original: Row } }) => {
            const r = row.original
            const crud = h('div', { class: 'flex justify-end gap-1' }, [
                ...(r.status === 'pending' ? [h(UButton, { icon: 'i-bx-edit', size: 'xs', color: 'neutral', variant: 'ghost', 'aria-label': 'Edit', title: 'Edit', onClick: () => openForm(r) })] : []),
                ...(r.status !== 'approved' ? [h(UButton, { icon: 'i-bx-trash', size: 'xs', color: 'error', variant: 'ghost', 'aria-label': 'Delete', title: 'Delete', onClick: () => askDelete(r) })] : []),
            ])
            if (r.status !== 'pending') return r.status === 'approved' ? h('div', { class: 'text-right' }, muted()) : crud
            return h('div', { class: 'flex flex-col items-end gap-2' }, [
                h(UButton, { icon: 'i-bx-check', label: 'Approve', size: 'xs', color: 'success', onClick: () => askApprove(r) }),
                h('div', { class: 'flex items-center gap-1' }, [
                    h(UInput, { modelValue: reasons[r.id] ?? '', 'onUpdate:modelValue': (v: string) => { reasons[r.id] = v }, placeholder: 'Reason', maxlength: 500, size: 'xs', class: 'w-32' }),
                    h(UButton, { icon: 'i-bx-x', label: 'Reject', size: 'xs', color: 'error', onClick: () => askReject(r) }),
                ]),
                crud,
            ])
        },
    } as TableColumn<Row>] : []),
])
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Top-up Requests"
        subject="top-up requests"
        note="Review operator top-up requests. Approving credits the company balance and writes a credit log."
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :can-export="false"
        :details="false"
        @page="list.load"
    >
        <template #actions>
            <UBadge v-if="pendingCount > 0" color="warning" variant="soft" class="rounded-full">{{ pendingCount }} pending</UBadge>
            <USelectMenu v-model="company" :items="companyItems" value-key="value" placeholder="All Companies" class="w-48" />
            <USelect
                v-model="status"
                :items="[{ label: 'All Statuses', value: undefined }, { label: 'Pending', value: 'pending' }, { label: 'Approved', value: 'approved' }, { label: 'Rejected', value: 'rejected' }]"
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
    <OpsModal :open="!!rejectRow" title="Reject Top-up Request" confirm-label="Reject" @update:open="(v: boolean) => { if (!v) rejectRow = null }" @confirm="reject">
        <p v-if="rejectRow">
            Reject <strong>RM{{ formatSen(rejectRow.amount_sen) }}</strong> for {{ rejectRow.organisation_name ?? 'the operator' }}?
        </p>
        <p v-if="rejectRow" class="mt-2 text-sm italic text-gray-500">“{{ (reasons[rejectRow.id] ?? '').trim() }}”</p>
    </OpsModal>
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
