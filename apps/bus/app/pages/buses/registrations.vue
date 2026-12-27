<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Bus Registration (table `vehicle_requests`), as ttklia-v2's bus-requests page (user, 11 Dec 2026: "follow v2
// bus-request. Same layout but use v3 coloring"): the charge modes note, the requests list pending first with company
// and status pickers, a Reviewed cell (who, when, “note”), plate clash warnings on pending rows, and Approve (express
// type + charging + optional reason) / Reject (reason required) in one modal. Colours are the v3 theme's (Nuxt UI
// colours and theme classes), not v2's Tailwind greys.
// Operators send the requests from the operator portal (Buses). Staff may also add, edit and delete them (v3 CRUD).
// GET/POST /api/ops/w/{workspace}/bus-registrations, PATCH/DELETE …/{id}, POST …/{id}/approve, POST …/{id}/reject.
// Permission: bus.buses_registrations.read / write (doc 27).
useHead({ title: 'Bus Registration' })

interface Clash {
    company: string
    same_company: boolean
    express_type: string | null
    mode: string
}
interface Row extends Record<string, unknown> {
    id: number
    plate_number: string
    organisation_name: string | null
    bus_company: number | null
    bus_service: string | null
    charge_mode: string | null
    status: string
    reject_reason: string | null
    review_note: string | null
    requested_by_name: string | null
    reviewed_by_name: string | null
    reviewed_at: string | null
    created_at: string
    clashes: Clash[]
}

const { can } = useMe()
const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const toast = useToast()
const canWrite = computed(() => can('bus.buses_registrations.write'))

const search = ref('')
const status = ref<string | undefined>(undefined)
const company = ref<string | undefined>(undefined)
const list = useApiList<Row>({ search, path: '/bus-registrations', workspaceScoped: true, query: () => ({ status: status.value, bus_company: company.value }) })
onMounted(() => list.load())
watch([status, company], () => list.load())

// Pending count beside "Bus Registration" in the sidebar, as v2's menu count.
const pendingCount = useRegistrationPendingCount()
const reload = async () => { await Promise.all([list.load(list.pagination.value?.current_page ?? 1), pendingCount.refresh()]) }

const options = useBusOptions()
onMounted(() => options.load('operators'))
const companyItems = computed(() => [{ label: 'All Companies', value: undefined }, ...options.operators.value.map((o) => ({ label: o.label, value: String(o.value) }))])

const EXPRESS_TYPES = [{ label: 'Express', value: 'express' }, { label: 'Non Express', value: 'other' }]
const MODES = [{ label: 'Normal charging', value: 'normal' }, { label: 'Season pass', value: 'season_pass' }, { label: 'Skip charge', value: 'skip_charge' }]
const MODE_TEXT: Record<string, string> = { normal: 'Normal charging', season_pass: 'Season pass', skip_charge: 'Skip charge' }
const SERVICE_TEXT: Record<string, string> = { express: 'Express', other: 'Non Express' }

// ---------------------------------------------------------------- approve / reject (v2: one modal for both)
const reviewing = ref<Row | null>(null)
const mode = ref<'approve' | 'reject'>('approve')
const review = useFormModal(() => ({ express_type: '', charge_mode: 'normal', reason: '' }))
function openReview(row: Row, action: 'approve' | 'reject') {
    reviewing.value = row
    mode.value = action
    review.show({ express_type: row.bus_service ?? '', charge_mode: 'normal', reason: '' })
}
const otherCompanies = computed(() => (reviewing.value?.clashes ?? []).filter((c) => !c.same_company))
async function submitReview() {
    const row = reviewing.value
    if (!row) return
    const d = review.form.data
    const approve = mode.value === 'approve'
    const ok = await review.submit(() => api.post(
        path(`/bus-registrations/${row.id}/${mode.value}`),
        approve ? { express_type: d.express_type || null, charge_mode: d.charge_mode, note: d.reason.trim() || null } : { reason: d.reason.trim() },
        `busreg-${mode.value}-${row.id}`,
    ))
    if (ok) {
        toast.add({ title: approve ? `Approved. Bus ${row.plate_number} registered.` : 'Request rejected.', color: 'success' })
        await reload()
    }
}

