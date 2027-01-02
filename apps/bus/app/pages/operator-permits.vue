<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { PermitDoc } from '../../../../layers/bus-common/app/components/PermitPreview.vue'

// Operator Permits (user, 2 Jan 2027): the APAD route permits and operator licences operators upload in the
// operator portal. The system reads a licence's number and expiry date, and accepts a permit when this terminal is on it, or tells the operator the terminal is missing. Staff review what it
// could not read (photos, scans) and can correct a missing one. Operators are reminded to renew from 120 days before expiry. Accepting changes no route, sale or PIDS: see the Routes and Operators pages.
// GET /api/ops/w/{workspace}/bus/operator-permits, POST …/{id}/accept. Permission: bus.operators.read / write.
useHead({ title: 'Operator Permits' })

interface Row extends Record<string, unknown>, PermitDoc {
    id: number; bus_company: number | null; operator: string | null
    status: 'submitted' | 'accepted' | 'route_missing'; missing_terminal: string | null; submitted_at: string; submitted_by_name: string | null; reviewed_at: string | null
    reviewed_by_name: string | null
}

const api = useApi()
const toast = useToast()
const { can } = useMe()
const { slug } = useWorkspace()
const { resolveTo } = useOpsShell()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const canWrite = computed(() => can('bus.operators.write'))

const search = ref('')
const status = ref<string | undefined>(undefined)
const list = useApiList<Row>({ search, path: '/bus/operator-permits', workspaceScoped: true, query: () => ({ status: status.value }) })
onMounted(() => list.load())
watch(status, () => list.load())

const previewing = ref<Row | null>(null)
const previewOpen = ref(false)
function preview(row: Row) {
    previewing.value = row
    previewOpen.value = true
}

const reviewing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({ number: '', expires_on: '', terminal_listed: undefined as boolean | undefined }))
function review(row: Row) {
    reviewing.value = row
    show({ number: row.number ?? '', expires_on: row.expires_on ?? '', terminal_listed: undefined })
}
async function accept() {
    const row = reviewing.value
    if (!row) return
    const ok = await submit((d) => api.post(path(`/bus/operator-permits/${row.id}/accept`), { number: d.number.trim() || null, expires_on: d.expires_on || null, terminal_listed: d.terminal_listed }))
    if (ok) {
        toast.add({ title: `${row.operator ?? 'Operator'}: review saved`, color: 'success' })
        await list.load(list.pagination.value?.current_page ?? 1)
    }
}

const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'submitted_at', header: 'Submitted', cell: ({ row }) => formatDateTime(row.original.submitted_at) },
    {
        accessorKey: 'operator',
        header: 'Company',
        cell: ({ row }) => (row.original.bus_company
            ? h(resolveComponent('NuxtLink'), { to: resolveTo(`/operators/${row.original.bus_company}`), class: 'font-medium text-highlighted hover:underline' }, () => row.original.operator ?? '-')
            : row.original.operator ?? '-'),
    },
    { accessorKey: 'submitted_by_name', header: 'Submitted by', cell: ({ row }) => row.original.submitted_by_name ?? '-' },
    { accessorKey: 'type', header: 'Document', cell: ({ row }) => (row.original.type === 'permit' ? 'Route permit' : 'Operator licence') },
    { accessorKey: 'number', header: 'No.', cell: ({ row }) => row.original.number ?? '-' },
    { accessorKey: 'expires_on', header: 'Licence ends', cell: ({ row }) => (row.original.expires_on ? formatDate(row.original.expires_on) : '-') },
    {
        id: 'file',
        header: 'File',
        cell: ({ row }) => (row.original.file_url
            ? h(resolveComponent('UButton'), { label: 'View', icon: 'i-bx-show', size: 'xs', color: 'neutral', variant: 'ghost', onClick: () => preview(row.original) })
            : '-'),
    },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), row.original.status === 'accepted'
            ? { label: 'Accepted', color: 'success', variant: 'soft' }
            : row.original.status === 'route_missing'
                ? { label: `${row.original.missing_terminal} missing`, color: 'error', variant: 'soft' }
                : { label: 'To review', color: 'warning', variant: 'soft' }),
    },
    {
        accessorKey: 'reviewed_at',
        header: 'Reviewed',
        cell: ({ row }) => (row.original.reviewed_at
            ? h('div', { class: 'text-xs' }, [h('div', row.original.reviewed_by_name ?? 'System'), h('div', { class: 'text-muted' }, formatDateTime(row.original.reviewed_at))])
            : '-'),
    },
    ...(canWrite.value
        ? [{
            id: 'action',
            header: '',
            cell: ({ row }) => (row.original.status !== 'accepted'
                ? h(resolveComponent('UButton'), { label: 'Review', icon: 'i-bx-check', size: 'xs', onClick: () => review(row.original) })
                : null),
        } as TableColumn<Row>]
        : []),
])
</script>

<template>
    <div>
        <p class="mb-4 text-sm text-muted">APAD route permits and operator licences uploaded by the operators, checked by the system. Review the ones it could not read. Accepting one does not change what is sold or shown on PIDS: mark its routes on the Routes page.</p>
        <OpsListPage
            v-model:search="search"
            title="Operator Permits"
            subject="permits"
            :rows="list.rows.value"
            :columns="columns"
            :loading="list.pending.value"
            :pagination="list.pagination.value"
            :can-export="false"
            :details="false"
            note="Search by permit number or file name."
            @page="list.load"
        >
            <template #actions>
                <USelect v-model="status" :items="[{ label: 'All', value: undefined }, { label: 'To review', value: 'pending' }, { label: 'Accepted', value: 'verified' }, { label: 'Terminal missing', value: 'rejected' }]" placeholder="All" class="w-36" />
            </template>
        </OpsListPage>
        <OpsFormModal v-model:open="form.open" :title="`Review ${reviewing?.type === 'permit' ? 'route permit' : 'operator licence'}: ${reviewing?.operator ?? ''}`" :saving="form.saving" :error="form.error" submit-label="Save" @submit="accept">
            <a v-if="reviewing?.file_url" :href="reviewing.file_url" target="_blank" rel="noopener" class="col-span-full inline-flex items-center gap-1 text-sm text-primary hover:underline">
                <i class="i-bx-file" /> Open the document
            </a>
            <p class="col-span-full text-sm text-toned">{{ reviewing?.type === 'permit' ? 'If this terminal is on it, the operator sees it as reviewed and accepted. If not, the operator is told it is missing.' : 'Check these against the licence. The operator sees it as reviewed and accepted.' }}</p>
            <OpsFormField label="Number" :error="fieldError('number')"><UInput v-model="form.data.number" maxlength="60" class="w-full" /></OpsFormField>
            <OpsFormField label="Expires on" :required="reviewing?.type !== 'permit'" :error="fieldError('expires_on')"><AppDateInput v-model="form.data.expires_on" class="w-full" /></OpsFormField>
            <OpsFormField v-if="reviewing?.type === 'permit'" label="Is this terminal on the permit?" required full :error="fieldError('terminal_listed')">
                <USelect v-model="form.data.terminal_listed" :items="[{ label: 'Yes', value: true }, { label: 'No', value: false }]" placeholder="Choose" class="w-full" />
            </OpsFormField>
        </OpsFormModal>
        <PermitPreview v-model:open="previewOpen" :doc="previewing" />
    </div>
</template>
