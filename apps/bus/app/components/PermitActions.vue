<script setup lang="ts">
import type { PermitDoc } from '../../../../layers/bus-common/app/components/PermitPreview.vue'
import type { PermitRow } from '../utils/permits'

// The windows for an operator's permits: upload a document for a company, review one, preview one. Shared by the
// Operator Permits page and the company page (user, 3 Jan 2027). `companies`: the companies to choose from; leave it out
// where the company is known, and pass it to startUpload. `saved` = a document was uploaded or reviewed.
// POST /api/ops/w/{workspace}/bus/operator-permits, POST …/{id}/accept. Permission: bus.operators.write
type Row = PermitRow
defineProps<{ companies?: { label: string; value: number }[] }>()
const emit = defineEmits<{ saved: [] }>()

const api = useApi()
const toast = useToast()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

// ---------------------------------------------------------------- upload for a company
const MAX_MB = 10
const sender = useUpload()
const file = ref<File | null>(null)
const fileError = ref('')
const progress = ref<number | null>(null)
const uploading = useFormModal(() => ({ bus_company: undefined as number | undefined, type: 'operator_licence' as 'permit' | 'operator_licence' }))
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
    emit('saved')
}

const previewing = ref<PermitDoc | null>(null)
const previewOpen = ref(false)
function preview(row: PermitDoc) {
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
        emit('saved')
    }
}

defineExpose({ startUpload, review, preview })
</script>

<template>
    <div>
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
            <OpsFormField v-if="companies" label="Company" required :error="uploading.fieldError('bus_company')">
                <USelectMenu v-model="uploading.form.data.bus_company" :items="companies" value-key="value" placeholder="Choose" class="w-full" />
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
