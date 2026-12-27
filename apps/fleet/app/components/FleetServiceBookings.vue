<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import { h } from 'vue'

// Van seats and self-drive rentals (`fleet_bookings` with service van_seat or rental, doc 19): a plain list of the
// bookings, newest pickup first, with their guest, times, places, status and total. Selling them comes with the public
// web and apps (doc 30 P9); staff see and open them here. GET /fleet/bookings?service=…
const props = defineProps<{ title: string; service: 'van_seat' | 'rental'; subject: string }>()

interface Row extends Record<string, unknown> {
    uuid: string
    reference: string
    pickup_at: string
    return_at: string | null
    guest_name: string | null
    guest_phone: string | null
    from_text: string
    to_text: string | null
    pax_count: number
    vehicle_class: string
    status: string
    total_sen: number
    created_at: string
    passengers?: { seq: number; name: string; id_no: string | null; phone: string | null }[]
}

const search = ref('')
const status = ref<string | undefined>(undefined)
const list = useApiList<Row>({ search, path: '/fleet/bookings', workspaceScoped: true, query: () => ({ service: props.service, status: status.value }) })
onMounted(() => list.load())
watch(status, () => list.load())

const myt = (iso: string | null, part: 'date' | 'time' | 'both' = 'both') => {
    if (!iso) return '—'
    const d = new Date(iso)
    const date = d.toLocaleDateString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: '2-digit', year: 'numeric' })
    const time = d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' })
    return part === 'date' ? date : part === 'time' ? time : `${date} ${time}`
}
const lines = (row: Row, pick: (p: NonNullable<Row['passengers']>[number]) => string | null) =>
    h('div', { class: 'whitespace-pre-line' }, (row.passengers ?? []).map((p) => pick(p) || '—').join('\n') || '—')

// Van seats: every field of the public booking form (fleet.ttklia.com/book), one line per passenger.
const seatColumns: TableColumn<Row>[] = [
    { accessorKey: 'reference', header: 'Booking' },
    { id: 'date', header: 'Booking Date', cell: ({ row }) => myt(row.original.pickup_at, 'date') },
    { id: 'pickup', header: 'Pickup Point', cell: ({ row }) => row.original.from_text || '—' },
    { id: 'times', header: 'Departure / Return', cell: ({ row }) => `${myt(row.original.pickup_at, 'time')} / ${myt(row.original.return_at, 'time')}` },
    { id: 'names', header: 'Name', cell: ({ row }) => lines(row.original, (p) => p.name) },
    { id: 'ids', header: 'Genting Card / IC No', cell: ({ row }) => lines(row.original, (p) => p.id_no) },
    { id: 'phone', header: 'Contact No', cell: ({ row }) => row.original.guest_phone || '—' },
    { accessorKey: 'pax_count', header: 'Pax' },
    { accessorKey: 'status', header: 'Status' },
    { id: 'booked', header: 'Booked At', cell: ({ row }) => myt(row.original.created_at) },
]

const columns: TableColumn<Row>[] = props.service === 'van_seat' ? seatColumns : [
    { accessorKey: 'reference', header: 'Booking' },
    { accessorKey: 'pickup_at', header: 'From' },
    { accessorKey: 'return_at', header: 'Until' },
    { id: 'guest', header: 'Guest', cell: ({ row }) => [row.original.guest_name, row.original.guest_phone].filter(Boolean).join(' · ') || '—' },
    { id: 'where', header: 'Where', cell: ({ row }) => [row.original.from_text, row.original.to_text].filter(Boolean).join(' → ') || '—' },
    { accessorKey: 'vehicle_class', header: 'Vehicle' },
    { accessorKey: 'total_sen', header: 'Total', cell: ({ row }) => formatSen(row.original.total_sen) },
    { accessorKey: 'status', header: 'Status' },
]
</script>

<template>
    <OpsListPage
        v-model:search="search"
        :title="props.title"
        :subject="props.subject"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :can-export="false"
        :note="props.service === 'van_seat' ? 'Bookings from the public form fleet.ttklia.com/book; each joins its GGM daily van trip.' : 'These are sold on the public web and apps; selling them there is still to come (doc 30 P9).'"
        @page="list.load"
    >
        <template #actions>
            <USelect v-model="status" :items="[{ label: 'All statuses', value: undefined }, { label: 'Confirmed', value: 'confirmed' }, { label: 'Completed', value: 'completed' }, { label: 'Cancelled', value: 'cancelled' }]" placeholder="All statuses" class="w-40" />
        </template>
    </OpsListPage>
</template>
