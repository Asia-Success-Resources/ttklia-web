<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type PermitActions from '../components/PermitActions.vue'
import type { PermitRow, PermitStanding } from '../utils/permits'

// Operator Permits (user, 2 Jan 2027): the APAD route permits and operator licences operators upload in the
// operator portal. The system reads a licence's number and expiry date, and accepts a permit when this terminal is on it, or tells the operator the terminal is missing. Staff review what it
// could not read (photos, scans) and can correct a missing one. Operators are reminded to renew from 120 days before expiry. Accepting changes no route, sale or PIDS: see the Routes and Operators pages.
// Staff can also upload a document for a company (checked the same way; the operator sees it in its portal), and By company
// lists where every company stands, also those with nothing uploaded (user, 2 Jan 2027).
// GET/POST /api/ops/w/{workspace}/bus/operator-permits, GET …/companies, POST …/{id}/accept. Permission: bus.operators.read / write.
useHead({ title: 'Operator Permits' })

const api = useApi()
const toast = useToast()
const { can } = useMe()
const { slug } = useWorkspace()
const { resolveTo } = useOpsShell()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const canWrite = computed(() => can('bus.operators.write'))

const search = ref('')
const status = ref<string | undefined>(undefined)
const list = useApiList<PermitRow>({ search, path: '/bus/operator-permits', workspaceScoped: true, query: () => ({ status: status.value }) })
onMounted(() => list.load())
watch(status, () => list.load())

// ---------------------------------------------------------------- by company
const tab = ref('uploads')
const tabs = [{ value: 'uploads', label: 'Uploaded documents', icon: 'i-bx-file' }, { value: 'companies', label: 'By company', icon: 'i-bx-buildings' }]
const companies = ref<PermitStanding[]>([])
const companiesLoading = ref(false)
const companySearch = ref('')
async function loadCompanies() {
    companiesLoading.value = true
    try {
        companies.value = (await api.get<{ data: PermitStanding[] }>(path('/bus/operator-permits/companies'))).data
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to load the companies', color: 'error' })
    } finally {
        companiesLoading.value = false
    }
}
onMounted(loadCompanies)
const companiesShown = computed(() => {
    const q = companySearch.value.trim().toLowerCase()
    return q ? companies.value.filter((c) => `${c.name ?? ''} ${c.number ?? ''}`.toLowerCase().includes(q)) : companies.value
})
const badge = ([label, color]: readonly [string, string]) => h(resolveComponent('UBadge'), { label, color, variant: 'soft' })
const companyLink = (id: number, name: string | null) => h(resolveComponent('NuxtLink'), { to: resolveTo(`/operators/${id}`), class: 'font-medium text-highlighted hover:underline' }, () => name ?? '-')
const companyColumns = computed<TableColumn<PermitStanding>[]>(() => [
    { accessorKey: 'name', header: 'Company', cell: ({ row }) => companyLink(row.original.bus_company, row.original.name) },
    {
        accessorKey: 'state',
        header: 'Operator licence',
        cell: ({ row }) => h('div', { class: 'flex flex-wrap gap-1' }, licenceStates(row.original).map(badge)),
    },
    { accessorKey: 'number', header: 'Licence no.', cell: ({ row }) => row.original.number ?? '-' },
    { accessorKey: 'expires_on', header: 'Licence ends', cell: ({ row }) => (row.original.expires_on ? formatDate(row.original.expires_on) : '-') },
    { accessorKey: 'renew_by', header: 'Renew by', cell: ({ row }) => (row.original.renew_by ? formatDate(row.original.renew_by) : '-') },
    {
        accessorKey: 'permit',
        header: 'Route permit',
        cell: ({ row }) => badge(permitStatus(row.original.permit, row.original.missing_terminal)),
    },
    ...(canWrite.value
        ? [{
            id: 'upload',
            header: '',
            cell: ({ row }) => h(resolveComponent('UButton'), { label: 'Upload', icon: 'i-bx-arrow-out-up-square-half', size: 'xs', variant: 'soft', onClick: () => actions.value?.startUpload(row.original.bus_company) }),
        } as TableColumn<PermitStanding>]
        : []),
])

// Upload, review and preview windows
const actions = ref<InstanceType<typeof PermitActions> | null>(null)
const companyItems = computed(() => companies.value.map((c) => ({ label: c.name ?? '-', value: c.bus_company })))
const refresh = () => Promise.all([list.load(list.pagination.value?.current_page ?? 1), loadCompanies()])

const columns = computed<TableColumn<PermitRow>[]>(() => [
    { accessorKey: 'submitted_at', header: 'Submitted', cell: ({ row }) => formatDateTime(row.original.submitted_at) },
    {
        accessorKey: 'operator',
        header: 'Company',
        cell: ({ row }) => (row.original.bus_company
            ? companyLink(row.original.bus_company, row.original.operator)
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
            ? h(resolveComponent('UButton'), { label: 'View', icon: 'i-bx-eye', size: 'xs', color: 'neutral', variant: 'ghost', onClick: () => actions.value?.preview(row.original) })
            : '-'),
    },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => badge(permitStatus(row.original.status, row.original.missing_terminal)) },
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
                ? h(resolveComponent('UButton'), { label: 'Review', icon: 'i-bx-check', size: 'xs', onClick: () => actions.value?.review(row.original) })
                : null),
        } as TableColumn<PermitRow>]
        : []),
])
</script>

<template>
    <div>
        <p class="mb-4 text-sm text-muted">APAD route permits and operator licences uploaded by the operators or by staff for them, checked by the system. Review the ones it could not read. Accepting one does not change what is sold or shown on PIDS: mark its routes on the Routes page.</p>
        <UTabs v-model="tab" :items="tabs" variant="link" :content="false" class="mb-4" />
        <OpsListPage
            v-if="tab === 'companies'"
            v-model:search="companySearch"
            title="Operator Permits"
            subject="companies"
            :rows="companiesShown"
            :columns="companyColumns"
            :loading="companiesLoading"
            :can-export="false"
            :details="false"
            note="Search by company or licence number."
        >
            <template v-if="canWrite" #actions>
                <UButton label="Upload document" icon="i-bx-plus" @click="actions?.startUpload()" />
            </template>
        </OpsListPage>
        <OpsListPage
            v-else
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
                <UButton v-if="canWrite" label="Upload document" icon="i-bx-plus" @click="actions?.startUpload()" />
            </template>
        </OpsListPage>
        <PermitActions ref="actions" :companies="companyItems" @saved="refresh" />
    </div>
</template>
