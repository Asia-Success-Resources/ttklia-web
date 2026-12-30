<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Tours, as ttklia-v2's admin/bus/tours (Tour $indexFields / $createFields; user, 4 Dec 2026): Name, Total Available,
// Total Sold, Start / End Date, with Status filter (on sale today or not). Add / Edit / Delete; a tour's packages and
// departures are under Tour Packages and Tour Schedules, and on the tour's own page (tours/[id]). Fares in ringgit (ADR 0003).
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

const editor = useTemplateRef('editor')

const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: `Delete ${row.name}`,
    message: `Its ${row.packages_count} package(s) and ${row.schedules_count} schedule(s) go too, and it stops selling. Past orders stay.`,
    done: `${row.name} deleted`,
    run: async () => { await api.del(path(`/tours/${row.id}`)); await reload() },
})

const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'name', header: 'Name', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: resolveTo(`/tours/${row.original.id}`), class: 'font-medium text-primary hover:underline' }, () => row.original.name) },
    { accessorKey: 'adult_price_rm', header: 'Adult', cell: ({ row }) => formatRm(row.original.adult_price_rm) },
    { accessorKey: 'child_price_rm', header: 'Child', cell: ({ row }) => formatRm(row.original.child_price_rm) },
    { accessorKey: 'total_available', header: 'Total Available', cell: ({ row }) => row.original.total_available ?? '—' },
    { accessorKey: 'total_sold', header: 'Total Sold' },
    { accessorKey: 'packages_count', header: 'Packages' },
    { accessorKey: 'start_date', header: 'Start Date', cell: ({ row }) => formatDate(row.original.start_date) },
    { accessorKey: 'end_date', header: 'End Date', cell: ({ row }) => formatDate(row.original.end_date) },
    {
        accessorKey: 'on_sale',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), row.original.on_sale
            ? { label: 'On sale', color: 'success', variant: 'soft' }
            : { label: row.original.is_active ? 'Out of dates' : 'Inactive', color: 'neutral', variant: 'soft' }),
    },
    actionsColumn<Row>((row) => [
        { label: 'View', icon: 'i-bx-eye', onSelect: () => navigateTo(resolveTo(`/tours/${row.id}`)) },
        { label: 'Packages', icon: 'i-bx-package', onSelect: () => navigateTo({ path: resolveTo('/tour-packages'), query: { tour_id: row.id } }) },
        { label: 'Schedules', icon: 'i-bx-calendar', onSelect: () => navigateTo({ path: resolveTo('/tour-schedules'), query: { tour_id: row.id } }) },
        ...(canWrite.value ? [{ label: 'Edit', icon: 'i-bx-edit', onSelect: () => editor.value?.open(row.id) }] : []),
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
            <UButton v-if="canWrite" label="Add Tour" icon="i-bx-plus" @click="editor?.open()" />
        </template>
    </OpsListPage>

    <TourFormModal ref="editor" @saved="reload" />
    <OpsDeleteModal :action="del" />
</template>
