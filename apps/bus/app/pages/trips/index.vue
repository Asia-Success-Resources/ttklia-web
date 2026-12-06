<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'

// Trips, as ttklia-v2's admin/bus/trips index (Trip $indexFields, trips/index-table-body, trips/index-filter):
// ID, Route ID, Zone, Operator, Date, Time, Plate Number, Bus Type, Trip No, Platform, Available Seats, Status, Actions.
// Every trip is listed, disabled ones too, with its status: "Disabled" is a cancelled trip or one still to run with its
// sale closed (API `display_status`); a trip with zones is "Partial" when some of them are disabled, "Disabled" only
// when all are (user, 5 Dec 2026). A parent trip with sub trips shows "N zones" (green: none disabled, yellow: some,
// red: all) and its ID arrow opens the legs underneath, each with its own status (API `legs`).
// Rows and status badges are colour coded by status (legend above the table). The status is read only: it comes from
// the operator through its system provider, so staff cannot change it here (user, 3 Dec 2026).
// Filter: "Future only", a switch (default on; user, 4 Dec 2026: inside the Filter panel): on = the next 48 hours,
// off = the last 48 hours (the API pulls 48 hours at most, user 3 Dec 2026); a Date filter shows that day instead. Trips (default parent trips only), System Provider,
// Date, Operator, Zone, Status.
// GET /api/ops/w/{workspace}/bus/trips (ttklia-api). Permission: bus.trips.read (doc 27). Times in Malaysia time.
useHead({ title: 'Trips' })

interface Row extends Record<string, unknown> {
    id: number
    uuid: string
    route_id: number
    zone: string | null
    destination: string | null
    sub_trips: number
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
    /** Set on the rows shown under an opened parent. */
    _leg?: boolean
    _parentId?: number
}

const { resolveTo } = useOpsShell()
const options = useBusOptions()
const statusOf = (r: Row) => r.display_status ?? r.status

const opened = ref(new Set<number>())
function toggle(id: number) {
    const s = new Set(opened.value)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    opened.value = s
}

// v2's pill colour: red when every leg is disabled, yellow when some are, green otherwise.
function zonesColor(r: Row): 'error' | 'warning' | 'success' {
    const legs = r.legs ?? []
    const off = legs.filter((l) => statusOf(l) === 'disabled').length
    return legs.length && off === legs.length ? 'error' : off > 0 ? 'warning' : 'success'
}

// Colour coding: the row takes a tint of its status colour (tripStatusColor), the badge the full colour.
const ROW_TINT: Record<string, string> = {
    success: 'bg-success/5', warning: 'bg-warning/15', info: 'bg-info/10', error: 'bg-error/10', neutral: 'bg-elevated',
}
const LEGEND = [
    { label: 'On Time', status: 'scheduled' }, { label: 'Delayed', status: 'delayed' }, { label: 'Boarding / Departing', status: 'boarding' },
    { label: 'Departed', status: 'departed' }, { label: 'Partial', status: 'partial' }, { label: 'Disabled', status: 'disabled' },
]

function statusCell(r: Row) {
    const s = statusOf(r)
    return h(resolveComponent('UBadge'), { label: tripStatusLabels[s] ?? s, variant: 'solid', color: tripStatusColor(s), class: 'min-w-20 justify-center' })
}

const columns: TableColumn<Row>[] = [
    {
        accessorKey: 'id',
        header: 'Trip ID',
        cell: ({ row }) => {
            const r = row.original
            const parent = !r._leg && (r.legs?.length ?? 0) > 0
            const icon = h(resolveComponent('UIcon'), {
                name: 'i-bx-caret-right',
                class: ['size-4 text-gray-500 transition-transform', opened.value.has(r.id) ? 'rotate-90' : ''],
            })
            return parent
                ? h('button', { type: 'button', class: 'inline-flex items-center gap-1.5 select-none', 'aria-expanded': opened.value.has(r.id), onClick: () => toggle(r.id) }, [icon, String(r.id)])
                : h('span', { class: 'inline-flex items-center gap-1.5' }, [h('span', { class: 'inline-block w-4' }), String(r.id)])
        },
    },
    // { accessorKey: 'route_id', header: 'Route ID' },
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
    { id: 'status', header: 'Status', cell: ({ row }) => statusCell(row.original) },
    {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: resolveTo(`/trips/${row.original.uuid}`), 'aria-label': 'View', title: 'View', class: 'text-gray-500 hover:text-primary' },
            () => h(resolveComponent('UIcon'), { name: 'i-bx-eye', class: 'size-5' })),
    },
]

const filters = computed<OpsListFilter[]>(() => [
    { key: 'future', label: 'Future only', type: 'switch', defaultOn: true, description: 'On: the next 48 hours · Off: the last 48 hours' },
    { key: 'parent_only', label: 'Trips', items: [{ label: 'Show Parent Trips Only', value: '1' }, { label: 'All', value: '0' }], emptyLabel: 'Show Parent Trips Only' },
    { key: 'system_provider_id', label: 'System Provider', items: options.systemProviders.value },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'company_id', label: 'Operator', items: options.operators.value },
    { key: 'zone_id', label: 'Zone', items: options.zones.value },
    { key: 'status', label: 'Status', items: [...tripStatusChoices, { label: 'Partial', value: 'partial' }, { label: 'Departed', value: 'departed' }] },
])
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({
    search,
    path: '/bus/trips',
    workspaceScoped: true,
    // v2 defaults: future trips only, parent trips only.
    query: () => ({ direction: 'departure', parent_only: '1', ...chosen(filterValues.value), future: filterValues.value.future ?? '1' }),
})

// The table's rows: each parent, then (when opened) its legs (v2: the parent's own zone, then the sub trips).
const tableRows = computed<Row[]>(() => list.rows.value.flatMap((r) =>
    opened.value.has(r.id) && r.legs?.length ? [r, ...r.legs.map((l) => ({ ...l, _leg: true, _parentId: r.id }))] : [r]))
const tableMeta = { class: { tr: (row: { original: Row }) => ROW_TINT[tripStatusColor(statusOf(row.original))] ?? '' } }


onMounted(() => {
    list.load()
    options.load('operators', 'zones', 'systemProviders')
})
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
        <template #table>
            <div class="flex flex-wrap items-center gap-2 px-5 py-3 text-xs text-muted">
                <span>Status:</span>
                <UBadge v-for="l in LEGEND" :key="l.status" :label="l.label" :color="tripStatusColor(l.status)" variant="solid" size="sm" />
                <span class="ml-auto">Set by the operator's system provider</span>
            </div>
            <UTable :data="tableRows" :columns="columns" :loading="list.pending.value" :meta="tableMeta" empty="There are no trips found." />
        </template>
    </OpsListPage>
</template>
