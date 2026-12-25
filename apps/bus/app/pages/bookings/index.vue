<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { OpsListFilter } from '~/types/list'
import type { BookingRow } from '~/utils/bookingWorkbook'

// Bookings, as ttklia-v2's admin/bus/bookings index (Booking $indexFields and bookings/index-search):
// Code, Zone, Operator, Sold By (v2's Sold By and Kiosk merged: staff name, else kiosk), Date, Time, Seat, Pax (user, 16 Dec 2026: was No of Tickets), Passenger Type, Grand Total, Ticket Type,
// Sold At, Status. The search row: Search, Company, Zone, Kiosk, System Provider, Payment Method, Type, Passenger Type,
// Ticket Type, Status, Date, Time, then Search and Reset.
// GET /api/ops/w/{workspace}/bus/bookings (ttklia-api). Permission: bus.bookings.read (doc 27).
// The code and the Actions column open the booking page (bookings/[uuid].vue).
// Search (user, 16 Dec 2026) looks in everything on the booking: code, references, QR, contact, passengers' names and
// IC / passport numbers, trip number. Export (user, 16 Dec 2026): the list as filtered and searched, for a travel-date
// range, to Excel.
// Pending Payment (user, 25 Dec 2026): kiosk payments that failed and can still be paid at the counter, on the booking page.
// TODO(api): v2's Payment Status filter comes in a later round.
useHead({ title: 'Bookings' })

type Row = BookingRow

const options = useBusOptions()
const { resolveTo } = useOpsShell()


const columns: TableColumn<Row>[] = [
    { accessorKey: 'code', header: 'Code', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: resolveTo(`/bookings/${row.original.uuid}`), class: 'font-medium text-primary hover:underline' }, () => row.original.code) },
    { accessorKey: 'zone', header: 'Zone', cell: ({ row }) => row.original.zone ?? '-' },
    { accessorKey: 'operator', header: 'Operator', cell: ({ row }) => row.original.operator ?? '-' },
    // One "Sold By" name: the staff member for a counter sale, else the kiosk that sold it (as the booking page).
    { id: 'sold_by', header: 'Sold By', cell: ({ row }) => row.original.sold_by ?? row.original.kiosk ?? '-' },
    { id: 'date', header: 'Date', cell: ({ row }) => klTime(row.original.departs_at, { day: '2-digit', month: '2-digit', year: 'numeric' }) },
    { id: 'time', header: 'Time', cell: ({ row }) => klTime(row.original.departs_at, { hour: '2-digit', minute: '2-digit' }) },
    { accessorKey: 'seats', header: 'Seat', cell: ({ row }) => row.original.seats.join(', ') || '-' },
    { accessorKey: 'total_pax', header: 'Pax' },
    { accessorKey: 'ticket_types', header: 'Passenger Type', cell: ({ row }) => row.original.ticket_types.join(', ') || '-' },
    { accessorKey: 'total_sen', header: 'Grand Total', cell: ({ row }) => formatSen(row.original.total_sen) },
    // Ticket Type: a ticket bought here (Purchase) or one bought elsewhere and collected here (Collection), colour coded
    // (user, 9 Dec 2026: replaces the Collection Yes/No column).
    { accessorKey: 'is_collection', header: 'Ticket Type', cell: ({ row }) => h(resolveComponent('UBadge'), ticketKind(row.original.is_collection)) },
    { accessorKey: 'created_at', header: 'Sold At', cell: ({ row }) => formatDateTime(row.original.created_at) },
    {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => h(resolveComponent('UBadge'), { label: orderStatusLabel(row.original), variant: 'soft', color: orderStatusColor(row.original.status) }),
    },
]

