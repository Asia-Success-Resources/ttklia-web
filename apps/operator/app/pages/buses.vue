<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Buses = Bus Registration for operators, as ttklia-v2's bus-requests page (user, 11 Dec 2026: "follow v2 bus-request.
// Same layout but use v3 coloring"): Register a Bus (plate, at one terminal), My Requests (Cancel on a pending one),
// then My Buses. The terminal approves the request (bus app, Bus Registration), which registers the bus.
// GET/POST /api/operator-portal/bus-registrations, POST …/{id}/cancel, GET …/buses; terminals from GET
// /api/operator-portal/bus-registrations/terminals. Permission: operator.buses.read / write (doc 27).
useHead({ title: 'Bus Registration' })

interface Company {
    bus_company: number
    name: string
    terminal: string | null
}
interface Req extends Record<string, unknown> {
    id: number
    plate_number: string
    organisation_name: string | null
    terminal: string | null
    status: string
    reject_reason: string | null
    review_note: string | null
    created_at: string
}
interface Bus extends Record<string, unknown> {
    id: number
    plate_no: string
    bus_service: string | null
    created_at: string
}

const api = useApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('operator.buses.write'))

// ---------------------------------------------------------------- register a bus
const companies = ref<Company[]>([])
const companyItems = computed(() => companies.value.map((c) => ({ label: `${c.name}${c.terminal ? ` · ${c.terminal}` : ''}`, value: c.bus_company })))
const form = reactive({ company: undefined as number | undefined, plate: '' })
const saving = ref(false)
const plateError = ref<string | null>(null)
// As v2: upper case and no spaces as it is typed.
const plateInput = (v: string) => { form.plate = v.toUpperCase().replace(/\s+/g, '') }
async function submit() {
    if (!form.company || !form.plate) return
    saving.value = true
    plateError.value = null
    try {
        await api.post('/operator-portal/bus-registrations', { bus_company: form.company, plate_number: form.plate })
        toast.add({ title: `Request for plate ${form.plate} submitted`, description: 'The bus is registered once the terminal approves it.', color: 'success' })
        form.plate = ''
        await requests.load()
    } catch (e) {
        const p = toProblem(e)
        const errors = (p as { errors?: Record<string, string[]> } | null)?.errors
        plateError.value = errors?.plate_number?.[0] ?? errors?.bus_company?.[0] ?? p?.detail ?? 'The request could not be sent.'
    } finally {
        saving.value = false
    }
}

// ---------------------------------------------------------------- my requests
const search = ref('')
const status = ref<string | undefined>(undefined)
const requests = useApiList<Req>({ search, path: '/operator-portal/bus-registrations', query: () => ({ status: status.value }) })
watch(status, () => requests.load())
const cancelling = ref<Req | null>(null)
async function cancel() {
    const row = cancelling.value
    if (!row) return
    try {
        await api.post(`/operator-portal/bus-registrations/${row.id}/cancel`)
        toast.add({ title: `Request for plate ${row.plate_number} cancelled`, color: 'success' })
        await requests.load(requests.pagination.value?.current_page ?? 1)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to cancel', color: 'error' })
    }
}

// ---------------------------------------------------------------- my buses
const busSearch = ref('')
const buses = useApiList<Bus>({ search: busSearch, path: '/operator-portal/bus-registrations/buses' })

// Remove a bus (user, 18 Dec 2026: "Allow bus operator to delete buses on their end"): the bus is retired, its history
// kept; the gate then treats the plate as not registered. DELETE /operator-portal/bus-registrations/buses/{id}.
const removing = ref<Bus | null>(null)
async function removeBus() {
    const row = removing.value
    if (!row) return
    try {
        await api.del(`/operator-portal/bus-registrations/buses/${row.id}`)
        toast.add({ title: `${row.plate_no} removed`, color: 'success' })
        removing.value = null
        await buses.load(buses.pagination.value?.current_page ?? 1)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to remove the bus.', color: 'error' })
    }
}

onMounted(async () => {
    requests.load()
    buses.load()
    try {
        companies.value = (await api.get<{ data: Company[] }>('/operator-portal/bus-registrations/terminals')).data
        if (companies.value.length === 1) form.company = companies.value[0]!.bus_company
    } catch {
        companies.value = []
    }
})

const STATUS_COLOR: Record<string, 'warning' | 'success' | 'error' | 'neutral'> = { pending: 'warning', approved: 'success', rejected: 'error', cancelled: 'neutral' }
const STATUS_TEXT: Record<string, string> = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' }
const UBadge = resolveComponent('UBadge')
const UButton = resolveComponent('UButton')

