<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Drop-off (user, 17 Dec 2026: "Every entry bus will be deducted RM10 regardless trips existed or not. Exception only
// when bus operator declare for drop off only"; then: "If the bus has dropoff and pickup, it will charge once if entered
// twice. Charge for the first time to make them pay if they decide not to enter again"). Since 18 Dec 2026 a declaration
// is a plate + arrival time that stands every day until deleted ("remove the date for daily declaration. Apply only time
// of arrival and the bus plate number. Buffer is 30 mins around the set time"): when the bus's paid entry is within 30
// minutes of the arrival time, its next entry that day is free (pickup), once a day. Express buses only (user, 17 Dec
// 2026: "the dropoff rule works on express bus only, not excursion bus (non express)"). The 17-18 Dec one-day
// declarations (with a date) are listed under History, read-only.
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
    entry_date: string | null
    arrival_time: string | null
    exchange_plate_no: string | null
    exchange_date: string | null
    remarks: string | null
    status: 'active' | 'history'
    used_today: boolean
    used_at: string | null
    declared_by: string | null
    created_at: string | null
}
interface Options {
    companies: { id: number; name: string | null; terminal: string | null; organisation_id: number }[]
    buses: { plate_no: string; organisation_id: number }[]
    buffer_minutes: number
}

const api = useApi()
const toast = useToast()
const { slug } = useWorkspace()
const base = props.scope === 'operator' ? '/operator-portal/drop-offs' : '/bus/drop-offs'
const url = (p = '') => (props.scope === 'operator' ? `${base}${p}` : api.workspacePath(slug.value ?? '', `${base}${p}`))

const search = ref('')
const status = ref<string>('active')
const list = useApiList<Row>({ search, path: base, workspaceScoped: props.scope === 'staff', query: () => ({ status: status.value || undefined }) })
watch(status, () => list.load())
const options = ref<Options>({ companies: [], buses: [], buffer_minutes: 30 })
async function loadOptions() {
    try {
        options.value = (await api.get<{ data: Options }>(url('/options'))).data
    } catch {
        options.value = { companies: [], buses: [], buffer_minutes: 30 }
    }
}
onMounted(() => {
    list.load()
    loadOptions()
})

const dmy = (ymd: string | null) => (ymd ? ymd.split('-').reverse().join('/') : '-')
const when = (iso: string | null) => (iso ? formatDateTime(iso) : '-')
const statusItems = [
    { label: 'Daily declarations', value: 'active' },
    { label: 'History (one-day, 17-18/12)', value: 'history' },
]

// ---------------------------------------------------------------- form
const open = ref(false)
const editing = ref<Row | null>(null)
const saving = ref(false)
const formError = ref<string | null>(null)
const fieldErrors = ref<Record<string, string>>({})
// Exchange bus (user, 18 Dec 2026: "add exchange bus number for arrival only for a single day"): a bus coming instead on
// one day; the gate treats it as the declared bus that day (operator's credit, express charge, drop-off rule).
const form = reactive({ company: undefined as number | undefined, plate: '', arrival: '', exchangePlate: '', exchangeDate: '', remarks: '' })
const todayKl = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
const maxExchangeDate = () => {
    const d = new Date(`${todayKl()}T00:00:00`)
    d.setDate(d.getDate() + 7)
    return d.toLocaleDateString('en-CA')
}
const companyItems = computed(() => options.value.companies.map((c) => ({ label: `${c.name ?? '-'}${c.terminal ? ` · ${c.terminal}` : ''}`, value: c.id })))
const plateItems = computed(() => {
    const org = options.value.companies.find((c) => c.id === form.company)?.organisation_id
    return options.value.buses.filter((b) => org === undefined || b.organisation_id === org).map((b) => b.plate_no)
})
const normalised = computed(() => form.plate.toUpperCase().replace(/[^A-Z0-9]/g, ''))

