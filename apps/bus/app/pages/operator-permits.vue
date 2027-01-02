<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { PermitDoc } from '../../../../layers/bus-common/app/components/PermitPreview.vue'

// Operator Permits (user, 2 Jan 2027): the APAD route permits and operator licences operators upload in the
// operator portal. The system reads a licence's number and expiry date, and accepts a permit when this terminal is on it, or tells the operator the terminal is missing. Staff review what it
// could not read (photos, scans) and can correct a missing one. Operators are reminded to renew from 120 days before expiry. Accepting changes no route, sale or PIDS: see the Routes and Operators pages.
// Staff can also upload a document for a company (checked the same way; the operator sees it in its portal), and By company
// lists where every company stands, also those with nothing uploaded (user, 2 Jan 2027).
// GET/POST /api/ops/w/{workspace}/bus/operator-permits, GET …/companies, POST …/{id}/accept. Permission: bus.operators.read / write.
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

// ---------------------------------------------------------------- by company
interface Standing extends Record<string, unknown> {
    bus_company: number; name: string | null; number: string | null; expires_on: string | null; renew_by: string | null; days_left: number | null
    state: 'none' | 'valid' | 'renew' | 'expired'; submitted: boolean; permit: 'none' | 'submitted' | 'accepted' | 'route_missing'; missing_terminal: string | null
}
const tab = ref('uploads')
const tabs = [{ value: 'uploads', label: 'Uploaded documents', icon: 'i-bx-file' }, { value: 'companies', label: 'By company', icon: 'i-bx-buildings' }]
const companies = ref<Standing[]>([])
const companiesLoading = ref(false)
const companySearch = ref('')
async function loadCompanies() {
    companiesLoading.value = true
    try {
        companies.value = (await api.get<{ data: Standing[] }>(path('/bus/operator-permits/companies'))).data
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
const LICENCE = { none: ['Not uploaded', 'neutral'], valid: ['Valid', 'success'], renew: ['Renew now', 'warning'], expired: ['Expired', 'error'] } as const
const PERMIT = { none: ['Not uploaded', 'neutral'], submitted: ['To review', 'warning'], accepted: ['Accepted', 'success'] } as const
const companyColumns = computed<TableColumn<Standing>[]>(() => [
    { accessorKey: 'name', header: 'Company', cell: ({ row }) => companyLink(row.original.bus_company, row.original.name) },
    {
        accessorKey: 'state',
        header: 'Operator licence',
        cell: ({ row }) => h('div', { class: 'flex flex-wrap gap-1' }, [
            // Nothing in force but one waiting: only that it waits.
            row.original.state === 'none' && row.original.submitted ? null : badge(LICENCE[row.original.state]),
            row.original.submitted ? badge(['To review', 'warning']) : null,
        ]),
    },
    { accessorKey: 'number', header: 'Licence no.', cell: ({ row }) => row.original.number ?? '-' },
    { accessorKey: 'expires_on', header: 'Licence ends', cell: ({ row }) => (row.original.expires_on ? formatDate(row.original.expires_on) : '-') },
    { accessorKey: 'renew_by', header: 'Renew by', cell: ({ row }) => (row.original.renew_by ? formatDate(row.original.renew_by) : '-') },
    {
        accessorKey: 'permit',
        header: 'Route permit',
        cell: ({ row }) => (row.original.permit === 'route_missing' ? badge([`${row.original.missing_terminal} missing`, 'error']) : badge(PERMIT[row.original.permit])),
    },
    ...(canWrite.value
        ? [{
            id: 'upload',
            header: '',
            cell: ({ row }) => h(resolveComponent('UButton'), { label: 'Upload', icon: 'i-bx-arrow-out-up-square-half', size: 'xs', variant: 'soft', onClick: () => startUpload(row.original.bus_company) }),
        } as TableColumn<Standing>]
        : []),
])

// ---------------------------------------------------------------- upload for a company
const MAX_MB = 10
const sender = useUpload()
const file = ref<File | null>(null)
const fileError = ref('')
const progress = ref<number | null>(null)
const uploading = useFormModal(() => ({ bus_company: undefined as number | undefined, type: 'operator_licence' as 'permit' | 'operator_licence' }))
const companyItems = computed(() => companies.value.map((c) => ({ label: c.name ?? '-', value: c.bus_company })))
function startUpload(company?: number) {
    file.value = null
    fileError.value = ''
    uploading.show({ bus_company: company, type: 'operator_licence' })
}
function pickFile(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0] ?? null
    const tooBig = !!f && f.size > MAX_MB * 1024 * 1024
    fileError.value = tooBig ? `The file must be ${MAX_MB} MB or smaller` : ''
    file.value = tooBig ? null : f
}
async function sendUpload() {
    const chosen = file.value
    if (!chosen) {
        fileError.value ||= 'Attach the document'
        return
    }
    let sent: Row | null = null
    const ok = await uploading.submit(async (d) => {
        const body = new FormData()
        if (d.bus_company) body.append('bus_company', String(d.bus_company))
        body.append('type', d.type)
        body.append('file', chosen)
        try {
            sent = (await sender.post<{ data: Row }>(path('/bus/operator-permits'), body, (pct) => { progress.value = pct })).data
        } finally {
            progress.value = null
        }
    })
    const doc = sent as Row | null
    if (!ok || !doc) return
    toast.add(doc.status === 'accepted'
        ? { title: 'Document accepted', description: doc.expires_on ? `The licence ends on ${formatDate(doc.expires_on)}.` : undefined, color: 'success' }
        : doc.status === 'route_missing'
            ? { title: `${doc.missing_terminal} is not on this permit`, description: 'The operator is told so in its portal.', color: 'warning' }
            : { title: 'Document uploaded', description: 'The system could not confirm it. Review it in the list.', color: 'warning' })
    preview(doc)
    await Promise.all([list.load(), loadCompanies()])
}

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
        await Promise.all([list.load(list.pagination.value?.current_page ?? 1), loadCompanies()])
    }
}