// ---------------------------------------------------------------- add, edit, delete (v3 CRUD)
const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({ bus_company: '', plate_number: '', bus_service: '' }))
function openForm(row?: Row) {
    editing.value = row ?? null
    show(row ? { bus_company: row.bus_company ? String(row.bus_company) : '', plate_number: row.plate_number, bus_service: row.bus_service ?? '' } : {})
}
// As v2's input: upper case, spaces dropped as it is typed (symbols are dropped by the API).
const plateInput = (v: string) => { form.data.plate_number = v.toUpperCase().replace(/\s+/g, '') }
async function save() {
    const d = form.data
    const body = { bus_company: d.bus_company ? Number(d.bus_company) : null, plate_number: d.plate_number, bus_service: d.bus_service || null }
    const row = editing.value
    const ok = await submit(() => (row ? api.patch(path(`/bus-registrations/${row.id}`), body) : api.post(path('/bus-registrations'), body)))
    if (ok) {
        toast.add({ title: row ? 'Request saved' : 'Request added', color: 'success' })
        await reload()
    }
}
const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: 'Delete Request',
    message: `The ${row.status} request for ${row.plate_number} (${row.organisation_name ?? 'the operator'}). No bus was registered from it. This cannot be undone.`,
    done: 'Request deleted',
    run: async () => { await api.del(path(`/bus-registrations/${row.id}`)); await reload() },
})

// ---------------------------------------------------------------- table
const STATUS_COLOR: Record<string, 'warning' | 'success' | 'error' | 'neutral'> = { pending: 'warning', approved: 'success', rejected: 'error', cancelled: 'neutral' }
const STATUS_TEXT: Record<string, string> = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' }
const UButton = resolveComponent('UButton')
const UBadge = resolveComponent('UBadge')
const NuxtLink = resolveComponent('NuxtLink')
const muted = (text = '—') => h('span', { class: 'text-dimmed' }, text)

