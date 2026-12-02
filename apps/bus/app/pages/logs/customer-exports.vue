<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Customer exports: list (table `data_exports`). Permission: bus.logs_customer_exports.read (doc 27).
// TODO(api): doc 04 has no endpoint for this screen yet; the list stays empty until it does.
useHead({ title: 'Customer exports' })

interface Row extends Record<string, unknown> {
    uuid: string
    resource: string
    filters: unknown
    includes_personal_data: boolean
    reason: string
    row_count: number
}

const columns: TableColumn<Row>[] = [
    { accessorKey: 'resource', header: 'Resource' },
    { accessorKey: 'filters', header: 'Filters' },
    { accessorKey: 'includes_personal_data', header: 'Includes personal data' },
    { accessorKey: 'reason', header: 'Reason' },
    { accessorKey: 'row_count', header: 'Row count' },
]

const search = ref('')
const list = useApiList<Row>({ path: null, workspaceScoped: true })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Customer exports"
        subject="customer exports"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
    
        @page="list.load"
    />
</template>
