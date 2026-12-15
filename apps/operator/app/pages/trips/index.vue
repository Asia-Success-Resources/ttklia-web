<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Trips, as ttklia-v2's bus operator portal (bo.ttklia.com) listed them: the terminal's trip list (bus app Trips: ID,
// Zone, Operator, Date, Time, Plate Number, Bus Type, Trip No, Platform, Available Seats, Status, View) on the
// operator's own trips only; trips disabled as a whole are left out (v2 visibleToOperator). A parent trip with zones
// opens its legs under the ID arrow. Filters as v2: Future only (next / last 48 hours), Trips (parent only), Date,
// Operator (own companies), Status. Export to Excel: a date range, as v2 TripController@export (ID, Trip No, Date,
// Time, Zone, Operator, Plate Number, Status; each parent then its zones).
// GET /api/operator-portal/trips (ttklia-api). Permission: operator.trips.read. Times in Malaysia time.
useHead({ title: 'Trips' })

interface Row extends Record<string, unknown> {
    id: number
    uuid: string
    zone: string | null
    destination: string | null
    company: string | null
    departs_at: string | null
    plate_no: string | null
    bus_type: string | null
    trip_no: string | null
    platform: string | null
    available_seats: number | null
    status: string
    display_status?: string
    legs?: Row[]
    _leg?: boolean
}
interface Company { bus_company: number; name: string; terminal: string | null }

const api = useApi()
const toast = useToast()
const statusOf = (r: Row) => r.display_status ?? r.status

const opened = ref(new Set<number>())
function toggle(id: number) {
    const s = new Set(opened.value)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    opened.value = s
}
function zonesColor(r: Row): 'error' | 'warning' | 'success' {
    const legs = r.legs ?? []
    const off = legs.filter((l) => statusOf(l) === 'disabled').length
    return legs.length && off === legs.length ? 'error' : off > 0 ? 'warning' : 'success'
}
const ROW_TINT: Record<string, string> = {
    success: 'bg-success/5', warning: 'bg-warning/15', info: 'bg-info/10', error: 'bg-error/10', neutral: 'bg-elevated',
}
const LEGEND = [
    { label: 'On Time', status: 'scheduled' }, { label: 'Delayed', status: 'delayed' }, { label: 'Boarding / Departing', status: 'boarding' },
    { label: 'Departed', status: 'departed' }, { label: 'Partial', status: 'partial' }, { label: 'Disabled', status: 'disabled' },
]
const badge = (s: string) => h(resolveComponent('UBadge'), { label: tripStatusLabels[s] ?? s, variant: 'solid', color: tripStatusColor(s), class: 'min-w-20 justify-center rounded-full' })

const columns: TableColumn<Row>[] = [
    {
        accessorKey: 'id',
        header: 'Trip ID',
        cell: ({ row }) => {
            const r = row.original
            const parent = !r._leg && (r.legs?.length ?? 0) > 0
            const icon = h(resolveComponent('UIcon'), { name: 'i-bx-caret-right', class: ['size-4 text-gray-500 transition-transform', opened.value.has(r.id) ? 'rotate-90' : ''] })
            return parent
                ? h('button', { type: 'button', class: 'inline-flex items-center gap-1.5 select-none', 'aria-expanded': opened.value.has(r.id), onClick: () => toggle(r.id) }, [icon, String(r.id)])
                : h('span', { class: 'inline-flex items-center gap-1.5' }, [h('span', { class: 'inline-block w-4' }), String(r.id)])
        },
    },
    {
        accessorKey: 'zone',
        header: 'Zone',
        cell: ({ row }) => !row.original._leg && (row.original.legs?.length ?? 0) > 0
            ? h(resolveComponent('UBadge'), { label: `${row.original.legs!.length} zones`, variant: 'soft', color: zonesColor(row.original) })
            : row.original.zone ?? row.original.destination ?? '-',
    },
    { accessorKey: 'company', header: 'Operator', cell: ({ row }) => row.original.company ?? '-' },
    { id: 'date', header: 'Date', cell: ({ row }) => klTime(row.original.departs_at, { day: '2-digit', month: '2-digit', year: 'numeric' }) },
    { id: 'time', header: 'Time', cell: ({ row }) => klTime(row.original.departs_at, { hour: '2-digit', minute: '2-digit' }) },
    { accessorKey: 'plate_no', header: 'Plate Number', cell: ({ row }) => row.original.plate_no ?? '-' },
    { accessorKey: 'bus_type', header: 'Bus Type', cell: ({ row }) => row.original.bus_type ?? '-' },
    { accessorKey: 'trip_no', header: 'Trip No', cell: ({ row }) => row.original.trip_no ?? '-' },
    { accessorKey: 'platform', header: 'Platform', cell: ({ row }) => row.original.platform ?? '-' },
    { accessorKey: 'available_seats', header: 'Available Seats', cell: ({ row }) => row.original.available_seats ?? '-' },
    { id: 'status', header: 'Status', cell: ({ row }) => badge(statusOf(row.original)) },
    {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: `/trips/${row.original.uuid}`, 'aria-label': 'View', title: 'View', class: 'text-gray-500 hover:text-primary' },
            () => h(resolveComponent('UIcon'), { name: 'i-bx-eye', class: 'size-5' })),
    },
]