function start(row: Row | null) {
    editing.value = row
    formError.value = null
    fieldErrors.value = {}
    form.company = row?.company_id ?? (options.value.companies.length === 1 ? options.value.companies[0]!.id : undefined)
    form.plate = row?.plate_no ?? ''
    form.arrival = row?.arrival_time ?? ''
    form.exchangePlate = row?.exchange_plate_no ?? ''
    form.exchangeDate = row?.exchange_date ?? ''
    form.remarks = row?.remarks ?? ''
    open.value = true
}
async function save() {
    saving.value = true
    formError.value = null
    fieldErrors.value = {}
    const exchange = form.exchangePlate.toUpperCase().replace(/[^A-Z0-9]/g, '')
    const body = {
        bus_company: form.company, plate_no: normalised.value, arrival_time: form.arrival || null,
        exchange_plate_no: exchange || null, exchange_date: exchange ? (form.exchangeDate || null) : null,
        remarks: form.remarks.trim() || null,
    }
    try {
        if (editing.value) await api.patch(url(`/${editing.value.uuid}`), body)
        else await api.post(url(), body)
        toast.add({ title: `${normalised.value} declared for drop-off daily at ${form.arrival}`, color: 'success' })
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
    if (!window.confirm(`Delete the daily drop-off for ${row.plate_no}? From then on every entry of this bus is charged.`)) return
    try {
        await api.del(url(`/${row.uuid}`))
        toast.add({ title: `Drop-off for ${row.plate_no} deleted`, color: 'success' })
        await list.load(list.pagination.value?.current_page ?? 1)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to delete', color: 'error' })
    }
}

const columns = computed<TableColumn<Row>[]>(() => [
    ...(status.value === 'history' ? [{ accessorKey: 'entry_date', header: 'Day', cell: ({ row }: { row: { original: Row } }) => dmy(row.original.entry_date) }] : []),
    // Expected arrival, Malaysia time (user, 17/12/2026: "Add arrival time for dropoff also").
    { accessorKey: 'arrival_time', header: 'Arrival', cell: ({ row }) => row.original.arrival_time ?? '-' },
    { accessorKey: 'plate_no', header: 'Bus', cell: ({ row }) => h('span', { class: 'font-mono font-semibold' }, row.original.plate_no) },
    { accessorKey: 'company', header: 'Company', cell: ({ row }) => row.original.company ?? '-' },
    { accessorKey: 'terminal', header: 'Terminal', cell: ({ row }) => row.original.terminal ?? '-' },
    {
        accessorKey: 'exchange_plate_no',
        header: 'Exchange bus (one day)',
        cell: ({ row }) => (row.original.exchange_plate_no
            ? h('span', [h('span', { class: 'font-mono font-semibold' }, row.original.exchange_plate_no), ` on ${dmy(row.original.exchange_date)}`])
            : '-'),
    },
    { accessorKey: 'remarks', header: 'Remarks', cell: ({ row }) => row.original.remarks ?? '-' },
    {
        accessorKey: 'used_today',
        header: 'Today',
        cell: ({ row }) => (row.original.status === 'history'
            ? h(resolveComponent('UBadge'), { label: row.original.used_at ? 'Second entry free' : 'Not used', color: 'neutral', variant: 'soft' })
            : h(resolveComponent('UBadge'), { label: row.original.used_today ? 'Free entry used' : 'Waiting', color: row.original.used_today ? 'success' : 'warning', variant: 'soft' })),
    },
    { accessorKey: 'used_at', header: 'Last free entry', cell: ({ row }) => when(row.original.used_at) },
    { accessorKey: 'declared_by', header: 'Declared by', cell: ({ row }) => `${row.original.declared_by ?? '-'} · ${when(row.original.created_at)}` },
    {
        id: 'actions',
        header: '',
        cell: ({ row }) => (props.canWrite && row.original.status === 'active'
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
        :note="`Every bus entry is charged from the operator's credit (RM10 express, RM15 excursion). A declared express bus that enters within ${options.buffer_minutes} minutes of its arrival time pays that entry and comes back in free once that day to pick up. The declaration repeats every day until deleted.`"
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
        <OpsFormField label="Arrival time" required :error="fieldErrors.arrival_time">
            <UInput v-model="form.arrival" type="time" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Exchange bus plate (one day, optional)" :error="fieldErrors.exchange_plate_no">
            <UInput v-model="form.exchangePlate" maxlength="20" placeholder="A bus coming instead" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Exchange day" :required="!!form.exchangePlate" :error="fieldErrors.exchange_date">
            <UInput v-model="form.exchangeDate" type="date" :min="todayKl()" :max="maxExchangeDate()" :disabled="!form.exchangePlate" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Remarks" :error="fieldErrors.remarks" full>
            <UInput v-model="form.remarks" maxlength="255" placeholder="e.g. Dropping passengers from KLIA" class="w-full" />
        </OpsFormField>
        <p class="text-xs text-dimmed sm:col-span-2">Express buses only. Applies every day until deleted. The bus pays RM10 on its drop-off entry, which must be within {{ options.buffer_minutes }} minutes of the arrival time. Its next entry that day (pickup) is free. Any entry after that pays RM10. On the exchange day, the exchange bus takes the declared bus's place: its arrival is charged to your credit at RM10, registered or not.</p>
    </OpsFormModal>
</template>