// v2's columns: # · Submitted · Company · Plate (clash notes under it) · Status · Reviewed · Action.
const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'id', header: '#', cell: ({ row }) => h('span', { class: 'text-muted' }, String(row.original.id)) },
    { accessorKey: 'created_at', header: 'Submitted', cell: ({ row }) => h('span', { class: 'whitespace-nowrap text-toned' }, formatDateTime(row.original.created_at)) },
    {
        accessorKey: 'organisation_name',
        header: 'Company',
        cell: ({ row }) => (row.original.bus_company
            ? h(NuxtLink, { to: `/operators/${row.original.bus_company}`, class: 'font-medium text-highlighted hover:underline' }, () => row.original.organisation_name ?? '—')
            : h('span', { class: 'font-medium text-highlighted' }, row.original.organisation_name ?? '—')),
    },
    {
        accessorKey: 'plate_number',
        header: 'Plate',
        cell: ({ row }) => {
            const r = row.original
            return h('div', [
                h('div', { class: 'font-semibold text-highlighted' }, r.plate_number),
                ...(r.status === 'approved' && (r.bus_service || r.charge_mode)
                    ? [h('div', { class: 'text-xs text-muted' }, [r.bus_service ? SERVICE_TEXT[r.bus_service] ?? r.bus_service : null, r.charge_mode ? MODE_TEXT[r.charge_mode] : null].filter(Boolean).join(' · '))]
                    : []),
                ...r.clashes.map((c) => h('div', { class: `mt-1 max-w-xs text-xs ${c.same_company ? 'text-error' : 'text-warning'}` },
                    `${c.same_company ? 'Already registered to this company' : `Already active under ${c.company}`} — ${[c.express_type, c.mode].filter(Boolean).join(', ')}.${c.same_company ? '' : ' Approving moves this bus to the requesting company.'}`)),
            ])
        },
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
    <p class="mb-4 text-sm text-muted">Review operator bus registration requests. Approving registers the bus and sets how it is charged at the gate.</p>

    <!-- v2's "How the charge modes work at the gate" box, as BusEntry decides today. -->
    <div class="mb-6 rounded-xl border border-default bg-elevated/50 p-5 text-sm">
        <h3 class="mb-2 font-medium text-highlighted">How the charge modes work at the gate</h3>
        <ul class="space-y-2 text-toned">
            <li>
                <span class="font-semibold text-highlighted">Skip charge</span> —
                always enters free, with or without a matching trip, and the company's credit balance is never checked.
                It is checked before season pass, so a bus with both behaves as skip charge.
            </li>
            <li>
                <span class="font-semibold text-highlighted">Season pass</span> —
                enters free only while the company's credit balance is at least RM100. The company is the matched trip's
                company when there is a trip, otherwise the bus's own company. Below RM100 the bus is charged normally.
            </li>
            <li>
                <span class="font-semibold text-highlighted">Normal charging</span> —
                the usual flow: the platform charge comes from the company's credit. When the credit does not cover it, the
                driver pays at the terminal (RM10 express or RM15 other, plus RM1 terminal fee).
            </li>
        </ul>
        <p class="mt-3 text-xs text-muted">
            The gate looks a bus up by plate alone, ignoring spaces and symbols, not by company. A plate is one bus in v3:
            approving a plate another company holds moves that bus to the requesting company.
        </p>
    </div>

    <OpsListPage
        v-model:search="search"
        title="Bus Registration"
        subject="requests"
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
                :items="[{ label: 'All Statuses', value: undefined }, { label: 'Pending', value: 'pending' }, { label: 'Approved', value: 'approved' }, { label: 'Rejected', value: 'rejected' }, { label: 'Cancelled', value: 'cancelled' }]"
                placeholder="All Statuses"
                class="w-36"
            />
            <UButton v-if="canWrite" label="Add Request" icon="i-bx-plus" @click="openForm()" />
        </template>
    </OpsListPage>

    <OpsFormModal
        v-model:open="review.form.open"
        :title="mode === 'approve' ? 'Approve request' : 'Reject request'"
        :saving="review.form.saving"
        :error="review.form.error"
        :submit-label="mode === 'approve' ? 'Approve' : 'Reject'"
        @submit="submitReview"
    >
        <p v-if="reviewing" class="col-span-full text-sm text-muted">
            <span class="font-semibold text-highlighted">{{ reviewing.plate_number }}</span> · {{ reviewing.organisation_name ?? '—' }}
        </p>
        <UAlert
            v-if="mode === 'approve' && otherCompanies.length"
            class="col-span-full"
            color="warning"
            variant="soft"
            icon="i-bx-alert-triangle"
            :description="`Already active under ${otherCompanies.map((c) => c.company).join(', ')}. Approving moves this bus to ${reviewing?.organisation_name ?? 'the requesting company'}, so the gate charges it to them from now on.`"
        />
        <template v-if="mode === 'approve'">
            <OpsFormField label="Express Type" required :error="review.fieldError('express_type')">
                <USelect v-model="review.form.data.express_type" :items="EXPRESS_TYPES" placeholder="Select…" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Charging" required :error="review.fieldError('charge_mode')">
                <USelect v-model="review.form.data.charge_mode" :items="MODES" class="w-full" />
            </OpsFormField>
        </template>
        <OpsFormField label="Reason" :required="mode === 'reject'" full :error="review.fieldError('reason') ?? review.fieldError('note')">
            <UInput v-model="review.form.data.reason" maxlength="500" :placeholder="mode === 'approve' ? 'Optional' : ''" class="w-full" />
        </OpsFormField>
    </OpsFormModal>

    <OpsFormModal v-model:open="form.open" :title="editing ? 'Edit Request' : 'Add Request'" :saving="form.saving" :error="form.error" submit-label="Save" @submit="save">
        <OpsFormField label="Bus company" required full :error="fieldError('bus_company')">
            <USelectMenu v-model="form.data.bus_company" :items="options.operators.value.map((o) => ({ label: o.label, value: String(o.value) }))" value-key="value" placeholder="Choose the bus company" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Plate Number" required :error="fieldError('plate_number')">
            <UInput :model-value="form.data.plate_number" maxlength="32" placeholder="e.g. WXY1234" class="w-full" @update:model-value="plateInput" />
            <p class="mt-1 text-xs text-muted">Spaces and symbols are removed.</p>
        </OpsFormField>
        <OpsFormField label="Express Type" :error="fieldError('bus_service')">
            <USelect v-model="form.data.bus_service" :items="EXPRESS_TYPES" placeholder="Set on approval" class="w-full" />
        </OpsFormField>
    </OpsFormModal>
    <OpsDeleteModal :action="del" />
</template>
