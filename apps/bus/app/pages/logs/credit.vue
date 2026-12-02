<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Credit: operator credit (table `journal_entries`). Permission: bus.logs_credit.read (doc 27).
// TODO(api): doc 04 has no endpoint for this screen yet; the list stays empty until it does.
useHead({ title: 'Credit' })

interface Row extends Record<string, unknown> {
    uuid: string
    entry_type: string
    reference_type: string | null
    memo: string | null
    posted_by: number | null
    posted_at: string
}

const columns: TableColumn<Row>[] = [
    { accessorKey: 'entry_type', header: 'Entry type' },
    { accessorKey: 'reference_type', header: 'Reference type' },
    { accessorKey: 'memo', header: 'Memo' },
    { accessorKey: 'posted_by', header: 'Posted by' },
    { accessorKey: 'posted_at', header: 'Posted at' },
]

const search = ref('')
const list = useApiList<Row>({ path: null, workspaceScoped: true })
onMounted(() => list.load())
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Credit"
        subject="credit"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
    
        @page="list.load"
    />
</template>
