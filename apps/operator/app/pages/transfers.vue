<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Transfer Trip (user, 4 Dec 2026): when a different bus comes as a replacement, the operator puts its plate on the
// trip. Only the operator's own trips leaving in the next 48 hours. A plate not registered yet is added to the
// operator's buses; one registered to another company is refused (the API checks all of this).
// GET /api/operator-portal/transfers/trips, …/transfers/buses, GET/POST /api/operator-portal/transfers.
// Permission: operator.transfers.read / write (doc 27).
useHead({ title: 'Transfer Trip' })

interface Trip extends Record<string, unknown> {
    uuid: string
    trip_no: string | null
    departs_at: string | null
    company: string | null
    terminal: string | null
    destination: string | null
    status: string
    plate_no: string | null
    can_change: boolean
}
interface Change extends Record<string, unknown> {
    id: number
    changed_at: string | null
    trip_no: string | null
    departs_at: string | null
    company: string | null
    from_plate: string | null
    to_plate: string | null
    registered: boolean
    reason: string | null
    source: string
    user_name: string | null
}

const api = useApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('operator.transfers.write'))

const search = ref('')
const trips = useApiList<Trip>({ search, path: '/operator-portal/transfers/trips' })
const history = useApiList<Change>({ search: ref(''), path: '/operator-portal/transfers' })
const buses = ref<{ id: number; plate_no: string }[]>([])
async function loadBuses() {
    try {
        buses.value = (await api.get<{ data: { id: number; plate_no: string }[] }>('/operator-portal/transfers/buses')).data
    } catch {
        buses.value = []
    }
}
onMounted(() => {
    trips.load()
    history.load()
    loadBuses()
})

