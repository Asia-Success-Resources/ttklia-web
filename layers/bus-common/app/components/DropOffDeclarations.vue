<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Drop-off (user, 17 Dec 2026: "Every entry bus will be deducted RM10 regardless trips existed or not. Exception only
// when bus operator declare for drop off only"; then: "If the bus has dropoff and pickup, it will charge once if entered
// twice. Charge for the first time to make them pay if they decide not to enter again"). A bus declared here for a day
// pays RM10 on its first entry that day and comes back in free once (pickup); a bus not declared pays every entry.
// Express buses only (user, 17 Dec 2026: "the dropoff rule works on express bus only, not excursion bus (non express)").
// A declaration can be changed or deleted until the bus uses it.
// Operator portal: /api/operator-portal/drop-offs (operator.drop_offs.read / write). Bus app (terminal staff):
// /api/ops/w/{workspace}/bus/drop-offs (bus.manual_entries.read / write). Same rows and form for both.
const props = defineProps<{ scope: 'operator' | 'staff'; canWrite: boolean }>()

interface Row extends Record<string, unknown> {
    uuid: string
    plate_no: string
    registered: boolean
    company_id: number
    company: string | null
    terminal: string | null
    entry_date: string
    arrival_time: string | null
    remarks: string | null
    status: 'pending' | 'used' | 'expired'
    used_at: string | null
    declared_by: string | null
    created_at: string | null
}
interface Options {
    companies: { id: number; name: string | null; terminal: string | null; organisation_id: number }[]
    buses: { plate_no: string; organisation_id: number }[]
    days_ahead: number
}

const api = useApi()
const toast = useToast()
const { slug } = useWorkspace()
const base = props.scope === 'operator' ? '/operator-portal/drop-offs' : '/bus/drop-offs'
const url = (p = '') => (props.scope === 'operator' ? `${base}${p}` : api.workspacePath(slug.value ?? '', `${base}${p}`))

const search = ref('')
const status = ref<string>('pending')
const list = useApiList<Row>({ search, path: base, workspaceScoped: props.scope === 'staff', query: () => ({ status: status.value || undefined }) })
watch(status, () => list.load())
const options = ref<Options>({ companies: [], buses: [], days_ahead: 7 })
async function loadOptions() {
    try {
        options.value = (await api.get<{ data: Options }>(url('/options'))).data
    } catch {
        options.value = { companies: [], buses: [], days_ahead: 7 }
    }
}
onMounted(() => {
    list.load()
    loadOptions()
})

const KL = 'Asia/Kuala_Lumpur'
const todayKl = () => new Date().toLocaleDateString('en-CA', { timeZone: KL })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const when = (iso: string | null) => (iso ? formatDateTime(iso) : '-')
const statusItems = [
    { label: 'Waiting', value: 'pending' },
    { label: 'Second entry free', value: 'used' },
    { label: 'No second entry (past)', value: 'expired' },
]
const statusTone: Record<Row['status'], 'warning' | 'success' | 'neutral'> = { pending: 'warning', used: 'success', expired: 'neutral' }
const statusLabel: Record<Row['status'], string> = { pending: 'Waiting', used: 'Second entry free', expired: 'No second entry' }

// ---------------------------------------------------------------- form
const open = ref(false)
const editing = ref<Row | null>(null)
const saving = ref(false)
const formError = ref<string | null>(null)
const fieldErrors = ref<Record<string, string>>({})
const form = reactive({ company: undefined as number | undefined, plate: '', date: todayKl(), arrival: '', remarks: '' })
const companyItems = computed(() => options.value.companies.map((c) => ({ label: `${c.name ?? '-'}${c.terminal ? ` · ${c.terminal}` : ''}`, value: c.id })))
const plateItems = computed(() => {
    const org = options.value.companies.find((c) => c.id === form.company)?.organisation_id
    return options.value.buses.filter((b) => org === undefined || b.organisation_id === org).map((b) => b.plate_no)
})
const normalised = computed(() => form.plate.toUpperCase().replace(/[^A-Z0-9]/g, ''))
const maxDate = computed(() => {
    const d = new Date(`${todayKl()}T00:00:00`)
    d.setDate(d.getDate() + options.value.days_ahead)
    return d.toLocaleDateString('en-CA')
})

function start(row: Row | null) {
    editing.value = row
    formError.value = null
    fieldErrors.value = {}
    form.company = row?.company_id ?? (options.value.companies.length === 1 ? options.value.companies[0]!.id : undefined)
    form.plate = row?.plate_no ?? ''
    form.date = row?.entry_date ?? todayKl()
    form.arrival = row?.arrival_time ?? ''
    form.remarks = row?.remarks ?? ''
    open.value = true
}
async function save() {
    saving.value = true
    formError.value = null
    fieldErrors.value = {}
    const body = { bus_company: form.company, plate_no: normalised.value, entry_date: form.date, arrival_time: form.arrival || null, remarks: form.remarks.trim() || null }
    try {
        if (editing.value) await api.patch(url(`/${editing.value.uuid}`), body)
        else await api.post(url(), body)
        toast.add({ title: `${normalised.value} declared drop-off only for ${dmy(form.date)} at ${form.arrival}`, color: 'success' })
        open.value = false
        await list.load(list.pagination.value?.current_page ?? 1)
    } catch (e) {
        const p = toProblem(e)
        fieldErrors.value = Object.fromEntries(Object.entries(p?.errors ?? {}).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)]))
        formError.value = Object.keys(fieldErrors.value).length ? null : (p?.detail ?? p?.title ?? 'The drop-off could not be saved.')
    } finally {
        saving.value = false
    }
}
async function remove(row: Row) {
    if (!window.confirm(`Delete the drop-off for ${row.plate_no} on ${dmy(row.entry_date)}? Its second entry that day will then be charged RM10.`)) return
    try {
        await api.del(url(`/${row.uuid}`))
        toast.add({ title: `Drop-off for ${row.plate_no} deleted`, color: 'success' })
        await list.load(list.pagination.value?.current_page ?? 1)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to delete', color: 'error' })
    }
}

