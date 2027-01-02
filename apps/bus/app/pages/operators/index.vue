<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Operators, as ttklia-v2's admin/bus/companies index (Company $indexFields): ID, Name, Code, Credit Balance
// (only with bus.operator_credit.approve, v2 bus:update-company-credit), System Provider, Actions. Search: name, code.
// GET /api/ops/w/{workspace}/bus/companies (ttklia-api). Permission: bus.operators.read (doc 27).
// Delete cleans up a company that never carried a passenger here (with its trips, routes and fare rules); the API
// refuses one with sales, gate, APAD or credit history. GET …/{id}/delete, DELETE …/{id}. Permission: bus.operators.write.
// Add Company (CompanyFormModal, POST …/bus/companies) opens the new company's page; Edit is on that page.
// Show on PIDS (user, 1 Jan 2027): off = the company's buses are not on the display screens. PATCH …/{id} {show_on_pids}.
// APAD Only (user, 2 Jan 2027): on = only the company's routes marked APAD verified (Routes page) are sold and shown on PIDS;
// its other trips are for ticket collection only, listed in the APAD Report. PATCH …/{id} {apad_approved_only}.
// Trip Link (user, 1 Jan 2027; Lalaport, temporary: remove once every company is on the new link): old = the company sends
// its trips to v2 and v3 copies them, new = it sends them to v3. PATCH …/{id} {trip_link}.
useHead({ title: 'Operators' })

interface Row extends Record<string, unknown> {
    id: number
    name: string | null
    operator_code: string
    credit_balance_sen: number | null
    system_provider: string | null
    sales_open: boolean
    show_on_pids: boolean
    apad_approved_only: boolean
    trip_link: 'old' | 'new' | null
}

const { resolveTo } = useOpsShell()
const { can } = useMe()
const showCredit = computed(() => can('bus.operator_credit.approve'))
const canDelete = computed(() => can('bus.operators.write'))
const api = useApi()
const { slug } = useWorkspace()
const toast = useToast()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

// Delete: first ask the API what would go (or why it can't), then confirm.
interface DeletePlan { can_delete: boolean; reason: string | null; trips: number; routes: number; fare_rules: number }
const deleting = reactive({ open: false, row: null as Row | null, plan: null as DeletePlan | null })
async function askDelete(row: Row) {
    try {
        const plan = (await api.get<{ data: DeletePlan }>(path(`/bus/companies/${row.id}/delete`))).data
        Object.assign(deleting, { open: true, row, plan })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to check this company', color: 'error' })
    }
}
async function confirmDelete() {
    const { row, plan } = deleting
    if (!row || !plan?.can_delete) return
    try {
        await api.del(path(`/bus/companies/${row.id}`))
        toast.add({ title: `${row.name ?? row.operator_code} deleted`, color: 'success' })
        await list.load(list.pagination.value?.current_page ?? 1)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to delete', color: 'error' })
    }
}
const savingPids = ref(0)
async function setPids(row: Row, on: boolean) {
    const name = row.name ?? row.operator_code
    savingPids.value = row.id
    try {
        await api.patch(path(`/bus/companies/${row.id}`), { show_on_pids: on })
        const shown = list.rows.value.find((r) => r.id === row.id)
        if (shown) shown.show_on_pids = on
        toast.add({ title: on ? `${name} shows on PIDS` : `${name} is off PIDS`, description: on ? undefined : 'Its buses leave the display screens and are not called out there. Ticket sales are not affected.', color: 'success' })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to change it', color: 'error' })
    } finally {
        savingPids.value = 0
    }
}
const savingApad = ref(0)
async function setApad(row: Row, on: boolean) {
    const name = row.name ?? row.operator_code
    savingApad.value = row.id
    try {
        await api.patch(path(`/bus/companies/${row.id}`), { apad_approved_only: on })
        const shown = list.rows.value.find((r) => r.id === row.id)
        if (shown) shown.apad_approved_only = on
        toast.add({
            title: on ? `${name}: APAD approved routes only` : `${name}: all routes`,
            description: on ? 'Routes not marked APAD verified are not sold or shown on PIDS. Their tickets can still be collected.' : 'All its routes can be sold and shown on PIDS.',
            color: 'success',
        })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to change it', color: 'error' })
    } finally {
        savingApad.value = 0
    }
}
// Trip Link: asked first, as the company's trips stop coming from the other link at once.
const linking = reactive({ open: false, row: null as Row | null, to: 'new' as 'old' | 'new', saving: false })
const askLink = (row: Row, on: boolean) => Object.assign(linking, { open: true, row, to: on ? 'new' : 'old' })
async function confirmLink() {
    const { row, to } = linking
    if (!row) return
    const name = row.name ?? row.operator_code
    linking.saving = true
    try {
        await api.patch(path(`/bus/companies/${row.id}`), { trip_link: to })
        const shown = list.rows.value.find((r) => r.id === row.id)
        if (shown) shown.trip_link = to
        toast.add({ title: `${name} is on the ${to} link`, color: 'success' })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to change it', color: 'error' })
    } finally {
        linking.saving = false
    }
}
const adding = ref(false)
const added = (newId: number) => navigateTo(resolveTo(`/operators/${newId}`))
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'name', header: 'Name', cell: ({ row }) => row.original.name ?? '-' },
    { accessorKey: 'operator_code', header: 'Code' },
    ...(showCredit.value
        ? [{
            accessorKey: 'credit_balance_sen',
            header: 'Credit Balance',
            cell: ({ row }) => (row.original.credit_balance_sen === null ? '-' : formatSen(row.original.credit_balance_sen)),
        } as TableColumn<Row>]
        : []),
    { accessorKey: 'system_provider', header: 'System Provider', cell: ({ row }) => row.original.system_provider ?? '-' },
    // The switch on the company page (bus.operators.write).
    {
        accessorKey: 'sales_open',
        header: 'Ticket Sales',
        cell: ({ row }) => h(resolveComponent('UBadge'), row.original.sales_open
            ? { label: 'On sale', color: 'success', variant: 'soft' }
            : { label: 'Paused', color: 'warning', variant: 'soft' }),
    },
    {
        accessorKey: 'show_on_pids',
        header: 'Show on PIDS',
        cell: ({ row }) => h(resolveComponent('USwitch'), {
            modelValue: row.original.show_on_pids,
            disabled: !canDelete.value || savingPids.value === row.original.id,
            'aria-label': `Show ${row.original.name ?? row.original.operator_code} on PIDS`,
            'onUpdate:modelValue': (on: boolean) => setPids(row.original, on),
            onClick: (e: Event) => e.stopPropagation(),
        }),
    },
    {
        accessorKey: 'apad_approved_only',
        header: 'APAD Only',
        cell: ({ row }) => h(resolveComponent('USwitch'), {
            modelValue: row.original.apad_approved_only,
            disabled: !canDelete.value || savingApad.value === row.original.id,
            'aria-label': `Sell and show only the APAD approved routes of ${row.original.name ?? row.original.operator_code}`,
            'onUpdate:modelValue': (on: boolean) => setApad(row.original, on),
            onClick: (e: Event) => e.stopPropagation(),
        }),
    },
    ...(list.rows.value.some((r) => r.trip_link)
        ? [{
            accessorKey: 'trip_link',
            header: 'Trip Link',
            cell: ({ row }) => h(resolveComponent('USwitch'), {
                modelValue: row.original.trip_link === 'new',
                label: row.original.trip_link === 'new' ? 'New' : 'Old',
                disabled: !canDelete.value || linking.saving,
                'aria-label': `${row.original.name ?? row.original.operator_code} sends its trips to the new link`,
                'onUpdate:modelValue': (on: boolean) => askLink(row.original, on),
                onClick: (e: Event) => e.stopPropagation(),
            }),
        } as TableColumn<Row>]
        : []),
])

