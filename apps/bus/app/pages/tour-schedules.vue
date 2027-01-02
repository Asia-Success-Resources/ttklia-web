<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Tour schedules, as ttklia-v2's admin/bus/tour-schedules (TourSchedule $indexFields / $createFields; user, 4 Dec 2026):
// Tour, Date, Time, Origin, Destination, Adult Fare, Return Adult Fare, Total / Available Seats, Return Leg, Active.
// Filters Tour, Origin, Destination, Trip Leg, Status, Date From / To; without dates the list starts today, soonest
// first. Blank fares use the package's, then the tour's. Add / Edit / Duplicate (seats free again) / Delete.
// GET/POST/PATCH/DELETE /api/ops/w/{workspace}/tour-schedules, POST …/{id}/duplicate (ttklia-api).
// Permission: bus.tour_schedules.read / write / delete.
useHead({ title: 'Tour Schedules' })

interface Row extends Record<string, unknown> {
    id: number
    tour_id: number
    tour_package_id: number | null
    tour_name: string
    package_name: string | null
    origin: string | null
    destination: string | null
    date: string
    time: string | null
    adult_price_rm: number | null
    child_price_rm: number | null
    senior_price_rm: number | null
    return_adult_price_rm: number | null
    return_child_price_rm: number | null
    return_senior_price_rm: number | null
    effective_adult_price_rm: number | null
    total_seats: number
    available_seats: number
    is_return_leg: boolean
    is_active: boolean
}

const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const toast = useToast()
const { can } = useMe()
const route = useRoute()
const canWrite = computed(() => can('bus.tour_schedules.write'))
const canDelete = computed(() => can('bus.tour_schedules.delete'))

const tours = useApiAll<{ id: number; name: string }>({ path: '/tours', workspaceScoped: true })
const tourItems = computed(() => tours.rows.value.map((t) => ({ label: t.name, value: String(t.id) })))
const places = ref<{ origins: string[]; destinations: string[] }>({ origins: [], destinations: [] })
const asItems = (xs: string[]) => xs.map((x) => ({ label: x, value: x }))
const filters = computed<OpsListFilter[]>(() => [
    { key: 'tour_id', label: 'Tour', items: tourItems.value },
    { key: 'origin', label: 'Origin', items: asItems(places.value.origins) },
    { key: 'destination', label: 'Destination', items: asItems(places.value.destinations) },
    { key: 'is_return_leg', label: 'Trip Leg', items: [{ label: 'Outbound', value: '0' }, { label: 'Return Leg', value: '1' }] },
    { key: 'is_active', label: 'Status', items: [{ label: 'Active', value: '1' }, { label: 'Inactive', value: '0' }] },
    { key: 'date_from', label: 'Date From', type: 'date' },
    { key: 'date_to', label: 'Date To', type: 'date' },
])
const q = (k: string) => (route.query[k] ? String(route.query[k]) : undefined)
const filterValues = ref<Record<string, string | undefined>>({ tour_id: q('tour_id'), tour_package_id: q('tour_package_id') })
const search = ref('')
const list = useApiList<Row>({ search, path: '/tour-schedules', workspaceScoped: true, query: () => chosen(filterValues.value) })
async function loadPlaces() {
    try { places.value = (await api.get<{ data: typeof places.value }>(path('/tour-schedules/places'))).data } catch { /* filters stay empty */ }
}
onMounted(() => { list.load(); tours.load(); loadPlaces() })
// From the tour's page: `?edit={id}` opens that departure, `?add=1` a new one of the tour.
onMounted(async () => {
    if (!canWrite.value) return
    if (route.query.add) return open()
    if (!route.query.edit) return
    try {
        open((await api.get<{ data: Row }>(path(`/tour-schedules/${Number(route.query.edit)}`))).data)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to open this schedule', color: 'error' })
    }
})
const reload = () => list.load(list.pagination.value?.current_page ?? 1)

// The chosen tour's packages, for the form.
const packages = ref<{ label: string; value: string }[]>([])
async function loadPackages(tourId: string) {
    packages.value = []
    if (!tourId) return
    try {
        const res = await api.get<{ data: { id: number; name: string }[] }>(path('/tour-packages'), { tour_id: tourId, limit: 100 })
        packages.value = res.data.map((p) => ({ label: p.name, value: String(p.id) }))
    } catch { /* no packages offered */ }
}