const KL = 'Asia/Kuala_Lumpur'
const when = (iso: string | null) => (iso
    ? new Date(iso).toLocaleString('en-GB', { timeZone: KL, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
    : '-')

// ---------------------------------------------------------------- change the bus
const editing = ref<Trip | null>(null)
const plate = ref('')
const reason = ref('')
const saving = ref(false)
const formError = ref<string | null>(null)
const normalised = computed(() => plate.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
const known = computed(() => buses.value.some((b) => b.plate_no === normalised.value))
const plateItems = computed(() => buses.value.map((b) => b.plate_no))
function open(trip: Trip) {
    editing.value = trip
    plate.value = ''
    reason.value = ''
    formError.value = null
}
async function save() {
    const trip = editing.value
    if (!trip || !normalised.value) return
    saving.value = true
    formError.value = null
    try {
        const res = await api.post<{ data: Trip & { registered: boolean } }>('/operator-portal/transfers', {
            trip_uuid: trip.uuid, plate_no: normalised.value, reason: reason.value.trim() || null,
        })
        toast.add({
            title: `Trip ${trip.trip_no ?? ''} now on ${res.data.plate_no}`,
            description: res.data.registered ? `${res.data.plate_no} was added to your buses.` : undefined,
            color: 'success',
        })
        editing.value = null
        await Promise.all([trips.load(trips.pagination.value?.current_page ?? 1), history.load(), loadBuses()])
    } catch (e) {
        const p = toProblem(e)
        formError.value = p?.detail ?? p?.title ?? 'The bus could not be changed.'
    } finally {
        saving.value = false
    }
}

const tripColumns = computed<TableColumn<Trip>[]>(() => [
    { id: 'departs', header: 'Departure', cell: ({ row }) => when(row.original.departs_at) },
    { accessorKey: 'trip_no', header: 'Trip No', cell: ({ row }) => row.original.trip_no ?? '-' },
    { accessorKey: 'destination', header: 'Destination', cell: ({ row }) => row.original.destination ?? '-' },
    { accessorKey: 'terminal', header: 'Terminal', cell: ({ row }) => row.original.terminal ?? '-' },
    { accessorKey: 'company', header: 'Company', cell: ({ row }) => row.original.company ?? '-' },
    {
        accessorKey: 'plate_no',
        header: 'Bus',
        cell: ({ row }) => h('span', { class: 'font-mono font-semibold' }, row.original.plate_no ?? 'Not set'),
    },
    {
        id: 'actions',
        header: '',
        cell: ({ row }) => (canWrite.value && row.original.can_change
            ? h(resolveComponent('UButton'), { label: 'Change bus', icon: 'i-bx-arrow-right-left', size: 'xs', variant: 'soft', onClick: () => open(row.original) })
            : null),
    },
])
const historyColumns: TableColumn<Change>[] = [
    { id: 'changed', header: 'Changed', cell: ({ row }) => when(row.original.changed_at) },
    { id: 'trip', header: 'Trip', cell: ({ row }) => `${row.original.trip_no ?? '-'} · ${when(row.original.departs_at)}` },
    { accessorKey: 'company', header: 'Company', cell: ({ row }) => row.original.company ?? '-' },
    {
        id: 'bus',
        header: 'Bus',
        cell: ({ row }) => h('span', { class: 'font-mono' }, `${row.original.from_plate ?? 'Not set'} → ${row.original.to_plate ?? '-'}`),
    },
    { accessorKey: 'reason', header: 'Reason', cell: ({ row }) => row.original.reason ?? '-' },
    {
        id: 'by',
        header: 'By',
        cell: ({ row }) => `${row.original.user_name ?? '-'}${row.original.source === 'staff' ? ' (terminal)' : ''}`,
    },
]
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Transfer Trip"
        subject="trips leaving in the next 48 hours"
        :rows="trips.rows.value"
        :columns="tripColumns"
        :loading="trips.pending.value"
        :pagination="trips.pagination.value"
        :can-export="false"
        note="A replacement bus can be put on a trip leaving in the next 48 hours. Search by trip number."
        @page="trips.load"
    />

    <div class="mt-6 rounded-xl border border-(--ops-border) bg-(--ops-card)">
        <div class="px-5 py-4">
            <h3 class="text-base font-medium text-gray-800 dark:text-white/90">Bus changes</h3>
            <p class="text-sm text-gray-500">Every replacement bus put on your trips, newest first.</p>
        </div>
        <div class="border-t border-gray-100 dark:border-gray-800">
            <UTable :data="history.rows.value" :columns="historyColumns" :loading="history.pending.value" empty="No bus changes yet.">
                <template v-if="history.pending.value" #empty><AppFetching /></template>
            </UTable>
        </div>
        <OpsPagination v-if="history.pagination.value && history.pagination.value.total > 0" :meta="history.pagination.value" :loading="history.pending.value" @page="history.load" />
    </div>

    <UModal :open="!!editing" title="Change bus" :description="editing ? `Trip ${editing.trip_no ?? ''} · ${when(editing.departs_at)} · ${editing.destination ?? ''}` : ''" @update:open="(v: boolean) => { if (!v) editing = null }">
        <template #body>
            <form class="space-y-4" @submit.prevent="save">
                <UAlert v-if="formError" color="error" variant="soft" icon="i-bx-alert-circle" :description="formError" />
                <div class="text-sm">
                    <span class="text-gray-500">Bus on the trip now:</span>
                    <span class="ml-1 font-mono font-semibold">{{ editing?.plate_no ?? 'Not set' }}</span>
                </div>
                <UFormField label="Plate number of the bus that came" required>
                    <UInputMenu
                        v-model="plate"
                        :items="plateItems"
                        create-item
                        placeholder="Pick one of your buses or type the plate"
                        class="w-full"
                        @create="(v: string) => { plate = v }"
                    />
                </UFormField>
                <p v-if="normalised && !known" class="text-xs text-warning">{{ normalised }} is not one of your buses yet: it will be added to your buses.</p>
                <UFormField label="Reason">
                    <UInput v-model="reason" maxlength="255" placeholder="e.g. Breakdown, servicing" class="w-full" />
                </UFormField>
                <div class="flex justify-end gap-2">
                    <UButton label="Cancel" color="neutral" variant="ghost" @click="editing = null" />
                    <UButton type="submit" label="Change bus" icon="i-bx-arrow-right-left" :loading="saving" :disabled="!normalised" />
                </div>
            </form>
        </template>
    </UModal>
</template>
