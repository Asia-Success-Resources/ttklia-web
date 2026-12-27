<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Top up requests: operator credit top-ups by bank transfer (table `wallet_topup_requests`). Permission: bus.top_up_requests.read (doc 27).
// Every request is decided here, v2 Lalaport's too (user, 7 Dec 2026: "any topup request, redirect to v3 no matter
// what"; legacy:sync-lalaport-credit copies them in as pending). Approve credits the operator's wallet.
// GET /api/ops/w/{workspace}/top-up-requests, POST …/{id}/approve, POST …/{id}/reject (bus.top_up_requests.write).
// As in v2 (user, 8 Dec 2026): operators send them from the operator portal with the bank slip; the list shows the slip,
// who asked and who decided. Layout as v2's Top-up Requests page (user, 9 Dec 2026: "Same layout as v2. Reviewed by who
// with the time and reason for rejection"): pending first, company and status pickers, "N pending" count (now in the sidebar), Reviewed
// cell (who, when, “reason”), and Approve / Reject buttons on pending rows.
// Same style as Bus Registration (user, 12 Dec 2026: "same style as bus registration. Popup when click rejection"):
// v3 theme colours, Approve / Reject / edit / delete in one row, and one review modal for both: Approve with the slip
// and an optional note, Reject with the reason required (no longer typed in the row).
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
const canWrite = computed(() => can('bus.top_up_requests.write'))

const search = ref('')
const status = ref<string | undefined>(undefined)
const company = ref<string | undefined>(undefined)
const list = useApiList<Row>({ search, path: '/top-up-requests', workspaceScoped: true, query: () => ({ status: status.value, bus_company: company.value }) })
onMounted(() => list.load())
watch([status, company], () => list.load())

// Pending count: shown beside "Top-up Requests" in the sidebar (user, 9 Dec 2026), refreshed after each change.
const pendingCount = useTopUpPendingCount()
const reload = async () => { await Promise.all([list.load(list.pagination.value?.current_page ?? 1), pendingCount.refresh()]) }

// ---------------------------------------------------------------- approve / reject (one modal, as Bus Registration)
const reviewing = ref<Row | null>(null)
const mode = ref<'approve' | 'reject'>('approve')
const review = useFormModal(() => ({ reason: '' }))
function openReview(row: Row, action: 'approve' | 'reject') {
    reviewing.value = row
    mode.value = action
    review.show({ reason: '' })
}
async function submitReview() {
    const row = reviewing.value
    if (!row) return
    const approve = mode.value === 'approve'
    const reason = review.form.data.reason.trim()
    if (!approve && !reason) {
        review.form.errors = { reason: ['Please give a reason for rejecting.'] }
        return
    }
    const ok = await review.submit(() => api.post(
        path(`/top-up-requests/${row.id}/${mode.value}`),
        approve ? { note: reason || null } : { reason },
        `topup-${mode.value}-${row.id}`,
    ))
    if (ok) {
        toast.add({ title: approve ? `${formatSen(row.amount_sen)} added to ${row.organisation_name ?? 'the operator'}'s credit` : 'Request rejected.', color: 'success' })
        await reload()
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
    message: `${formatSen(row.amount_sen)} for ${row.organisation_name ?? 'the operator'}${row.bank_reference ? ` (${row.bank_reference})` : ''}. Nothing was credited for it. This cannot be undone.`,
    done: 'Top-up request deleted',
    run: async () => { await api.del(path(`/top-up-requests/${row.id}`)); await reload() },
})

const STATUS_COLOR: Record<string, 'warning' | 'success' | 'error' | 'neutral'> = { pending: 'warning', approved: 'success', rejected: 'error' }
const STATUS_TEXT: Record<string, string> = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' }
const UButton = resolveComponent('UButton')
const UBadge = resolveComponent('UBadge')
const NuxtLink = resolveComponent('NuxtLink')
const muted = (text = '—') => h('span', { class: 'text-dimmed' }, text)