const FARES = ['adult_price_rm', 'child_price_rm', 'senior_price_rm', 'return_adult_price_rm', 'return_child_price_rm', 'return_senior_price_rm'] as const
const fareLabels: Record<(typeof FARES)[number], string> = {
    adult_price_rm: 'Adult Price (RM)', child_price_rm: 'Child Price (RM)', senior_price_rm: 'Senior Price (RM)',
    return_adult_price_rm: 'Return Adult Price (round trip total)', return_child_price_rm: 'Return Child Price (round trip total)',
    return_senior_price_rm: 'Return Senior Price (round trip total)',
}
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const blank = () => ({
    tour_id: '', tour_package_id: '0', origin: '', destination: '', date: '', time: '', adult_price_rm: '', child_price_rm: '',
    senior_price_rm: '', return_adult_price_rm: '', return_child_price_rm: '', return_senior_price_rm: '', total_seats: '',
    available_seats: '', is_return_leg: false, is_active: true, repeat_until: '',
})
const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(blank)
function open(row?: Row) {
    editing.value = row ?? null
    if (!tours.rows.value.length) tours.load()
    const data = row
        ? Object.fromEntries(Object.keys(blank()).map((k) => [k, typeof blank()[k as keyof ReturnType<typeof blank>] === 'boolean' ? row[k] : str(row[k])])) as ReturnType<typeof blank>
        : { ...blank(), tour_id: filterValues.value.tour_id ?? '', tour_package_id: filterValues.value.tour_package_id ?? '0' }
    if (!data.tour_package_id) data.tour_package_id = '0'
    show(data)
    loadPackages(data.tour_id)
}
watch(() => form.data.tour_id, (id, old) => {
    if (!form.open || id === old) return
    if (old) form.data.tour_package_id = '0'
    loadPackages(id)
})
// New departures start with every seat free.
watch(() => form.data.total_seats, (n, old) => {
    if (!editing.value && form.data.available_seats === old) form.data.available_seats = n
})
async function save() {
    const d = form.data
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v]))
    body.tour_id = d.tour_id ? Number(d.tour_id) : null
    body.tour_package_id = Number(d.tour_package_id) || null
    if (editing.value || !body.repeat_until) delete body.repeat_until
    const ok = await submit(() => (editing.value ? api.patch(path(`/tour-schedules/${editing.value.id}`), body) : api.post(path('/tour-schedules'), body)))
    if (ok) {
        toast.add({ title: editing.value ? 'Schedule saved' : 'Schedule added', color: 'success' })
        await reload()
        loadPlaces()
    }
}

// Duplicate (v2): a copy with every seat free, on the same or another day.
const dup = reactive({ open: false, row: null as Row | null, date: '', busy: false })
async function duplicate() {
    if (!dup.row || dup.busy) return
    dup.busy = true
    try {
        await api.post(path(`/tour-schedules/${dup.row.id}/duplicate`), dup.date ? { date: dup.date } : {})
        toast.add({ title: 'Schedule duplicated', color: 'success' })
        dup.open = false
        await reload()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to duplicate', color: 'error' })
    } finally {
        dup.busy = false
    }
}

const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: `Delete ${row.tour_name} on ${formatDate(row.date)}`,
    message: 'The departure stops selling. Orders already made keep their details.',
    done: 'Schedule deleted',
    run: async () => { await api.del(path(`/tour-schedules/${row.id}`)); await reload() },
})

