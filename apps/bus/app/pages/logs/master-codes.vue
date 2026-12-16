<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Master Code Logs (ttklia-v2 master-code-logs): each use of a master code at a gate, turnstile or kiosk, copied from v2
// (table `master_code_logs`; v2 still checks master codes through the boarding relay). Search: code owner, place.
// GET /bus/logs/master-codes. Permission: bus.codes_master.read (doc 27).
useHead({ title: 'Master Code Logs' })

interface Row extends Record<string, unknown> {
    id: number
    used_at: string
    code_name: string | null
    place: string | null
}

const columns: TableColumn<Row>[] = [
    { accessorKey: 'used_at', header: 'Used At', cell: ({ row }) => formatDateTime(row.original.used_at) },
    { accessorKey: 'code_name', header: 'Master Code', cell: ({ row }) => row.original.code_name ?? '—' },
    { accessorKey: 'place', header: 'Place', cell: ({ row }) => row.original.place ?? '—' },
]

const places = ['Final boarding gate', 'Boarding gate', 'Boarding gate (Outdoor)', 'Turnstile Entry', 'Turnstile Exit', 'Kiosk exit password']
const filters: OpsListFilter[] = [
    { key: 'place', label: 'Place', items: places.map((p) => ({ label: p, value: p })) },
    { key: 'date_from', label: 'Date From', type: 'date' },
    { key: 'date_to', label: 'Date To', type: 'date' },
]
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({ search, path: '/bus/logs/master-codes', workspaceScoped: true, query: () => chosen(filterValues.value) })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Master Code Logs"
        subject="master code uses"
        :filters="filters"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :export-all="list.loadAll"
        @filter="list.load()"
        @page="list.load"
    />
</template>