// The operator's own companies (one per terminal), for the Operator filter and the export.
const companies = ref<Company[]>([])
onMounted(async () => {
    try {
        const res = await api.get<{ data: Company[] }>('/operator-portal/credit')
        companies.value = Array.isArray(res?.data) ? res.data : []
    } catch {
        companies.value = []
    }
})
const companyItems = computed(() => companies.value.map((c) => ({ label: `${c.name}${c.terminal ? ` · ${c.terminal}` : ''}`, value: String(c.bus_company) })))

const filters = computed(() => [
    { key: 'future', label: 'Future only', type: 'switch' as const, defaultOn: true, description: 'On: the next 48 hours · Off: the last 48 hours' },
    { key: 'parent_only', label: 'Trips', items: [{ label: 'Show Parent Trips Only', value: '1' }, { label: 'All', value: '0' }], emptyLabel: 'Show Parent Trips Only' },
    { key: 'date', label: 'Date', type: 'date' as const },
    ...(companyItems.value.length > 1 ? [{ key: 'company_id', label: 'Operator', items: companyItems.value }] : []),
    { key: 'status', label: 'Status', items: [...tripStatusChoices.filter((c) => c.value !== 'disabled'), { label: 'Partial', value: 'partial' }, { label: 'Departed', value: 'departed' }] },
])
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({
    search,
    path: '/operator-portal/trips',
    query: () => ({ parent_only: '1', ...chosen(filterValues.value), future: filterValues.value.future ?? '1' }),
})
const tableRows = computed<Row[]>(() => list.rows.value.flatMap((r) =>
    opened.value.has(r.id) && r.legs?.length ? [r, ...r.legs.map((l) => ({ ...l, _leg: true }))] : [r]))
const tableMeta = { class: { tr: (row: { original: Row }) => ROW_TINT[tripStatusColor(statusOf(row.original))] ?? '' } }
onMounted(() => list.load())

// ---------------------------------------------------------------- Excel export (v2 TripController@export)
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
const exportForm = reactive({ open: false, start: today, end: today, busy: false, error: '' })
async function runExport() {
    if (!exportForm.start || !exportForm.end || exportForm.end < exportForm.start) {
        exportForm.error = 'Choose a start date and an end date on or after it.'
        return
    }
    exportForm.busy = true
    exportForm.error = ''
    try {
        const rows: Row[] = []
        for (let page = 1; page <= 200; page++) {
            const res = await api.get<{ data: Row[]; meta?: { last_page: number } }>('/operator-portal/trips', {
                from: exportForm.start, to: exportForm.end, parent_only: '1', page, limit: 100,
                ...(filterValues.value.company_id ? { company_id: filterValues.value.company_id } : {}),
            })
            for (const r of res?.data ?? []) rows.push(...(r.legs?.length ? r.legs : [r]))
            if (!res?.meta || page >= res.meta.last_page) break
        }
        const date = (iso: string | null) => klTime(iso, { day: '2-digit', month: '2-digit', year: 'numeric' })
        const time = (iso: string | null) => klTime(iso, { hour: '2-digit', minute: '2-digit' })
        downloadXlsx(exportForm.start === exportForm.end ? `trips-${exportForm.start}.xlsx` : `trips-${exportForm.start}-to-${exportForm.end}.xlsx`, [{
            name: 'Trips',
            widths: [10, 16, 12, 8, 28, 30, 14, 12],
            rows: [
                ['ID', 'Trip No', 'Date', 'Time', 'Zone', 'Operator', 'Plate Number', 'Status'].map((v) => ({ v, s: 'header' as const })),
                ...rows.map((r) => [r.id, r.trip_no ?? '', date(r.departs_at), time(r.departs_at), r.zone ?? r.destination ?? '', r.company ?? '', r.plate_no ?? '', tripStatusLabels[statusOf(r)] ?? statusOf(r)]),
            ],
        }])
        exportForm.open = false
        toast.add({ title: `${rows.length} trips exported`, color: 'success' })
    } catch (e) {
        exportForm.error = toProblem(e)?.detail ?? 'Unable to export the trips.'
    } finally {
        exportForm.busy = false
    }
}
</script>

<template>
    <OpsListPage
        v-model:search="search"
        v-model:filter-values="filterValues"
        title="Trips"
        subject="trip"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :filters="filters"
        @filter="opened = new Set(); list.load()"
        @page="opened = new Set(); list.load($event)"
    >
        <template #actions>
            <UButton label="Export Excel" icon="i-bx-download" color="neutral" variant="outline" @click="exportForm.open = true; exportForm.error = ''" />
        </template>
        <template #table>
            <div class="flex flex-wrap items-center gap-2 px-5 py-3 text-xs text-muted">
                <span>Status:</span>
                <UBadge v-for="l in LEGEND" :key="l.status" :label="l.label" :color="tripStatusColor(l.status)" variant="solid" size="sm" class="rounded-full" />
                <span class="ml-auto">Set by your system provider</span>
            </div>
            <UTable :data="tableRows" :columns="columns" :loading="list.pending.value" :meta="tableMeta" empty="There are no trips found.">
                <template v-if="list.pending.value" #empty><AppFetching /></template>
            </UTable>
        </template>
    </OpsListPage>

    <OpsFormModal v-model:open="exportForm.open" title="Export Trips" :saving="exportForm.busy" :error="exportForm.error" submit-label="Export" @submit="runExport">
        <OpsFormField label="Start date" required><UInput v-model="exportForm.start" type="date" class="w-full" /></OpsFormField>
        <OpsFormField label="End date" required><UInput v-model="exportForm.end" type="date" class="w-full" /></OpsFormField>
    </OpsFormModal>
</template>