// v2's columns: # · Submitted · Company · Requested By · Amount · Reference · Slip · Status · Reviewed (who, when,
// “reason”) · Action (Approve and Reject on pending rows, then edit and delete: v3 CRUD).
const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'created_at', header: 'Submitted', cell: ({ row }) => h('span', { class: 'whitespace-nowrap text-toned' }, formatDateTime(row.original.created_at)) },
    {
        accessorKey: 'organisation_name',
        header: 'Company',
        cell: ({ row }) => (row.original.bus_company
            ? h(NuxtLink, { to: `/operators/${row.original.bus_company}`, class: 'font-medium text-highlighted hover:underline' }, () => row.original.organisation_name ?? '—')
            : h('span', { class: 'font-medium text-highlighted' }, row.original.organisation_name ?? '—')),
    },
    { accessorKey: 'requested_by_name', header: 'Requested By', cell: ({ row }) => h('span', { class: 'text-toned' }, row.original.requested_by_name ?? '—') },
    {
        accessorKey: 'amount_sen',
        header: () => h('div', { class: 'text-right' }, 'Amount'),
        cell: ({ row }) => h('div', { class: 'text-right font-semibold whitespace-nowrap text-highlighted' }, `${formatSen(row.original.amount_sen)}`),
    },
    { accessorKey: 'bank_reference', header: 'Reference', cell: ({ row }) => h('span', { class: 'max-w-56 break-words text-toned' }, row.original.bank_reference || '—') },
    {
        id: 'receipt',
        header: 'Slip',
        cell: ({ row }) => (row.original.receipt_url
            ? h('a', { href: row.original.receipt_url, target: '_blank', rel: 'noopener', class: 'inline-flex items-center gap-1 text-primary hover:underline', title: row.original.receipt_name ?? undefined }, [h('i', { class: 'i-bx-file' }), 'View'])
            : row.original.receipt_in_v2 ? h('span', { class: 'text-muted', title: 'The slip was sent on v2; open it there.' }, 'In v2') : muted()),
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
                h('div', { class: 'text-toned' }, r.reviewed_by_name ?? '—'),
                h('div', { class: 'text-muted' }, formatDateTime(r.reviewed_at)),
                ...(why ? [h('div', { class: `mt-1 italic ${r.status === 'rejected' ? 'text-error' : 'text-muted'}` }, `“${why}”`)] : []),
            ])
        },
    },
    ...(canWrite.value ? [{
        id: 'action',
        header: () => h('div', { class: 'text-right' }, 'Action'),
        cell: ({ row }: { row: { original: Row } }) => {
            const r = row.original
            const crud = [
                ...(r.status === 'pending' ? [h(UButton, { icon: 'i-bx-edit', size: 'xs', color: 'neutral', variant: 'ghost', 'aria-label': 'Edit', title: 'Edit', onClick: () => openForm(r) })] : []),
                ...(r.status !== 'approved' ? [h(UButton, { icon: 'i-bx-trash', size: 'xs', color: 'error', variant: 'ghost', 'aria-label': 'Delete', title: 'Delete', onClick: () => askDelete(r) })] : []),
            ]
            if (r.status !== 'pending') return crud.length ? h('div', { class: 'flex justify-end gap-1' }, crud) : h('div', { class: 'text-right' }, muted())
            return h('div', { class: 'flex items-center justify-end gap-2' }, [
                h(UButton, { icon: 'i-bx-check', label: 'Approve', size: 'xs', color: 'success', onClick: () => openReview(r, 'approve') }),
                h(UButton, { icon: 'i-bx-x', label: 'Reject', size: 'xs', color: 'error', onClick: () => openReview(r, 'reject') }),
                ...crud,
            ])
        },
    } as TableColumn<Row>] : []),
])
</script>

