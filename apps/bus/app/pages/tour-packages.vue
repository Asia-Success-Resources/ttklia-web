<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Tour packages, as ttklia-v2's admin/bus/tour-packages (TourPackage $indexFields / $createFields; user, 4 Dec 2026):
// Tour, Code, Name, Adult Price, Available, Total Sold, Order, Status; filters Tour and Status. A blank fare uses the
// tour's and a blank stock shares the tour's. Add / Edit / Delete. `?tour_id=` opens filtered on one tour.
// GET/POST/PATCH/DELETE /api/ops/w/{workspace}/tour-packages (ttklia-api). Permission: bus.tour_packages.read / write / delete.
useHead({ title: 'Tour Packages' })

interface Row extends Record<string, unknown> {
    id: number
    tour_id: number
    tour_name: string
    code: string | null
    name: string
    description: string | null
    badge: string | null
    adult_price_rm: number | null
    child_price_rm: number | null
    senior_price_rm: number | null
    original_adult_price_rm: number | null
    original_child_price_rm: number | null
    original_senior_price_rm: number | null
    effective_adult_price_rm: number | null
    total_available: number | null
    daily_limit: number | null
    sort_order: number
    total_sold: number
    is_active: boolean
}

const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const toast = useToast()
const { can } = useMe()
const route = useRoute()
const canWrite = computed(() => can('bus.tour_packages.write'))
const canDelete = computed(() => can('bus.tour_packages.delete'))

const tours = useApiAll<{ id: number; name: string }>({ path: '/tours', workspaceScoped: true })
const tourItems = computed(() => tours.rows.value.map((t) => ({ label: t.name, value: String(t.id) })))
const filters = computed<OpsListFilter[]>(() => [
    { key: 'tour_id', label: 'Tour', items: tourItems.value },
    { key: 'is_active', label: 'Status', items: [{ label: 'Active', value: '1' }, { label: 'Inactive', value: '0' }] },
])
const filterValues = ref<Record<string, string | undefined>>({ tour_id: route.query.tour_id ? String(route.query.tour_id) : undefined })
const search = ref('')
const list = useApiList<Row>({ search, path: '/tour-packages', workspaceScoped: true, query: () => chosen(filterValues.value) })
onMounted(() => { list.load(); tours.load() })
const reload = () => list.load(list.pagination.value?.current_page ?? 1)

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const PRICES = ['adult_price_rm', 'child_price_rm', 'senior_price_rm', 'original_adult_price_rm', 'original_child_price_rm', 'original_senior_price_rm'] as const
const blank = () => ({
    tour_id: '', code: '', name: '', description: '', badge: '', adult_price_rm: '', child_price_rm: '', senior_price_rm: '',
    original_adult_price_rm: '', original_child_price_rm: '', original_senior_price_rm: '', total_available: '', daily_limit: '',
    sort_order: '', is_active: true,
})
const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(blank)
function open(row?: Row) {
    editing.value = row ?? null
    if (!tours.rows.value.length) tours.load()
    show(row
        ? Object.fromEntries(Object.keys(blank()).map((k) => [k, k === 'is_active' ? row.is_active : str(row[k])])) as ReturnType<typeof blank>
        : { tour_id: filterValues.value.tour_id ?? '' })
}
async function save() {
    const d = form.data
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v]))
    body.tour_id = d.tour_id ? Number(d.tour_id) : null
    const ok = await submit(() => (editing.value ? api.patch(path(`/tour-packages/${editing.value.id}`), body) : api.post(path('/tour-packages'), body)))
    if (ok) {
        toast.add({ title: editing.value ? `${d.name} saved` : `${d.name} added`, color: 'success' })
        await reload()
    }
}

const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: `Delete ${row.name}`,
    message: 'Its own schedules go too, and it stops selling. Past orders stay.',
    done: `${row.name} deleted`,
    run: async () => { await api.del(path(`/tour-packages/${row.id}`)); await reload() },
})