const requestColumns = computed<TableColumn<Req>[]>(() => [
    { accessorKey: 'id', header: '#', cell: ({ row }) => h('span', { class: 'text-muted' }, String(row.original.id)) },
    { accessorKey: 'created_at', header: 'Submitted', cell: ({ row }) => h('span', { class: 'whitespace-nowrap text-toned' }, formatDateTime(row.original.created_at)) },
    { accessorKey: 'terminal', header: 'Terminal', cell: ({ row }) => row.original.terminal ?? 'Any' },
    { accessorKey: 'plate_number', header: 'Plate', cell: ({ row }) => h('span', { class: 'font-semibold text-highlighted' }, row.original.plate_number) },
    {
        accessorKey: 'status',
        header: 'Status',
        // v2: operators have no Reviewed column, so the reason rides under the badge.
        cell: ({ row }) => {
            const r = row.original
            const why = r.reject_reason ?? (r.status === 'cancelled' ? null : r.review_note)
            return h('div', [
                h(UBadge, { color: STATUS_COLOR[r.status] ?? 'neutral', variant: 'soft', class: 'rounded-full' }, () => STATUS_TEXT[r.status] ?? r.status),
                ...(why ? [h('div', { class: `mt-1 text-xs italic ${r.status === 'rejected' ? 'text-error' : 'text-muted'}` }, `“${why}”`)] : []),
            ])
        },
    },
    ...(canWrite.value ? [{
        id: 'action',
        header: () => h('div', { class: 'text-right' }, 'Action'),
        cell: ({ row }: { row: { original: Req } }) => (row.original.status === 'pending'
            ? h('div', { class: 'flex justify-end' }, h(UButton, { icon: 'i-bx-x', label: 'Cancel', size: 'xs', color: 'neutral', variant: 'outline', onClick: () => { cancelling.value = row.original } }))
            : h('div', { class: 'text-right text-dimmed' }, '—')),
    } as TableColumn<Req>] : []),
])

const busColumns = computed<TableColumn<Bus>[]>(() => [
    { accessorKey: 'plate_no', header: 'Plate Number', cell: ({ row }) => h('span', { class: 'font-semibold text-highlighted' }, row.original.plate_no) },
    { accessorKey: 'bus_service', header: 'Express Type', cell: ({ row }) => (row.original.bus_service ? (row.original.bus_service === 'express' ? 'Express' : 'Non Express') : '—') },
    { accessorKey: 'created_at', header: 'Registered', cell: ({ row }) => h('span', { class: 'text-toned' }, formatDateTime(row.original.created_at)) },
    ...(canWrite.value ? [{
        id: 'action',
        header: () => h('div', { class: 'text-right' }, 'Action'),
        cell: ({ row }: { row: { original: Bus } }) => h('div', { class: 'flex justify-end' },
            h(UButton, { icon: 'i-bx-trash', label: 'Delete', size: 'xs', color: 'error', variant: 'outline', onClick: () => { removing.value = row.original } })),
    } as TableColumn<Bus>] : []),
])
</script>

<template>
    <div class="mb-4">
        <h2 class="text-xl font-semibold text-highlighted">Bus Registration</h2>
        <p class="mt-1 text-sm text-muted">Register a bus for your company. The bus is registered once the terminal approves the request.</p>
    </div>

    <div v-if="canWrite" class="mb-6 rounded-xl border border-default bg-default">
        <div class="border-b border-default px-5 py-4">
            <h3 class="font-medium text-highlighted">Register a Bus</h3>
        </div>
        <form class="p-5" @submit.prevent="submit">
            <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
                <UFormField label="Terminal" required class="sm:w-72">
                    <USelect v-model="form.company" :items="companyItems" placeholder="Choose" class="w-full" />
                </UFormField>
                <UFormField label="Plate Number" required class="flex-1" :error="plateError || undefined">
                    <UInput :model-value="form.plate" maxlength="32" placeholder="e.g. WXY1234" class="w-full" @update:model-value="plateInput" />
                </UFormField>
                <UButton type="submit" label="Submit Request" :loading="saving" :disabled="!form.company || !form.plate" class="shrink-0 sm:mt-6" />
            </div>
            <p class="mt-1.5 text-xs text-muted">Enter the plate exactly as shown. Spaces are removed.</p>
            <p v-if="!companies.length" class="mt-2 text-xs text-warning">No bus company is linked to your account.</p>
        </form>
    </div>

    <OpsListPage
        v-model:search="search"
        title="My Requests"
        subject="requests"
        :rows="requests.rows.value"
        :columns="requestColumns"
        :loading="requests.pending.value"
        :pagination="requests.pagination.value"
        :can-export="false"
        :details="false"
        note="Search by plate."
        @page="requests.load"
    >
        <template #actions>
            <USelect
                v-model="status"
                :items="[{ label: 'All Statuses', value: undefined }, { label: 'Pending', value: 'pending' }, { label: 'Approved', value: 'approved' }, { label: 'Rejected', value: 'rejected' }, { label: 'Cancelled', value: 'cancelled' }]"
                placeholder="All Statuses"
                class="w-36"
            />
        </template>
    </OpsListPage>

    <div class="mt-6">
        <OpsListPage
            v-model:search="busSearch"
            :title="`My Buses${buses.pagination.value ? ` (${buses.pagination.value.total})` : ''}`"
            subject="buses"
            :rows="buses.rows.value"
            :columns="busColumns"
            :loading="buses.pending.value"
            :pagination="buses.pagination.value"
            :can-export="false"
            :details="false"
            note="Search plate…"
            @page="buses.load"
        />
    </div>

    <OpsModal :open="!!removing" title="Delete Bus" confirm-label="Delete Bus" danger @update:open="(v: boolean) => { if (!v) removing = null }" @confirm="removeBus">
        <p v-if="removing">Delete <strong>{{ removing.plate_no }}</strong> from your buses? From then on the gate treats it as not registered: the driver pays at the terminal. You can register it again later.</p>
    </OpsModal>

    <OpsModal :open="!!cancelling" title="Cancel Request" confirm-label="Cancel Request" danger @update:open="(v: boolean) => { if (!v) cancelling = null }" @confirm="cancel">
        <p v-if="cancelling">Cancel the request for <strong>{{ cancelling.plate_number }}</strong>?</p>
    </OpsModal>
</template>
