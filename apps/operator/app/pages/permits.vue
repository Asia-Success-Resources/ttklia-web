<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { PermitDoc } from '../../../../layers/bus-common/app/components/PermitPreview.vue'

// Permits (user, 2 Jan 2027: "so they know when to renew their permits"): the company's two APAD documents. The
// operator licence (Lesen Pengendali) has the expiry date and must be renewed 90 days before it; the system reads both from
// the file. The route permit (Permit Perkhidmatan): with the terminal on it, Reviewed · Accepted; without it, the operator is
// told the terminal is missing. Nothing is said of other stops. What cannot be read stays Submitted until staff do.
// Never show here whether the company's buses are on the terminal's display screens or its routes on sale.
// GET/POST /api/operator-portal/permits. Permission: operator.permits.read / write (doc 27).
useHead({ title: 'Permits' })

type DocType = 'permit' | 'operator_licence'
interface Operator { id: number; name: string; number: string | null; expires_on: string | null; renew_by: string | null; days_left: number | null; permit: 'none' | 'submitted' | 'accepted' | 'route_missing'; state: 'none' | 'valid' | 'renew' | 'expired'; submitted: boolean; missing_terminal: string | null }
interface Submission extends Record<string, unknown>, PermitDoc {
    id: number; operator: string | null; status: 'submitted' | 'accepted' | 'route_missing'; missing_terminal: string | null
    submitted_at: string; reviewed_at: string | null
}

const api = useApi()
const upload = useUpload()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('operator.permits.write'))

