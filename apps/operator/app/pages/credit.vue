<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Credit (user, 8 Dec 2026: top-up requests as in v2): the operator's credit balance at each terminal (one wallet per bus
// company) and its top-up requests. A top-up is asked for here with the bank slip, as v2's deposit request form; the
// terminal checks the slip and approves (bus app, Top-up requests) before the credit is added.
// GET /api/operator-portal/credit, GET/POST /api/operator-portal/credit/top-up-requests.
// Permission: operator.credit.read / write (doc 27).
useHead({ title: 'Credit' })

interface Company {
    bus_company: number
    name: string
    operator_code: string
    terminal: string | null
    has_wallet: boolean
    balance_sen: number | null
    pending_sen: number
    pending_count: number
}
interface Request extends Record<string, unknown> {
    id: number
    organisation_name: string | null
    amount_sen: number
    bank_reference: string | null
    status: string
    reject_reason: string | null
    review_note: string | null
    requested_by_name: string | null
    reviewed_at: string | null
    receipt_url: string | null
    receipt_name: string | null
    receipt_in_v2: boolean
    created_at: string
}

const api = useApi()
const upload = useUpload()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('operator.credit.write'))

const companies = ref<Company[]>([])
const loadingCompanies = ref(false)
async function loadCompanies() {
    loadingCompanies.value = true
    try {
        companies.value = (await api.get<{ data: Company[] }>('/operator-portal/credit')).data
    } catch {
        companies.value = []
    } finally {
        loadingCompanies.value = false
    }
}

const search = ref('')
const status = ref<string | undefined>(undefined)
const requests = useApiList<Request>({ search, path: '/operator-portal/credit/top-up-requests', query: () => ({ status: status.value }) })
onMounted(() => {
    loadCompanies()
    requests.load()
})
watch(status, () => requests.load())

const rm = (sen: number | null | undefined) => (sen === null || sen === undefined ? '-' : `RM ${formatSen(sen)}`)

// ---------------------------------------------------------------- request a top-up
const open = ref(false)
const form = reactive({ company: undefined as number | undefined, amount: '', reference: '' })
const file = ref<File | null>(null)
const progress = ref<number | null>(null)
const saving = ref(false)
const formError = ref<string | null>(null)
const fieldErrors = ref<Record<string, string>>({})
const companyItems = computed(() => companies.value
    .filter((c) => c.has_wallet)
    .map((c) => ({ label: `${c.name}${c.terminal ? ` · ${c.terminal}` : ''}`, value: c.bus_company })))
const MAX_MB = 10

function start(company?: Company) {
    form.company = company?.bus_company ?? (companyItems.value.length === 1 ? companyItems.value[0]!.value : undefined)
    form.amount = ''
    form.reference = ''
    file.value = null
    progress.value = null
    formError.value = null
    fieldErrors.value = {}
    open.value = true
}
function pickFile(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0] ?? null
    fieldErrors.value = { ...fieldErrors.value, receipt: '' }
    if (f && f.size > MAX_MB * 1024 * 1024) {
        fieldErrors.value = { ...fieldErrors.value, receipt: `The slip must be ${MAX_MB} MB or smaller` }
        file.value = null
        return
    }
    file.value = f
}
async function save() {
    if (!form.company || !form.amount || !file.value) return
    saving.value = true
    formError.value = null
    fieldErrors.value = {}
    const body = new FormData()
    body.append('bus_company', String(form.company))
    body.append('amount', form.amount)
    if (form.reference.trim()) body.append('bank_reference', form.reference.trim())
    body.append('receipt', file.value)
    try {
        await upload.post('/operator-portal/credit/top-up-requests', body, (pct) => { progress.value = pct })
        toast.add({ title: `Top-up of RM ${Number(form.amount).toFixed(2)} sent`, description: 'The terminal will check the slip and add the credit.', color: 'success' })
        open.value = false
        await Promise.all([loadCompanies(), requests.load()])
    } catch (e) {
        const p = toProblem(e)
        const errors = (p as { errors?: Record<string, string[]> } | null)?.errors
        if (errors) fieldErrors.value = Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, v[0] ?? '']))
        formError.value = errors ? null : (p?.detail ?? p?.title ?? 'The top-up request could not be sent.')
    } finally {
        saving.value = false
        progress.value = null
    }
}

const columns: TableColumn<Request>[] = [
    { accessorKey: 'created_at', header: 'Requested at', cell: ({ row }) => formatDateTime(row.original.created_at) },
    { accessorKey: 'organisation_name', header: 'Company', cell: ({ row }) => row.original.organisation_name ?? '-' },
    { accessorKey: 'amount_sen', header: 'Amount (RM)', cell: ({ row }) => formatSen(row.original.amount_sen) },
    { accessorKey: 'bank_reference', header: 'Reference', cell: ({ row }) => row.original.bank_reference ?? '-' },
    {
        id: 'receipt',
        header: 'Receipt',
        cell: ({ row }) => (row.original.receipt_url
            ? h('a', { href: row.original.receipt_url, target: '_blank', rel: 'noopener', class: 'text-primary hover:underline' }, 'View')
            : h('span', { class: 'text-gray-500' }, row.original.receipt_in_v2 ? 'In v2' : '-')),
    },
    { accessorKey: 'requested_by_name', header: 'Requested by', cell: ({ row }) => row.original.requested_by_name ?? '-' },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => h(resolveComponent('OpsStatusCell'), { status: row.original.status }) },
    {
        id: 'note',
        header: 'Note',
        cell: ({ row }) => row.original.reject_reason ?? row.original.review_note ?? '-',
    },
]
</script>

