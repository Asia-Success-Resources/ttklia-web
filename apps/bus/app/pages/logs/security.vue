<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Security: list (table `audit_logs`). Permission: bus.logs_security.read (doc 27).
// TODO(api): doc 04 has no endpoint for this screen yet; the list stays empty until it does.
useHead({ title: 'Security' })

interface Row extends Record<string, unknown> {
    uuid: string
    action: string
    subject_type: string
    before: unknown | null
    after: unknown | null
    ip: string | null
    happened_at: string
}

const columns: TableColumn<Row>[] = [
    { accessorKey: 'action', header: 'Action' },
    { accessorKey: 'subject_type', header: 'Subject type' },
    { accessorKey: 'before', header: 'Before' },
    { accessorKey: 'after', header: 'After' },
    { accessorKey: 'ip', header: 'Ip' },
    { accessorKey: 'happened_at', header: 'Happened at' },
]

const search = ref('')
const list = useApiList<Row>({ path: null, workspaceScoped: true })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Security"
        subject="security"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
    
        @page="list.load"
    />
</template>
