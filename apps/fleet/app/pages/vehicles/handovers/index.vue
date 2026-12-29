<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Vehicle collection and return, van and limo (user, 29 Dec 2026): the paper Vehicle Collection Report when a vehicle
// goes out, Vehicle Return Report when it is back, then the Delivery Order. GET/DELETE /fleet/handovers.
// Permission: fleet.drivers_today.read / write.
useHead({ title: 'Collection & return' })

interface Row extends Record<string, unknown> {
    uuid: string
    plate_no: string
    vehicle_type: string
    person_name: string
    collected_at: string
    returned_at: string | null
    do_no: string | null
}
const api = useFleetApi()
const { can } = useMe()
const canWrite = computed(() => can('fleet.drivers_today.write'))
const del = useDeleteAction()
const search = ref('')
const state = ref<string | undefined>()
const list = useApiList<Row>({ search, path: '/fleet/handovers', workspaceScoped: true, query: () => ({ state: state.value }) })
onMounted(() => list.load())
watch(state, () => list.load())

const print = (row: Row, form: string) => window.open(useRouter().resolve({ path: '/vehicles/handovers/print', query: { id: row.uuid, form } }).href, '_blank')
const columns: TableColumn<Row>[] = [
    { accessorKey: 'plate_no', header: 'Vehicle', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: `/vehicles/handovers/${row.original.uuid}`, class: 'font-medium hover:underline' }, () => row.original.plate_no) },
    { accessorKey: 'person_name', header: 'Collected by' },
    { accessorKey: 'collected_at', header: 'Collected', cell: ({ row }) => formatDateTime(row.original.collected_at) },
    { accessorKey: 'returned_at', header: 'Returned', cell: ({ row }) => (row.original.returned_at ? formatDateTime(row.original.returned_at) : h('span', { class: 'font-medium text-warning' }, 'Still out')) },
    { accessorKey: 'do_no', header: 'Delivery order', cell: ({ row }) => row.original.do_no ?? '—' },
    actionsColumn<Row>((row) => [
        ...(canWrite.value && !row.returned_at ? [{ label: 'Return vehicle', icon: 'i-bx-undo', onSelect: () => { navigateTo(`/vehicles/handovers/${row.uuid}?return=1`) } }] : []),
        { label: 'Print collection report', icon: 'i-bx-printer', onSelect: () => { print(row, 'collection') } },
        ...(row.returned_at ? [
            { label: 'Print return report', icon: 'i-bx-printer', onSelect: () => { print(row, 'return') } },
            { label: 'Print delivery order', icon: 'i-bx-printer', onSelect: () => { print(row, 'do') } },
        ] : []),
        ...(canWrite.value && !row.returned_at ? [{ label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => del.ask({ title: `Delete collection of ${row.plate_no}`, message: 'For one recorded by mistake. A vehicle that is back should be returned instead.', done: 'Collection deleted', run: async () => { await api.del(`/fleet/handovers/${row.uuid}`); await list.load() } }) }] : []),
    ]),
]
</script>

<template>
    <OpsListPage
        v-model:search="search" title="Collection & return" subject="vehicle collections" :rows="list.rows.value" :columns="columns"
        :loading="list.pending.value" :pagination="list.pagination.value" :can-export="false" @page="list.load"
    >
        <template #actions>
            <USelect v-model="state" :items="[{ label: 'All', value: undefined }, { label: 'Still out', value: 'out' }, { label: 'Returned', value: 'returned' }]" placeholder="All" class="w-32" />
            <UButton v-if="canWrite" label="Collect vehicle" icon="i-bx-plus" to="/vehicles/handovers/new" />
        </template>
    </OpsListPage>
    <OpsDeleteModal :action="del" />
</template>