<template>
    <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)">
        <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div>
                <h3 class="text-base font-medium text-gray-800 dark:text-white/90">Credit balance</h3>
                <p class="text-sm text-gray-500">Your credit at each terminal. Bus entries are paid from it.</p>
            </div>
            <UButton v-if="canWrite && companyItems.length" label="Request top-up" icon="i-bx-plus" @click="start()" />
        </div>
        <div class="grid gap-4 border-t border-gray-100 p-5 sm:grid-cols-2 lg:grid-cols-3 dark:border-gray-800">
            <AppFetching v-if="loadingCompanies && !companies.length" />
            <p v-else-if="!companies.length" class="text-sm text-gray-500">No bus company is linked to your account.</p>
            <div v-for="c in companies" :key="c.bus_company" class="rounded-lg border border-(--ops-border) p-4">
                <p class="text-sm font-medium text-gray-800 dark:text-white/90">{{ c.name }}</p>
                <p class="text-xs text-gray-500">{{ c.terminal ?? '-' }} · {{ c.operator_code }}</p>
                <p class="mt-3 text-2xl font-semibold" :class="(c.balance_sen ?? 0) < 0 ? 'text-error' : 'text-gray-800 dark:text-white/90'">
                    {{ c.has_wallet ? rm(c.balance_sen) : 'No credit account' }}
                </p>
                <p v-if="c.pending_count" class="mt-1 text-xs text-warning">
                    {{ c.pending_count }} top-up{{ c.pending_count > 1 ? 's' : '' }} waiting for approval ({{ rm(c.pending_sen) }})
                </p>
                <UButton v-if="canWrite && c.has_wallet" label="Top up" icon="i-bx-plus" size="xs" variant="soft" class="mt-3" @click="start(c)" />
            </div>
        </div>
    </div>

    <OpsListPage
        v-model:search="search"
        title="Top-up requests"
        subject="top-up requests"
        :rows="requests.rows.value"
        :columns="columns"
        :loading="requests.pending.value"
        :pagination="requests.pagination.value"
        :can-export="false"
        note="Search by bank reference."
        @page="requests.load"
    >
        <template #actions>
            <USelect
                v-model="status"
                :items="[{ label: 'All', value: undefined }, { label: 'Pending', value: 'pending' }, { label: 'Approved', value: 'approved' }, { label: 'Rejected', value: 'rejected' }]"
                placeholder="All"
                class="w-36"
            />
        </template>
    </OpsListPage>

    <UModal :open="open" title="Request top-up" description="Transfer the amount to the terminal's bank account first, then attach the bank slip." @update:open="(v: boolean) => { if (!saving) open = v }">
        <template #body>
            <form class="space-y-4" @submit.prevent="save">
                <UAlert v-if="formError" color="error" variant="soft" icon="i-bx-alert-circle" :description="formError" />
                <UFormField label="Company and terminal" required :error="fieldErrors.bus_company || undefined">
                    <USelect v-model="form.company" :items="companyItems" placeholder="Choose" class="w-full" />
                </UFormField>
                <UFormField label="Amount transferred (RM)" required :error="fieldErrors.amount || undefined">
                    <UInput v-model="form.amount" type="number" min="1" step="0.01" placeholder="0.00" class="w-full" />
                </UFormField>
                <UFormField label="Bank reference" :error="fieldErrors.bank_reference || undefined">
                    <UInput v-model="form.reference" maxlength="80" placeholder="Reference on the bank slip" class="w-full" />
                </UFormField>
                <UFormField label="Bank slip" required :hint="`Photo or PDF, up to ${MAX_MB} MB`" :error="fieldErrors.receipt || undefined">
                    <label class="flex cursor-pointer items-center gap-3 rounded-md border border-default bg-default px-3 py-2 hover:bg-elevated/50">
                        <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" class="hidden" @change="pickFile">
                        <span class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-inverted"><UIcon name="i-bx-file" class="size-4" />{{ file ? 'Change file' : 'Choose file' }}</span>
                        <span class="truncate text-sm" :class="file ? 'text-highlighted' : 'text-muted'">{{ file?.name ?? 'No file chosen' }}</span>
                    </label>
                </UFormField>
                <UProgress v-if="progress !== null" :model-value="progress" />
                <div class="flex justify-end gap-2">
                    <UButton label="Cancel" color="neutral" variant="ghost" :disabled="saving" @click="open = false" />
                    <UButton type="submit" label="Send request" icon="i-bx-send" :loading="saving" :disabled="!form.company || !form.amount || !file" />
                </div>
            </form>
        </template>
    </UModal>
</template>