// v2 price text: the package's own fare, or the tour's marked "(tour)".
const priceText = (own: number | null, effective: number | null) => (own !== null ? formatRm(own) : effective !== null ? `${formatRm(effective)} (tour)` : '—')
const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'tour_name', header: 'Tour' },
    { accessorKey: 'code', header: 'Code', cell: ({ row }) => row.original.code ?? '—' },
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'adult_price_rm', header: 'Adult Price', cell: ({ row }) => priceText(row.original.adult_price_rm, row.original.effective_adult_price_rm) },
    { accessorKey: 'total_available', header: 'Available', cell: ({ row }) => row.original.total_available ?? 'Tour stock' },
    { accessorKey: 'total_sold', header: 'Total Sold' },
    { accessorKey: 'sort_order', header: 'Order' },
    { accessorKey: 'is_active', header: 'Status', cell: ({ row }) => h(resolveComponent('UBadge'), { label: row.original.is_active ? 'Active' : 'Inactive', color: row.original.is_active ? 'success' : 'neutral', variant: 'soft' }) },
    actionsColumn<Row>((row) => [
        { label: 'Schedules', icon: 'i-bx-calendar', onSelect: () => navigateTo({ path: useOpsShell().resolveTo('/tour-schedules'), query: { tour_id: row.tour_id, tour_package_id: row.id } }) },
        ...(canWrite.value ? [{ label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) }] : []),
        ...(canDelete.value ? [{ label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askDelete(row) }] : []),
    ]),
])
const yesNo = [{ label: 'Active', value: true }, { label: 'Inactive', value: false }]
const priceLabels: Record<(typeof PRICES)[number], string> = {
    adult_price_rm: 'Adult Price (RM)', child_price_rm: 'Child Price (RM)', senior_price_rm: 'Senior Price (RM)',
    original_adult_price_rm: 'Original Adult Price (RM)', original_child_price_rm: 'Original Child Price (RM)', original_senior_price_rm: 'Original Senior Price (RM)',
}
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Tour Packages"
        subject="tour packages"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :filters="filters"
        :can-export="false"
        @page="list.load"
        @filter="list.load()"
    >
        <template #actions>
            <UButton v-if="canWrite" label="Add Package" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>

    <OpsFormModal v-model:open="form.open" :title="editing ? `Edit ${editing.name}` : 'Add Package'" :saving="form.saving" :error="form.error" submit-label="Save" wide @submit="save">
        <OpsFormField label="Tour" required :error="fieldError('tour_id')"><USelect v-model="form.data.tour_id" :items="tourItems" :loading="tours.pending.value" placeholder="Choose the tour" class="w-full" /></OpsFormField>
        <OpsFormField label="Name" required :error="fieldError('name')"><UInput v-model="form.data.name" maxlength="190" class="w-full" /></OpsFormField>
        <OpsFormField label="Code" :error="fieldError('code')"><UInput v-model="form.data.code" maxlength="20" placeholder="Short chip label, e.g. K or F-1" class="w-full" /></OpsFormField>
        <OpsFormField label="Badge" :error="fieldError('badge')"><UInput v-model="form.data.badge" maxlength="60" placeholder="Pill on the chip, e.g. Best Seller" class="w-full" /></OpsFormField>
        <OpsFormField label="Description" full :error="fieldError('description')"><UTextarea v-model="form.data.description" :rows="3" class="w-full" /></OpsFormField>
        <OpsFormField v-for="p in PRICES" :key="p" :label="priceLabels[p]" :error="fieldError(p)">
            <UInput v-model="form.data[p]" inputmode="decimal" :placeholder="p.startsWith('original') ? 'Struck through only; never charged' : 'Blank = the tour price'" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Total Available" :error="fieldError('total_available')"><UInput v-model="form.data.total_available" type="number" min="0" placeholder="Blank = share the tour stock" class="w-full" /></OpsFormField>
        <OpsFormField label="Daily Limit (pax)" :error="fieldError('daily_limit')"><UInput v-model="form.data.daily_limit" type="number" min="0" placeholder="Blank = no cap" class="w-full" /></OpsFormField>
        <OpsFormField label="Order" :error="fieldError('sort_order')"><UInput v-model="form.data.sort_order" type="number" min="0" placeholder="Lower shows first" class="w-full" /></OpsFormField>
        <OpsFormField label="Status" :error="fieldError('is_active')"><USelect v-model="form.data.is_active" :items="yesNo" class="w-full" /></OpsFormField>
    </OpsFormModal>
    <OpsDeleteModal :action="del" />
</template>
