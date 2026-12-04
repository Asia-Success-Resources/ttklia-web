<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Tours, as ttklia-v2's admin/bus/tours (Tour $indexFields / $createFields; user, 4 Dec 2026): Name, Total Available,
// Total Sold, Start / End Date, with Status filter (on sale today or not). Add / Edit / Delete; a tour's packages and
// departures are under Tour Packages and Tour Schedules. Fares in ringgit (ADR 0003).
// GET/POST/PATCH/DELETE /api/ops/w/{workspace}/tours (ttklia-api). Permission: bus.tours.read / write / delete.
useHead({ title: 'Tours' })

interface Row extends Record<string, unknown> {
    id: number
    name: string
    owner_name: string | null
    trip_type: string
    adult_price_rm: number | null
    child_price_rm: number | null
    senior_price_rm: number | null
    total_available: number | null
    total_sold: number
    start_date: string | null
    end_date: string | null
    is_active: boolean
    on_sale: boolean
    packages_count: number
    schedules_count: number
}
interface Details extends Row {
    description: string | null
    daily_limit: number | null
    min_days: number | null
    max_days: number | null
    commission_type: string
    commission_amount: string | null
    start_selling_date: string | null
}

const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const toast = useToast()
const { can } = useMe()
const { resolveTo } = useOpsShell()
const canWrite = computed(() => can('bus.tours.write'))
const canDelete = computed(() => can('bus.tours.delete'))

const search = ref('')
const filterValues = ref<Record<string, string | undefined>>({})
const list = useApiList<Row>({ search, path: '/tours', workspaceScoped: true, query: () => ({ active: filterValues.value.active }) })
onMounted(() => list.load())
const reload = () => list.load(list.pagination.value?.current_page ?? 1)

const options = ref<{ trip_types: { value: string; label: string }[]; commission_types: { value: string; label: string }[] }>({ trip_types: [], commission_types: [] })
onMounted(async () => {
    try { options.value = (await api.get<{ data: typeof options.value }>(path('/tours/options'))).data } catch { /* the form keeps empty lists */ }
})

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const blank = () => ({
    name: '', description: '', owner_name: '', trip_type: 'one_way_or_return', adult_price_rm: '', child_price_rm: '', senior_price_rm: '',
    total_available: '', daily_limit: '', min_days: '', max_days: '', commission_type: 'none', commission_amount: '',
    start_selling_date: '', start_date: '', end_date: '', is_active: true,
})
const editing = ref<Details | null>(null)
const { form, fieldError, show, submit } = useFormModal(blank)
async function open(row?: Row) {
    editing.value = null
    if (!row) return show({})
    try {
        const d = (await api.get<{ data: Details }>(path(`/tours/${row.id}`))).data
        editing.value = d
        show(Object.fromEntries(Object.keys(blank()).map((k) => [k, k === 'is_active' ? d.is_active : str(d[k])])) as ReturnType<typeof blank>)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to open this tour', color: 'error' })
    }
}
const orNull = (v: string) => (v === '' ? null : v)
async function save() {
    const d = form.data
    const body = {
        ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' && k !== 'name' ? orNull(v.trim()) : v])),
        trip_type: d.trip_type, commission_type: d.commission_type,
    }
    const ok = await submit(() => (editing.value ? api.patch(path(`/tours/${editing.value.id}`), body) : api.post(path('/tours'), body)))
    if (ok) {
        toast.add({ title: editing.value ? `${d.name} saved` : `${d.name} added`, color: 'success' })
        await reload()
    }
}

const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: `Delete ${row.name}`,
    message: `Its ${row.packages_count} package(s) and ${row.schedules_count} schedule(s) go too, and it stops selling. Past orders stay.`,
    done: `${row.name} deleted`,
    run: async () => { await api.del(path(`/tours/${row.id}`)); await reload() },
})