const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'tour_name', header: 'Tour', cell: ({ row }) => row.original.package_name ? `${row.original.tour_name} · ${row.original.package_name}` : row.original.tour_name },
    { accessorKey: 'date', header: 'Date', cell: ({ row }) => formatDate(row.original.date) },
    { accessorKey: 'time', header: 'Time', cell: ({ row }) => row.original.time ?? '—' },
    { accessorKey: 'origin', header: 'Origin', cell: ({ row }) => row.original.origin ?? '—' },
    { accessorKey: 'destination', header: 'Destination', cell: ({ row }) => row.original.destination ?? '—' },
    { accessorKey: 'effective_adult_price_rm', header: 'Adult Fare', cell: ({ row }) => formatRm(row.original.effective_adult_price_rm) },
    { accessorKey: 'return_adult_price_rm', header: 'Return Adult Fare', cell: ({ row }) => formatRm(row.original.return_adult_price_rm) },
    { accessorKey: 'total_seats', header: 'Total Seats' },
    { accessorKey: 'available_seats', header: 'Available Seats' },
    { accessorKey: 'is_return_leg', header: 'Return Leg', cell: ({ row }) => (row.original.is_return_leg ? 'Yes' : 'No') },
    { accessorKey: 'is_active', header: 'Active', cell: ({ row }) => h(resolveComponent('UBadge'), { label: row.original.is_active ? 'Active' : 'Inactive', color: row.original.is_active ? 'success' : 'neutral', variant: 'soft' }) },
    actionsColumn<Row>((row) => [
        ...(canWrite.value ? [
            { label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) },
            { label: 'Duplicate', icon: 'i-bx-copy', onSelect: () => Object.assign(dup, { open: true, row, date: row.date }) },
        ] : []),
        ...(canDelete.value ? [{ label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askDelete(row) }] : []),
    ]),
])
const yesNo = [{ label: 'Yes', value: true }, { label: 'No', value: false }]
const activeItems = [{ label: 'Active', value: true }, { label: 'Inactive', value: false }]
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Tour Schedules"
        subject="tour schedules"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :filters="filters"
        :can-export="false"
        note="Without a date range the list starts today."
        @page="list.load"
        @filter="list.load()"
    >
        <template #actions>
            <UButton v-if="canWrite" label="Add Schedule" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>

    <OpsFormModal v-model:open="form.open" :title="editing ? 'Edit Schedule' : 'Add Schedule'" :saving="form.saving" :error="form.error" submit-label="Save" wide @submit="save">
        <OpsFormField label="Tour" required :error="fieldError('tour_id')"><USelect v-model="form.data.tour_id" :items="tourItems" :loading="tours.pending.value" placeholder="Choose the tour" class="w-full" /></OpsFormField>
        <OpsFormField label="Package" :error="fieldError('tour_package_id')">
            <USelect v-model="form.data.tour_package_id" :items="[{ label: 'All packages', value: '0' }, ...packages]" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Origin" :error="fieldError('origin')"><UInput v-model="form.data.origin" maxlength="120" class="w-full" /></OpsFormField>
        <OpsFormField label="Destination" :error="fieldError('destination')"><UInput v-model="form.data.destination" maxlength="120" class="w-full" /></OpsFormField>
        <OpsFormField label="Date" required :error="fieldError('date')"><AppDateInput v-model="form.data.date" class="w-full" /></OpsFormField>
        <OpsFormField v-if="!editing" label="Repeat Daily Until (blank: this date only)" :error="fieldError('repeat_until')"><AppDateInput v-model="form.data.repeat_until" clearable class="w-full" /></OpsFormField>
        <OpsFormField label="Time" :error="fieldError('time')"><UInput v-model="form.data.time" type="time" class="w-full" /></OpsFormField>
        <OpsFormField v-for="p in FARES" :key="p" :label="fareLabels[p]" :error="fieldError(p)">
            <UInput v-model="form.data[p]" inputmode="decimal" placeholder="Blank = the package or tour price" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Total Seats" required :error="fieldError('total_seats')"><UInput v-model="form.data.total_seats" type="number" min="0" class="w-full" /></OpsFormField>
        <OpsFormField label="Available Seats" required :error="fieldError('available_seats')"><UInput v-model="form.data.available_seats" type="number" min="0" class="w-full" /></OpsFormField>
        <p class="text-xs text-gray-500 sm:col-span-2 dark:text-gray-400">Routes of a tour leaving the same origin at the same date and time are one bus: they share its seats.</p>
        <OpsFormField label="Return Leg Only" :error="fieldError('is_return_leg')"><USelect v-model="form.data.is_return_leg" :items="yesNo" class="w-full" /></OpsFormField>
        <OpsFormField label="Status" :error="fieldError('is_active')"><USelect v-model="form.data.is_active" :items="activeItems" class="w-full" /></OpsFormField>
    </OpsFormModal>

    <OpsModal v-model:open="dup.open" title="Duplicate Schedule" confirm-label="Duplicate" @confirm="duplicate">
        <p class="mb-3 text-sm">A copy of {{ dup.row?.tour_name }} {{ dup.row?.time ?? '' }} with every seat free again.</p>
        <OpsFormField label="Date"><AppDateInput v-model="dup.date" clearable class="w-full" /></OpsFormField>
    </OpsModal>
    <OpsDeleteModal :action="del" />
</template>