const columns = computed<TableColumn<Row>[]>(() => [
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
            ? h(resolveComponent('UButton'), { label: 'View', icon: 'i-bx-eye', size: 'xs', color: 'neutral', variant: 'ghost', onClick: () => preview(row.original) })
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
                <UButton label="Upload document" icon="i-bx-plus" @click="startUpload()" />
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
                <UButton v-if="canWrite" label="Upload document" icon="i-bx-plus" @click="startUpload()" />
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
        <OpsFormModal v-model:open="uploading.form.open" title="Upload document" :saving="uploading.form.saving" :error="uploading.form.error" submit-label="Upload" @submit="sendUpload">
            <p class="col-span-full text-sm text-toned">The APAD document as received. It is checked at once, and the operator sees it in its portal.</p>
            <OpsFormField label="Company" required :error="uploading.fieldError('bus_company')">
                <USelectMenu v-model="uploading.form.data.bus_company" :items="companyItems" value-key="value" placeholder="Choose" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Document" required :error="uploading.fieldError('type')">
                <USelect v-model="uploading.form.data.type" :items="[{ label: 'Operator licence (Lesen Pengendali)', value: 'operator_licence' }, { label: 'Route permit (Permit Perkhidmatan)', value: 'permit' }]" class="w-full" />
            </OpsFormField>
            <OpsFormField :label="`File (PDF or photo, up to ${MAX_MB} MB)`" required full :error="fileError || uploading.fieldError('file')">
                <label class="flex cursor-pointer items-center gap-3 rounded-md border border-default bg-default px-3 py-2 hover:bg-elevated/50">
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" class="hidden" @change="pickFile">
                    <span class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-inverted"><UIcon name="i-bx-file" class="size-4" />{{ file ? 'Change file' : 'Choose file' }}</span>
                    <span class="truncate text-sm" :class="file ? 'text-highlighted' : 'text-muted'">{{ file?.name ?? 'No file chosen' }}</span>
                </label>
            </OpsFormField>
            <UProgress v-if="progress !== null" :model-value="progress" class="col-span-full" />
        </OpsFormModal>
        <PermitPreview v-model:open="previewOpen" :doc="previewing" />
    </div>
</template>
