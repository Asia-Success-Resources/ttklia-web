<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Incident Reports (user, 4 Dec 2026): buses whose crew committed misconduct, keyed in by staff with photos and videos.
// GET /api/ops/w/{workspace}/bus/incidents (ttklia-api BusIncidentController). New report: /incidents/new; View opens
// the report (edit, status, photos and videos, delete). Permission: bus.incidents.read / write / delete.
useHead({ title: 'Incident Reports' })

interface Row extends Record<string, unknown> {
    uuid: string
    reference: string
    occurred_at: string
    plate_no: string
    company: string | null
    category: string
    category_label: string
    location: string | null
    status: 'open' | 'under_review' | 'closed'
    media_count: number
    reported_by_name: string | null
}

const { resolveTo } = useOpsShell()
const { can } = useMe()
const api = useApi()
const { slug } = useWorkspace()
const options = useBusOptions()
const categories = ref<{ value: string; label: string }[]>([])

const STATUS = { open: ['Open', 'error'], under_review: ['Under review', 'warning'], closed: ['Closed', 'success'] } as const
const columns: TableColumn<Row>[] = [
    { accessorKey: 'reference', header: 'Report', cell: ({ row }) => h('span', { class: 'font-medium' }, row.original.reference) },
    { accessorKey: 'occurred_at', header: 'When', cell: ({ row }) => formatDateTime(row.original.occurred_at) },
    { accessorKey: 'plate_no', header: 'Bus', cell: ({ row }) => h('span', { class: 'font-mono font-semibold' }, row.original.plate_no) },
    { accessorKey: 'company', header: 'Operator', cell: ({ row }) => row.original.company ?? '-' },
    { accessorKey: 'category_label', header: 'What happened' },
    { accessorKey: 'location', header: 'Where', cell: ({ row }) => row.original.location ?? '-' },
    {
        accessorKey: 'media_count',
        header: 'Evidence',
        cell: ({ row }) => (row.original.media_count
            ? h('span', { class: 'inline-flex items-center gap-1' }, [h(resolveComponent('UIcon'), { name: 'i-bx-image-plus', class: 'size-4 text-muted' }), String(row.original.media_count)])
            : '-'),
    },
    {
        id: 'incident_status',
        header: 'Status',
        cell: ({ row }) => {
            const [label, color] = STATUS[row.original.status] ?? [row.original.status, 'neutral']
            return h(resolveComponent('UBadge'), { label, color, variant: 'soft' })
        },
    },
    { accessorKey: 'reported_by_name', header: 'Reported by', cell: ({ row }) => row.original.reported_by_name ?? '-' },
]

const filters = computed<OpsListFilter[]>(() => [
    { key: 'status', label: 'Status', items: [{ label: 'Open', value: 'open' }, { label: 'Under review', value: 'under_review' }, { label: 'Closed', value: 'closed' }] },
    { key: 'category', label: 'What happened', items: categories.value.map((c) => ({ label: c.label, value: c.value })) },
    { key: 'company_id', label: 'Operator', items: options.operators.value },
    { key: 'from', label: 'From', type: 'date' },
    { key: 'to', label: 'To', type: 'date' },
])
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({ search, path: '/bus/incidents', workspaceScoped: true, query: () => chosen(filterValues.value) })
onMounted(async () => {
    list.load()
    options.load('operators')
    try {
        categories.value = (await api.get<{ data: { categories: { value: string; label: string }[] } }>(api.workspacePath(slug.value ?? '', '/bus/incidents/options'))).data.categories
    } catch {
        categories.value = []
    }
})
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Incident Reports"
        subject="incident report"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :filters="filters"
        :can-export="false"
        :show-to="(r: Row) => resolveTo(`/incidents/${r.uuid}`)"
        :create-to="can('bus.incidents.write') ? resolveTo('/incidents/new') : undefined"
        create-label="New Report"
        @filter="list.load()"
        @page="list.load"
    />
</template>