const data = ref<{ operators: Operator[]; submissions: Submission[] } | null>(null)
const error = ref<string | null>(null)
async function load() {
    error.value = null
    try {
        data.value = (await api.get<{ data: { operators: Operator[]; submissions: Submission[] } }>('/operator-portal/permits')).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load your permits.'
    }
}
onMounted(load)

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`
const STATE = {
    none: { label: 'No licence yet', color: 'neutral' },
    valid: { label: 'Valid', color: 'success' },
    renew: { label: 'Renew now', color: 'warning' },
    expired: { label: 'Expired', color: 'error' },
} as const
const PERMIT = {
    none: { label: 'Not uploaded', color: 'neutral' },
    submitted: { label: 'Submitted', color: 'info' },
    accepted: { label: 'Reviewed · Accepted', color: 'success' },
    route_missing: { label: 'Route missing', color: 'warning' },
} as const

// ---------------------------------------------------------------- preview
const previewing = ref<Submission | null>(null)
const previewOpen = ref(false)
function show(s: Submission) {
    previewing.value = s
    previewOpen.value = true
}

// ---------------------------------------------------------------- upload
const MAX_MB = 10
const open = ref(false)
const form = reactive({ operator: undefined as number | undefined, type: 'operator_licence' as DocType })
const file = ref<File | null>(null)
const progress = ref<number | null>(null)
const saving = ref(false)
const formError = ref<string | null>(null)
const fieldErrors = ref<Record<string, string>>({})
const TYPE = { operator_licence: 'Operator licence (Lesen Pengendali)', permit: 'Route permit (Permit Perkhidmatan)' } as const
const typeItems = Object.entries(TYPE).map(([value, label]) => ({ value: value as DocType, label }))
const operatorItems = computed(() => (data.value?.operators ?? []).map((o) => ({ label: o.name, value: o.id })))

function start(o?: Operator, type: DocType = 'operator_licence') {
    form.operator = o?.id ?? (operatorItems.value.length === 1 ? operatorItems.value[0]!.value : undefined)
    form.type = type
    file.value = null
    formError.value = null
    fieldErrors.value = {}
    open.value = true
}
function pickFile(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0] ?? null
    const tooBig = !!f && f.size > MAX_MB * 1024 * 1024
    fieldErrors.value = { ...fieldErrors.value, file: tooBig ? `The file must be ${MAX_MB} MB or smaller` : '' }
    file.value = tooBig ? null : f
}
async function save() {
    if (!form.operator || !file.value) return
    saving.value = true
    formError.value = null
    fieldErrors.value = {}
    const body = new FormData()
    body.append('operator', String(form.operator))
    body.append('type', form.type)
    body.append('file', file.value)
    try {
        const sent = (await upload.post<{ data: Submission }>('/operator-portal/permits', body, (pct) => { progress.value = pct })).data
        toast.add(sent.status === 'route_missing'
            ? { title: `${sent.missing_terminal} is not on this permit`, description: 'Ask APAD to add it, then upload the new permit.', color: 'warning' }
            : {
                title: sent.status === 'accepted' ? 'Document reviewed and accepted' : 'Document submitted',
                description: sent.type === 'operator_licence' && sent.expires_on ? `Your licence ends on ${formatDate(sent.expires_on)}.` : undefined,
                color: 'success',
            })
        open.value = false
        show(sent)
        await load()
    } catch (e) {
        const p = toProblem(e)
        const errors = (p as { errors?: Record<string, string[]> } | null)?.errors
        if (errors) fieldErrors.value = Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, v[0] ?? '']))
        formError.value = errors ? null : (p?.detail ?? p?.title ?? 'The document could not be sent.')
    } finally {
        saving.value = false
        progress.value = null
    }
}

const columns: TableColumn<Submission>[] = [
    { accessorKey: 'submitted_at', header: 'Submitted', cell: ({ row }) => formatDateTime(row.original.submitted_at) },
    { accessorKey: 'operator', header: 'Company', cell: ({ row }) => row.original.operator ?? '-' },
    { accessorKey: 'type', header: 'Document', cell: ({ row }) => TYPE[row.original.type] },
    { accessorKey: 'number', header: 'No.', cell: ({ row }) => row.original.number ?? '-' },
    { accessorKey: 'expires_on', header: 'Licence ends', cell: ({ row }) => (row.original.expires_on ? formatDate(row.original.expires_on) : '-') },
    {
        id: 'file',
        header: 'File',
        cell: ({ row }) => (row.original.file_url
            ? h(resolveComponent('UButton'), { label: 'View', icon: 'i-bx-show', size: 'xs', color: 'neutral', variant: 'ghost', onClick: () => show(row.original) })
            : '-'),
    },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), row.original.status === 'accepted'
            ? { label: 'Reviewed · Accepted', color: 'success', variant: 'soft' }
            : row.original.status === 'route_missing'
                ? { label: `${row.original.missing_terminal} not on permit`, color: 'warning', variant: 'soft' }
                : { label: 'Submitted', color: 'info', variant: 'soft' }),
    },
    { accessorKey: 'reviewed_at', header: 'Reviewed', cell: ({ row }) => (row.original.reviewed_at ? formatDateTime(row.original.reviewed_at) : '-') },
]
</script>

<template>
    <div>
        <OpsBreadcrumb title="Permits" />
        <UAlert v-if="error" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" class="mb-4" />

        <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                    <h3 class="text-base font-medium text-gray-800 dark:text-white/90">APAD licence and route permit</h3>
                    <p class="text-sm text-gray-500">When your operator licence ends. Upload the new one once it is renewed.</p>
                </div>
                <UButton v-if="canWrite && operatorItems.length" label="Upload document" icon="i-bx-plus" @click="start()" />
            </div>
            <div class="grid gap-4 border-t border-gray-100 p-5 sm:grid-cols-2 lg:grid-cols-3 dark:border-gray-800">
                <AppFetching v-if="!data && !error" />
                <p v-else-if="!data?.operators.length" class="text-sm text-gray-500">No bus company is linked to your account.</p>
                <div v-for="o in data?.operators ?? []" :key="o.id" class="rounded-lg border border-(--ops-border) p-4">
                    <div class="flex items-start justify-between gap-2">
                        <p class="text-sm font-medium text-gray-800 dark:text-white/90">{{ o.name }}</p>
                        <UBadge :label="STATE[o.state].label" :color="STATE[o.state].color" variant="soft" />
                    </div>
                    <p class="text-xs text-gray-500">Operator licence{{ o.number ? ` ${o.number}` : '' }}</p>
                    <template v-if="o.expires_on && o.days_left !== null">
                        <p class="mt-3 text-xs text-gray-500">{{ o.days_left < 0 ? 'Licence ended on' : 'Licence ends on' }}</p>
                        <p class="text-2xl font-semibold text-gray-800 dark:text-white/90">{{ formatDate(o.expires_on) }}</p>
                        <p class="text-xs text-gray-500">{{ o.days_left < 0 ? `${days(-o.days_left)} ago` : o.days_left === 0 ? 'Today' : `${days(o.days_left)} left` }}</p>
                        <p v-if="o.renew_by && o.days_left >= 0" class="text-xs text-gray-500">APAD requires renewal by {{ formatDate(o.renew_by) }} (90 days before)</p>
                    </template>
                    <p v-else class="mt-3 text-sm text-gray-500">Upload your operator licence to be reminded when to renew it.</p>
                    <p v-if="o.submitted" class="mt-1 text-xs text-info">Submitted</p>
                    <UButton v-if="canWrite" :label="o.state === 'none' ? 'Upload licence' : 'Upload renewal'" icon="i-bx-plus" size="xs" variant="soft" class="mt-3" @click="start(o)" />
                    <div class="mt-4 flex items-center justify-between gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
                        <p class="text-xs text-gray-500">Route permit</p>
                        <UBadge :label="PERMIT[o.permit].label" :color="PERMIT[o.permit].color" variant="soft" size="sm" />
                    </div>
                    <p v-if="o.missing_terminal" class="mt-1 text-xs text-warning">{{ o.missing_terminal }} is not on your permit. Ask APAD to add it, then upload the new permit.</p>
                    <UButton v-if="canWrite" label="Upload route permit" icon="i-bx-plus" size="xs" variant="soft" class="mt-3" @click="start(o, 'permit')" />
                </div>
            </div>
        </div>

        <div class="rounded-xl border border-(--ops-border) bg-(--ops-card)">
            <h3 class="px-5 py-4 text-base font-medium text-gray-800 dark:text-white/90">Uploaded documents</h3>
            <UTable :data="data?.submissions ?? []" :columns="columns" empty="No document uploaded yet." />
        </div>

        <UModal :open="open" title="Upload document" description="The APAD document as you received it. A PDF is checked at once." @update:open="(v: boolean) => { if (!saving) open = v }">
            <template #body>
                <form class="space-y-4" @submit.prevent="save">
                    <UAlert v-if="formError" color="error" variant="soft" icon="i-bx-alert-circle" :description="formError" />
                    <UFormField label="Company" required :error="fieldErrors.operator || undefined">
                        <USelect v-model="form.operator" :items="operatorItems" placeholder="Choose" class="w-full" />
                    </UFormField>
                    <UFormField label="Document" required :error="fieldErrors.type || undefined">
                        <USelect v-model="form.type" :items="typeItems" class="w-full" />
                    </UFormField>
                    <UFormField label="File" required :hint="`PDF or photo, up to ${MAX_MB} MB`" :error="fieldErrors.file || undefined">
                        <label class="flex cursor-pointer items-center gap-3 rounded-md border border-default bg-default px-3 py-2 hover:bg-elevated/50">
                            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" class="hidden" @change="pickFile">
                            <span class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-inverted"><UIcon name="i-bx-file" class="size-4" />{{ file ? 'Change file' : 'Choose file' }}</span>
                            <span class="truncate text-sm" :class="file ? 'text-highlighted' : 'text-muted'">{{ file?.name ?? 'No file chosen' }}</span>
                        </label>
                    </UFormField>
                    <UProgress v-if="progress !== null" :model-value="progress" />
                    <div class="flex justify-end gap-2">
                        <UButton label="Cancel" color="neutral" variant="ghost" :disabled="saving" @click="open = false" />
                        <UButton type="submit" label="Submit" icon="i-bx-send" :loading="saving" :disabled="!form.operator || !file" />
                    </div>
                </form>
            </template>
        </UModal>
        <PermitPreview v-model:open="previewOpen" :doc="previewing" />
    </div>
</template>