const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'entry_date', header: 'Day', cell: ({ row }) => dmy(row.original.entry_date) },
    // Expected arrival, Malaysia time (user, 17/12/2026: "Add arrival time for dropoff also").
    { accessorKey: 'arrival_time', header: 'Arrival', cell: ({ row }) => row.original.arrival_time ?? '-' },
    { accessorKey: 'plate_no', header: 'Bus', cell: ({ row }) => h('span', { class: 'font-mono font-semibold' }, row.original.plate_no) },
    { accessorKey: 'company', header: 'Company', cell: ({ row }) => row.original.company ?? '-' },
    { accessorKey: 'terminal', header: 'Terminal', cell: ({ row }) => row.original.terminal ?? '-' },
    { accessorKey: 'remarks', header: 'Remarks', cell: ({ row }) => row.original.remarks ?? '-' },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), { label: statusLabel[row.original.status], color: statusTone[row.original.status], variant: 'soft' }),
    },
    { accessorKey: 'used_at', header: 'Second entry', cell: ({ row }) => when(row.original.used_at) },
    { accessorKey: 'declared_by', header: 'Declared by', cell: ({ row }) => `${row.original.declared_by ?? '-'} · ${when(row.original.created_at)}` },
    {
        id: 'actions',
        header: '',
        cell: ({ row }) => (props.canWrite && row.original.status === 'pending'
            ? h('div', { class: 'flex justify-end gap-1' }, [
                h(resolveComponent('UButton'), { icon: 'i-bx-edit', size: 'xs', color: 'neutral', variant: 'ghost', 'aria-label': 'Edit', onClick: () => start(row.original) }),
                h(resolveComponent('UButton'), { icon: 'i-bx-trash', size: 'xs', color: 'error', variant: 'ghost', 'aria-label': 'Delete', onClick: () => remove(row.original) }),
            ])
            : null),
    },
])
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Drop-off Declaration"
        subject="drop-offs"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :export-all="list.loadAll"
        :details="false"
        note="Every bus entry takes RM10 from the operator's credit, with or without a trip. An express bus declared for drop-off pays RM10 on its first entry that day and comes back in free once to pick up. Non-express (excursion) buses pay every entry."
        @page="list.load"
    >
        <template #actions>
            <USelect v-model="status" :items="statusItems" class="w-44" />
            <UButton v-if="props.canWrite" label="Declare drop-off" icon="i-bx-plus" @click="start(null)" />
        </template>
    </OpsListPage>

    <OpsFormModal v-model:open="open" :title="editing ? 'Change drop-off' : 'Declare drop-off'" :saving="saving" :error="formError" submit-label="Save" @submit="save">
        <OpsFormField label="Company and terminal" required :error="fieldErrors.bus_company" full>
            <USelect v-model="form.company" :items="companyItems" placeholder="Choose" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Bus plate number" required :error="fieldErrors.plate_no">
            <UInputMenu v-model="form.plate" :items="plateItems" create-item placeholder="Pick a bus or type the plate" class="w-full" @create="(v: string) => { form.plate = v }" />
        </OpsFormField>
        <OpsFormField label="Day it comes in" required :error="fieldErrors.entry_date">
            <UInput v-model="form.date" type="date" :min="todayKl()" :max="maxDate" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Arrival time" required :error="fieldErrors.arrival_time">
            <UInput v-model="form.arrival" type="time" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Remarks" :error="fieldErrors.remarks" full>
            <UInput v-model="form.remarks" maxlength="255" placeholder="e.g. Dropping passengers from KLIA" class="w-full" />
        </OpsFormField>
        <p class="text-xs text-dimmed sm:col-span-2">Express buses only. The bus pays RM10 on its first entry that day (drop-off), so it has paid even if it does not come back. Its second entry that day (pickup) is free. Any entry after that pays RM10.</p>
    </OpsFormModal>
</template>