const filters = computed<OpsListFilter[]>(() => [
    { key: 'company_id', label: 'Company', items: options.operators.value },
    { key: 'zone_id', label: 'Zone', items: options.zones.value },
    { key: 'kiosk_id', label: 'Kiosk', items: options.kiosks.value },
    { key: 'system_provider_id', label: 'System Provider', items: options.systemProviders.value },
    {
        key: 'payment_method',
        label: 'Payment Method',
        items: [
            { label: 'Cash', value: 'cash' }, { label: 'Card', value: 'card' }, { label: 'E-Wallet', value: 'wallet' },
            { label: 'Points', value: 'points' }, { label: 'Online', value: 'fiuu' }, { label: 'GHL', value: 'ghl' },
        ],
    },
    { key: 'type', label: 'Type', items: [{ label: 'Counter', value: 'counter' }, { label: 'Kiosk', value: 'kiosk' }, { label: 'Online', value: 'online' }] },
    {
        key: 'ticket_type',
        label: 'Passenger Type',
        type: 'multi',
        items: [{ label: 'Adult', value: 'adult' }, { label: 'Child', value: 'child' }, { label: 'Senior', value: 'senior' }, { label: 'OKU', value: 'oku' }],
    },
    { key: 'is_collection', label: 'Ticket Type', items: [{ label: 'Purchase', value: '0' }, { label: 'Collection', value: '1' }] },
    { key: 'status', label: 'Status', items: [{ label: 'Pending Payment', value: 'pending_payment' }, ...Object.entries(orderStatusLabels).map(([value, label]) => ({ label, value }))] },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'time', label: 'Time', type: 'time' },
])
const filterValues = ref<Record<string, string | undefined>>({})

const search = ref('')
const list = useApiList<Row>({ path: '/bus/bookings', workspaceScoped: true, query: () => ({ q: search.value || undefined, ...chosen(filterValues.value) }) })

// ---------------------------------------------------------------- Excel export
const api = useApi()
const { slug } = useWorkspace()
const toast = useToast()
const todayKl = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
const exportForm = reactive({ open: false, start: '', end: '', busy: false, done: 0, error: '' })
function openExport() {
    const day = filterValues.value.date || todayKl()
    Object.assign(exportForm, { open: true, start: day, end: day, busy: false, done: 0, error: '' })
}
async function runExport() {
    if (!exportForm.start || !exportForm.end || exportForm.end < exportForm.start) {
        exportForm.error = 'Choose a start date and an end date on or after it.'
        return
    }
    if (!slug.value) return
    const path = api.workspacePath(slug.value, '/bus/bookings')
    exportForm.busy = true
    exportForm.error = ''
    exportForm.done = 0
    try {
        // The list's search and filters, but the export's date range instead of the one-day Date filter.
        const { date: _day, ...rest } = chosen(filterValues.value)
        const query = { ...rest, q: search.value || undefined, from: exportForm.start, to: exportForm.end }
        const rows = await fetchAllBookings(api, path, query, (n) => { exportForm.done = n })
        // Summary, Purchase, Collection, Cancelled (and Pending) sheets: utils/bookingWorkbook, shared with Reports →
        // Booking Report.
        downloadXlsx(bookingFileName(exportForm.start, exportForm.end, 'xlsx'), bookingSheets(rows, exportForm.start, exportForm.end))
        exportForm.open = false
        toast.add({
            title: `${rows.length} bookings exported`,
            description: rows.length >= BOOKINGS_MAX ? `Stopped at ${BOOKINGS_MAX.toLocaleString()} rows: export a shorter date range for the rest.` : undefined,
            color: rows.length >= BOOKINGS_MAX ? 'warning' : 'success',
        })
    } catch (e) {
        exportForm.error = toProblem(e)?.detail ?? 'Unable to export the bookings.'
    } finally {
        exportForm.busy = false
    }
}

onMounted(() => {
    list.load()
    options.load('operators', 'zones', 'kiosks', 'systemProviders')
})
</script>

<template>
    <OpsListPage
        title="Bookings"
        subject="booking"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :show-to="(row) => resolveTo(`/bookings/${row.uuid}`)"
        @page="list.load"
        @export="openExport"
    >
        <template #search>
            <OpsFilterBar v-model:search="search" v-model:values="filterValues" :filters="filters" @apply="list.load()" />
        </template>
    </OpsListPage>

    <OpsFormModal v-model:open="exportForm.open" title="Export Bookings" :saving="exportForm.busy" :error="exportForm.error" submit-label="Export" @submit="runExport">
        <p class="text-sm text-muted">Travel dates. The search and filters above apply too.</p>
        <OpsFormField label="Start date" required><UInput v-model="exportForm.start" type="date" class="w-full" /></OpsFormField>
        <OpsFormField label="End date" required><UInput v-model="exportForm.end" type="date" class="w-full" /></OpsFormField>
        <p v-if="exportForm.busy" class="text-sm text-muted">Fetching… {{ exportForm.done.toLocaleString() }} bookings</p>
    </OpsFormModal>
</template>