const search = ref('')
const list = useApiList<Row>({ search, path: '/bus/companies', workspaceScoped: true })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Companies"
        subject="company"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :export-all="list.loadAll"
        :show-to="(row) => resolveTo(`/operators/${row.id}`)"
        :deletable="canDelete ? () => true : undefined"
        @page="list.load"
        @delete="askDelete"
    >
        <template v-if="canDelete" #actions>
            <UButton label="Add Company" icon="i-bx-plus" @click="adding = true" />
        </template>
    </OpsListPage>
    <CompanyFormModal v-model:open="adding" @saved="added" />
    <OpsModal
        v-model:open="linking.open"
        :title="`Move ${linking.row?.name ?? linking.row?.operator_code ?? 'company'} to the ${linking.to} link?`"
        :confirm-label="`Move to ${linking.to} link`"
        @confirm="confirmLink"
    >
        <template v-if="linking.to === 'new'">
            <p class="text-sm">From now on its trips come only from the new link. Anything it still sends to the old system is ignored here.</p>
            <p class="mt-2 text-sm text-gray-500">Switch it when the company is ready to send to the new link. Trips already here stay.</p>
        </template>
        <p v-else class="text-sm">Its trips are copied from the old system again, and trip changes it sends to the new link are refused.</p>
    </OpsModal>
    <OpsModal
        v-model:open="deleting.open"
        :title="`Delete ${deleting.row?.name ?? deleting.row?.operator_code ?? 'company'}`"
        :confirm-label="deleting.plan?.can_delete ? 'Delete' : 'OK'"
        :danger="!!deleting.plan?.can_delete"
        @confirm="confirmDelete"
    >
        <template v-if="deleting.plan?.can_delete">
            <p class="text-sm">This removes the company from this terminal, with {{ plural(deleting.plan.trips, 'trip') }}, {{ plural(deleting.plan.routes, 'route') }} and {{ plural(deleting.plan.fare_rules, 'fare rule') }}. It cannot be undone.</p>
            <p class="mt-2 text-sm text-gray-500">Its organisation, operator users and buses stay.</p>
        </template>
        <p v-else class="text-sm">This company can't be deleted: {{ deleting.plan?.reason }}</p>
    </OpsModal>
</template>