<template>
    <!-- v2: a plain line under the title, not a coloured box -->
    <p class="mb-4 text-sm text-muted">Review operator top-up requests. Approving credits the company balance and writes a credit log.</p>
    <OpsListPage
        v-model:search="search"
        title="Top-up Requests"
        subject="top-up requests"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :can-export="false"
        :details="false"
        @page="list.load"
    >
        <template #actions>
            <USelectMenu v-model="company" :items="companyItems" value-key="value" placeholder="All Companies" class="w-48" />
            <USelect
                v-model="status"
                :items="[{ label: 'All Statuses', value: undefined }, { label: 'Pending', value: 'pending' }, { label: 'Approved', value: 'approved' }, { label: 'Rejected', value: 'rejected' }]"
                placeholder="All Statuses"
                class="w-36"
            />
            <UButton v-if="canWrite" label="Add Request" icon="i-bx-plus" @click="openForm()" />
        </template>
    </OpsListPage>
    <OpsFormModal
        v-model:open="review.form.open"
        :title="mode === 'approve' ? 'Approve Top-up Request' : 'Reject Top-up Request'"
        :saving="review.form.saving"
        :error="review.form.error"
        :submit-label="mode === 'approve' ? 'Approve' : 'Reject'"
        @submit="submitReview"
    >
        <p v-if="reviewing" class="col-span-full text-sm text-muted">
            <span class="font-semibold text-highlighted">{{ formatSen(reviewing.amount_sen) }}</span> · {{ reviewing.organisation_name ?? '—' }}
            <span v-if="reviewing.bank_reference"> · {{ reviewing.bank_reference }}</span>
        </p>
        <template v-if="reviewing && mode === 'approve'">
            <a v-if="reviewing.receipt_url" :href="reviewing.receipt_url" target="_blank" rel="noopener" class="col-span-full inline-flex items-center gap-1 text-sm text-primary hover:underline">
                <i class="i-bx-file" /> View the bank slip
            </a>
            <UAlert
                v-else
                class="col-span-full"
                color="warning"
                variant="soft"
                icon="i-bx-alert-triangle"
                :description="reviewing.receipt_in_v2 ? 'The bank slip was sent on v2: check it there first.' : 'No bank slip attached.'"
            />
            <p class="col-span-full text-sm text-toned">Approving adds this amount to the company's credit.</p>
        </template>
        <OpsFormField :label="mode === 'approve' ? 'Note' : 'Reason'" :required="mode === 'reject'" full :error="review.fieldError('reason') ?? review.fieldError('note')">
            <UInput v-model="review.form.data.reason" maxlength="500" :placeholder="mode === 'approve' ? 'Optional' : 'Why is it rejected?'" class="w-full" autofocus />
        </OpsFormField>
    </OpsFormModal>
    <OpsFormModal v-model:open="form.open" :title="editing ? 'Edit Top-up Request' : 'Add Top-up Request'" :saving="form.saving" :error="form.error" submit-label="Save" @submit="save">
        <OpsFormField label="Bus company" required full :error="fieldError('bus_company')">
            <USelectMenu v-model="form.data.bus_company" :items="options.operators.value" value-key="value" placeholder="Choose the bus company" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Amount (RM)" required :error="fieldError('amount')"><UInput v-model="form.data.amount" type="number" min="1" step="0.01" class="w-full" /></OpsFormField>
        <OpsFormField label="Bank reference" :error="fieldError('bank_reference')"><UInput v-model="form.data.bank_reference" maxlength="80" class="w-full" /></OpsFormField>
        <OpsFormField :label="editing?.receipt_url ? 'Bank slip (choose a file to replace it)' : 'Bank slip'" full :error="fieldError('receipt')">
            <label class="flex cursor-pointer items-center gap-3 rounded-md border border-default bg-default px-3 py-2 hover:bg-elevated/50">
                <input type="file" accept=".jpg,.jpeg,.png,.webp,.heic,.pdf" class="hidden" @change="pickSlip">
                <span class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-inverted"><UIcon name="i-bx-file" class="size-4" />{{ slip ? 'Change file' : 'Choose file' }}</span>
                <span class="truncate text-sm" :class="slip ? 'text-highlighted' : 'text-muted'">{{ slip?.name ?? 'No file chosen (JPG, PNG, WEBP, HEIC or PDF)' }}</span>
            </label>
            <a v-if="editing?.receipt_url" :href="editing.receipt_url" target="_blank" rel="noopener" class="mt-1 inline-block text-sm text-primary hover:underline">View the current slip</a>
            <p v-if="progress !== null" class="mt-1 text-xs text-muted">Uploading {{ progress }}%</p>
        </OpsFormField>
    </OpsFormModal>
    <OpsDeleteModal :action="del" />
</template>
