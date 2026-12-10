<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Bus Types, as ttklia-v2's admin/bus/bus-types index (user, 10 Dec 2026: "Seat layout details make it identical to
// v2"): ID, Name, Code, Double Decker, Total Seats, Actions (view, edit, duplicate, delete); Filter: Double Decker,
// Min / Max Seat Count; Create Bus Type. GET /api/ops/w/{workspace}/seat-layouts (ttklia-api SeatLayoutController).
// Permission: bus.seat_layouts.read; create, edit, duplicate and delete bus.seat_layouts.write.
useHead({ title: 'Bus Types' })

interface Row extends Record<string, unknown> {
    id: number
    name: string
    code: string | null
    is_double_deck: boolean
    total_seats: number
}

const { resolveTo } = useOpsShell()
const { can } = useMe()
const canWrite = computed(() => can('bus.seat_layouts.write'))
const busTypes = useBusTypes()
const toast = useStatusToast()

const icon = (name: string) => h(resolveComponent('UIcon'), { name, class: 'size-5' })
const link = (to: string, name: string, label: string, hover = 'hover:text-primary') =>
    h(resolveComponent('NuxtLink'), { to, 'aria-label': label, title: label, class: `text-gray-500 ${hover}` }, () => icon(name))
const button = (name: string, label: string, hover: string, onClick: () => void) =>
    h('button', { type: 'button', 'aria-label': label, title: label, class: `text-gray-500 ${hover}`, onClick }, [icon(name)])

const columns: TableColumn<Row>[] = [
    { accessorKey: 'id', header: 'ID' },
    { accessorKey: 'name', header: 'Name', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: resolveTo(`/seat-layouts/${row.original.id}`), class: 'font-medium hover:text-primary' }, () => row.original.name) },
    { accessorKey: 'code', header: 'Code', cell: ({ row }) => row.original.code || '-' },
    {
        accessorKey: 'is_double_deck',
        header: 'Double Decker',
        cell: ({ row }) => h(resolveComponent('UBadge'), { label: row.original.is_double_deck ? 'Yes' : 'No', color: row.original.is_double_deck ? 'success' : 'neutral', variant: 'soft' }),
    },
    { accessorKey: 'total_seats', header: 'Total Seats' },
    {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => h('div', { class: 'flex items-center gap-3' }, [
            link(resolveTo(`/seat-layouts/${row.original.id}`), 'i-bx-eye', 'View'),
            canWrite.value ? link(resolveTo(`/seat-layouts/${row.original.id}/edit`), 'i-bx-edit', 'Edit') : null,
            canWrite.value ? button('i-bx-copy', 'Duplicate', 'hover:text-indigo-500', () => duplicate(row.original)) : null,
            canWrite.value ? button('i-bx-trash', 'Delete', 'hover:text-error', () => remove(row.original)) : null,
        ]),
    },
]

const filters: OpsListFilter[] = [
    { key: 'is_double_deck', label: 'Double Decker', items: [{ label: 'No', value: '0' }, { label: 'Yes', value: '1' }] },
    { key: 'min_seats', label: 'Min Seat Count', type: 'number', placeholder: 'e.g. 20' },
    { key: 'max_seats', label: 'Max Seat Count', type: 'number', placeholder: 'e.g. 50' },
]
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({ search, path: '/seat-layouts', workspaceScoped: true, query: () => chosen(filterValues.value) })
onMounted(() => list.load())

async function duplicate(row: Row) {
    if (!confirm('Are you sure you want to duplicate this bus type?')) return
    try {
        const copy = await busTypes.duplicate(row.id)
        toast.success('Bus type duplicated successfully. You can now edit the copy.')
        await navigateTo(resolveTo(`/seat-layouts/${copy.id}/edit`))
    } catch (e) {
        toast.error('Error!', busTypeProblem(e, 'Unable to duplicate the bus type.').message)
    }
}

async function remove(row: Row) {
    if (!confirm(`Are you sure you want to delete ${row.name}? This action cannot be undone.`)) return
    try {
        await busTypes.remove(row.id)
        toast.success('Bus type deleted.')
        list.load()
    } catch (e) {
        toast.error('Error!', busTypeProblem(e, 'Unable to delete the bus type.').message)
    }
}
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Bus Types"
        subject="bus types"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :filters="filters"
        :details="false"
        :can-export="false"
        :create-to="canWrite ? resolveTo('/seat-layouts/new') : undefined"
        create-label="Create Bus Type"
        @filter="list.load()"
        @page="list.load"
    />
</template>