const yesNo = [{ label: 'Active', value: true }, { label: 'Inactive', value: false }]
const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'adult_price_rm', header: 'Adult', cell: ({ row }) => formatRm(row.original.adult_price_rm) },
    { accessorKey: 'child_price_rm', header: 'Child', cell: ({ row }) => formatRm(row.original.child_price_rm) },
    { accessorKey: 'total_available', header: 'Total Available', cell: ({ row }) => row.original.total_available ?? '—' },
    { accessorKey: 'total_sold', header: 'Total Sold' },
    { accessorKey: 'packages_count', header: 'Packages' },
    { accessorKey: 'start_date', header: 'Start Date', cell: ({ row }) => row.original.start_date ?? '—' },
    { accessorKey: 'end_date', header: 'End Date', cell: ({ row }) => row.original.end_date ?? '—' },
    {
        accessorKey: 'on_sale',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), row.original.on_sale
            ? { label: 'On sale', color: 'success', variant: 'soft' }
            : { label: row.original.is_active ? 'Out of dates' : 'Inactive', color: 'neutral', variant: 'soft' }),
    },
    actionsColumn<Row>((row) => [
        { label: 'Packages', icon: 'i-bx-package', onSelect: () => navigateTo({ path: resolveTo('/tour-packages'), query: { tour_id: row.id } }) },
        { label: 'Schedules', icon: 'i-bx-calendar', onSelect: () => navigateTo({ path: resolveTo('/tour-schedules'), query: { tour_id: row.id } }) },
        ...(canWrite.value ? [{ label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) }] : []),
        ...(canDelete.value ? [{ label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askDelete(row) }] : []),
    ]),
])
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Tours"
        subject="tours"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :can-export="false"
        :filters="[{ key: 'active', label: 'Status', items: [{ label: 'On sale today', value: 'active' }, { label: 'Not on sale', value: 'inactive' }] }]"
        @page="list.load"
        @filter="list.load()"
    >
        <template #actions>
            <UButton v-if="canWrite" label="Add Tour" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>

    <OpsFormModal v-model:open="form.open" :title="editing ? `Edit ${editing.name}` : 'Add Tour'" :saving="form.saving" :error="form.error" submit-label="Save" wide @submit="save">
        <OpsFormField label="Name" required full :error="fieldError('name')"><UInput v-model="form.data.name" maxlength="190" class="w-full" /></OpsFormField>
        <OpsFormField label="Description" full :error="fieldError('description')"><UTextarea v-model="form.data.description" :rows="4" class="w-full" /></OpsFormField>
        <OpsFormField label="Adult Price (RM)" :error="fieldError('adult_price_rm')"><UInput v-model="form.data.adult_price_rm" inputmode="decimal" placeholder="0.00" class="w-full" /></OpsFormField>
        <OpsFormField label="Child Price (RM)" :error="fieldError('child_price_rm')"><UInput v-model="form.data.child_price_rm" inputmode="decimal" placeholder="0.00" class="w-full" /></OpsFormField>
        <OpsFormField label="Senior Price (RM)" :error="fieldError('senior_price_rm')"><UInput v-model="form.data.senior_price_rm" inputmode="decimal" placeholder="0.00" class="w-full" /></OpsFormField>
        <OpsFormField label="Trip Type" :error="fieldError('trip_type')"><USelect v-model="form.data.trip_type" :items="options.trip_types" class="w-full" /></OpsFormField>
        <OpsFormField label="Total Available" :error="fieldError('total_available')"><UInput v-model="form.data.total_available" type="number" min="0" placeholder="No limit" class="w-full" /></OpsFormField>
        <OpsFormField label="Daily Limit (pax)" :error="fieldError('daily_limit')"><UInput v-model="form.data.daily_limit" type="number" min="0" placeholder="No cap" class="w-full" /></OpsFormField>
        <OpsFormField label="Min Days" :error="fieldError('min_days')"><UInput v-model="form.data.min_days" type="number" min="0" class="w-full" /></OpsFormField>
        <OpsFormField label="Max Days" :error="fieldError('max_days')"><UInput v-model="form.data.max_days" type="number" min="0" class="w-full" /></OpsFormField>
        <OpsFormField label="Start Selling Date" :error="fieldError('start_selling_date')"><UInput v-model="form.data.start_selling_date" type="date" class="w-full" /></OpsFormField>
        <OpsFormField label="Status" :error="fieldError('is_active')"><USelect v-model="form.data.is_active" :items="yesNo" class="w-full" /></OpsFormField>
        <OpsFormField label="Start Date" :error="fieldError('start_date')"><UInput v-model="form.data.start_date" type="date" class="w-full" /></OpsFormField>
        <OpsFormField label="End Date" :error="fieldError('end_date')"><UInput v-model="form.data.end_date" type="date" class="w-full" /></OpsFormField>
        <OpsFormField label="Owner Name" :error="fieldError('owner_name')"><UInput v-model="form.data.owner_name" maxlength="190" class="w-full" /></OpsFormField>
        <OpsFormField label="Commission Type" :error="fieldError('commission_type')"><USelect v-model="form.data.commission_type" :items="options.commission_types" class="w-full" /></OpsFormField>
        <OpsFormField label="Commission Amount" :error="fieldError('commission_amount')"><UInput v-model="form.data.commission_amount" inputmode="decimal" placeholder="Blank = no commission" class="w-full" /></OpsFormField>
    </OpsFormModal>
    <OpsDeleteModal :action="del" />
</template>
