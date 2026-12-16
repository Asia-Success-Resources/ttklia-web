<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Security Logs (ttklia-v2 security-logs): staff sign-ins per IP address with their request count, copied from v2
// (table `security_logs`). Search: staff, IP address. GET /bus/logs/security. Permission: bus.logs_security.read (doc 27).
useHead({ title: 'Security Logs' })

interface Row extends Record<string, unknown> {
    id: number
    user_name: string | null
    ip_address: string
    requests: number
    first_seen_at: string | null
    last_seen_at: string | null
}

const columns: TableColumn<Row>[] = [
    { accessorKey: 'user_name', header: 'User', cell: ({ row }) => row.original.user_name ?? '—' },
    { accessorKey: 'ip_address', header: 'IP Address', cell: ({ row }) => h('span', { class: 'font-mono' }, row.original.ip_address) },
    { accessorKey: 'requests', header: 'Requests' },
    { accessorKey: 'first_seen_at', header: 'First Seen', cell: ({ row }) => formatDateTime(row.original.first_seen_at) },
    { accessorKey: 'last_seen_at', header: 'Last Seen', cell: ({ row }) => formatDateTime(row.original.last_seen_at) },
]

const filters: OpsListFilter[] = [
    { key: 'date_from', label: 'Date From', type: 'date' },
    { key: 'date_to', label: 'Date To', type: 'date' },
]
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({ search, path: '/bus/logs/security', workspaceScoped: true, query: () => chosen(filterValues.value) })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Security Logs"
        subject="security logs"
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
