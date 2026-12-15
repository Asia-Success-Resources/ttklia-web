<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { Waybill } from '../../../../../layers/bus-common/app/components/WaybillPrint.vue'

// View Trip, as ttklia-v2's admin/bus/trips/show (TripForm.vue): Details and Logs tabs. Details: the Information card
// (Trip No, Destination, Operator, Date, Departure Time, Plate Number, Bus Type, Platform, Driver, Status, Platform
// Charges and their payment status), then the trip's actions; on the right the waybill as it will print, with
// Print Waybill. A sub trip shares its parent's seats, so as in v2 it links to that trip for the waybill. A parent trip
// also lists its destination legs with their status. Disabled trips (sale closed or cancelled) show as "Disabled".
// GET /api/ops/w/{workspace}/bus/trips/{uuid} (with `logs`, `legs`, `parent_uuid`); POST …/waybill (?preview=1 for the
// on-screen copy, not logged as a print); actions POST …/delay, …/boarding, …/departed, PATCH …/bus and …/status need
// bus.trips.write. Permission: bus.trips.read (doc 27). Times are shown in Malaysia time.
useHead({ title: 'View Trip' })

interface Passenger { uuid: string; seat_no: string | null; kind: string; ticket_type: string; passenger_name: string | null; status: string }
interface TripLog { type: 'booking' | 'collection' | 'cancelled' | 'audit'; description: string; actor: string; actor_type: 'user' | 'system'; at: string | null }
interface Leg { uuid: string; id: number; zone: string | null; destination: string | null; status: string; display_status?: string; available_seats: number | null }
interface Trip {
    uuid: string
    id: number
    trip_no: string | null
    company: string | null
    zone: string | null
    destination: string | null
    route_code: string | null
    bus_type: string | null
    departs_at: string | null
    estimated_departure_at: string | null
    departed_at: string | null
    delay_reason: string | null
    plate_no: string | null
    platform: string | null
    capacity: number | null
    sold_seats: number
    available_seats: number | null
    status: string
    display_status?: string
    remarks: string | null
    crew_names: string[] | null
    platform_charge_sen: number | null
    platform_charge_status: string | null
    parent_uuid: string | null
    legs: Leg[]
    logs: TripLog[]
    passengers: Passenger[]
}

const route = useRoute()
const uuid = computed(() => String(route.params.id ?? ''))
const api = useApi()
const { slug } = useWorkspace()
const { can } = useMe()
const { resolveTo } = useOpsShell()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

const trip = ref<Trip | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
const toast = useToast()
const tab = ref('details')
const tabs = [{ label: 'Details', value: 'details', icon: 'i-bx-info-circle' }, { label: 'Logs', value: 'logs', icon: 'i-bx-history' }]
// Popups in the fleet-management style (useFormModal / OpsFormModal).
const { form: delay, fieldError: delayError, show: showDelay, submit: submitDelay } = useFormModal(() => ({ minutes: null as number | null, reason: '' }))
const { form: bus, fieldError: busError, show: showBus, submit: submitBus } = useFormModal(() => ({ plate_no: '' }))

const time = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }) : null
const status = computed(() => trip.value?.display_status ?? trip.value?.status ?? '')
const closed = computed(() => ['departed', 'cleared', 'cancelled'].includes(trip.value?.status ?? ''))
const canWrite = computed(() => can('bus.trips.write'))
// Imported crew names carry v2's placeholders ("-", "-Not Assigned-", "[]").
const driver = computed(() => (trip.value?.crew_names ?? []).filter((n) => n && n.trim() !== '[]' && n.replace(/[-\s]/g, '') !== '' && !/not assigned/i.test(n)).join(', ') || null)
const chargeLabel: Record<string, string> = { not_due: 'Not Due', unpaid: 'Unpaid', paid: 'Paid', pay_at_terminal: 'Pay at Terminal', season_pass: 'Season Pass', skip_charge: 'No Charge' }

const fields = computed(() => {
    const t = trip.value
    if (!t) return []
    return [
        { label: 'Trip No', value: t.trip_no },
        { label: 'Destination', value: t.zone ?? t.destination },
        { label: 'Operator', value: t.company },
        { label: 'Date', value: klTime(t.departs_at, { day: '2-digit', month: '2-digit', year: 'numeric' }) },
        { label: 'Departure Time', value: klTime(t.departs_at, { hour: '2-digit', minute: '2-digit' }) },
        ...(t.estimated_departure_at ? [{ label: 'Estimated Departure', value: time(t.estimated_departure_at) }] : []),
        ...(t.delay_reason ? [{ label: 'Delay Reason', value: t.delay_reason }] : []),
        ...(t.departed_at ? [{ label: 'Departed', value: time(t.departed_at) }] : []),
        { label: 'Plate Number', value: t.plate_no },
        { label: 'Bus Type', value: t.bus_type },
        { label: 'Platform', value: t.platform },
        { label: 'Driver', value: driver.value },
        { label: 'Seats Sold', value: `${t.sold_seats} / ${t.capacity ?? '-'}` },
        { label: 'Platform Charges', value: t.platform_charge_sen !== null ? `RM ${(t.platform_charge_sen / 100).toFixed(2)}` : 'RM 0.00' },
        { label: 'Platform Charges Payment Status', value: chargeLabel[t.platform_charge_status ?? ''] ?? t.platform_charge_status },
        ...(t.remarks ? [{ label: 'Remarks', value: t.remarks }] : []),
    ]
})

const passengerColumns: TableColumn<Passenger>[] = [
    { accessorKey: 'seat_no', header: 'Seat', cell: ({ row }) => row.original.seat_no ?? '-' },
    { accessorKey: 'passenger_name', header: 'Passenger', cell: ({ row }) => row.original.passenger_name ?? '-' },
    { accessorKey: 'ticket_type', header: 'Type' },
    { accessorKey: 'kind', header: 'Sale / collection' },
    { accessorKey: 'status', header: 'Status' },
]

// v2's log icons and badges per type.
const logStyle: Record<string, { icon: string; color: 'success' | 'secondary' | 'error' | 'info' | 'neutral'; label: string }> = {
    booking: { icon: 'i-bx-receipt', color: 'success', label: 'Booking' },
    collection: { icon: 'i-bx-receipt', color: 'secondary', label: 'Collection' },
    cancelled: { icon: 'i-bx-x-circle', color: 'error', label: 'Cancelled' },
    audit: { icon: 'i-bx-edit', color: 'info', label: 'System' },
}
const logTime = (iso: string | null) => iso
    ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })
    : '-'
const logPage = ref(1)
const LOGS_PER_PAGE = 15
const pagedLogs = computed(() => (trip.value?.logs ?? []).slice((logPage.value - 1) * LOGS_PER_PAGE, logPage.value * LOGS_PER_PAGE))

function problemText(e: unknown, fallback: string): string {
    const problem = toProblem(e)
    return problem?.detail ?? problem?.title ?? fallback
}

// The waybill beside the details, as v2 shows it (parent trips only; a sub trip's seats are on its parent).
const preview = ref<Waybill | null>(null)
async function loadPreview() {
    preview.value = null
    if (!trip.value || trip.value.parent_uuid) return
    try {
        const res = await api.post<{ data: Waybill }>(path(`/bus/trips/${uuid.value}/waybill?preview=1`), {})
        preview.value = res?.data ?? null
    } catch {
        preview.value = null
    }
}

async function load() {
    error.value = null
    try {
        const res = await api.get<{ data: Trip }>(path(`/bus/trips/${uuid.value}`))
        trip.value = res?.data ?? null
        loadPreview()
    } catch (e) {
        error.value = problemText(e, 'Unable to load the trip.')
    }
}
onMounted(load)
watch(uuid, () => { logPage.value = 1; load() })

async function saveDelay() {
    if (await submitDelay((d) => api.post(path(`/bus/trips/${uuid.value}/delay`), { minutes: Number(d.minutes), reason: d.reason }))) {
        toast.add({ title: 'Delay saved', color: 'success' })
        await load()
    }
}
async function saveBus() {
    if (await submitBus((d) => api.patch(path(`/bus/trips/${uuid.value}/bus`), d))) {
        toast.add({ title: `Bus changed to ${bus.data.plate_no.toUpperCase()}`, color: 'success' })
        await load()
    }
}

// Print Waybill, as v2: fetched fresh each time (the API logs every print), then the browser prints it.
const waybill = ref<Waybill | null>(null)
const printingWaybill = ref(false)
async function printWaybill() {
    printingWaybill.value = true
    try {
        const res = await api.post<{ data: Waybill }>(path(`/bus/trips/${uuid.value}/waybill`), {})
        waybill.value = res?.data ?? null
        if (!waybill.value) return
        preview.value = waybill.value
        await nextTick()
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
        window.print()
    } catch (e) {
        toast.add({ title: 'Unable to print the waybill', description: problemText(e, 'Please try again.'), color: 'error' })
    } finally {
        printingWaybill.value = false
        // Gone after printing, so a later boarding-pass print on another page is not hidden behind it.
        setTimeout(() => { waybill.value = null }, 1000)
    }
}

async function act(method: 'post' | 'patch', action: string, body: Record<string, unknown> = {}) {
    busy.value = true
    error.value = null
    try {
        await api[method](path(`/bus/trips/${uuid.value}/${action}`), body)
        await load()
    } catch (e) {
        error.value = problemText(e, 'Unable to update the trip.')
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <div>
        <OpsBreadcrumb title="View Trip" />
        <UAlert v-if="error" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" class="mb-4" />

        <div class="rounded-2xl border border-(--ops-border) bg-(--ops-card) p-6">
            <UTabs v-model="tab" :items="tabs" variant="link" :content="false" class="mb-6" />

            <!-- Details -->
            <div v-show="tab === 'details'" class="grid grid-cols-1 gap-6 md:grid-cols-12">
                <div class="space-y-6 md:col-span-7">
                    <div class="rounded-xl border border-(--ops-border) p-6">
                        <h3 class="mb-4 text-lg font-semibold text-highlighted">Information</h3>
                        <dl v-if="trip" class="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                            <template v-for="f in fields" :key="f.label">
                                <dt class="text-muted">{{ f.label }}</dt>
                                <dd class="font-medium text-highlighted">{{ f.value ?? '-' }}</dd>
                            </template>
                            <dt class="text-muted">Status</dt>
                            <dd><UBadge :label="tripStatusLabels[status] ?? status" :color="tripStatusColor(status)" variant="soft" class="rounded-full" /></dd>
                        </dl>
                        <USkeleton v-else class="h-64 w-full" />
                    </div>

                    <div v-if="trip && canWrite && !closed" class="rounded-xl border border-(--ops-border) p-6">
                        <h4 class="mb-4 text-lg font-semibold text-highlighted">Trip Actions</h4>
                        <div class="flex flex-wrap gap-2">
                            <UButton v-if="status === 'disabled'" label="Enable (On Time)" icon="i-bx-check" color="success" variant="soft" :loading="busy" @click="act('patch', 'status', { status: 'scheduled' })" />
                            <UButton v-else label="Disable" icon="i-bx-x-circle" color="error" variant="soft" :loading="busy" @click="act('patch', 'status', { status: 'disabled' })" />
                            <UButton label="Delay" icon="i-bx-clock" color="warning" variant="soft" @click="showDelay()" />
                            <UButton label="Change Bus" icon="i-bx-bus" color="neutral" variant="soft" @click="showBus()" />
                            <UButton label="Start Boarding" icon="i-bx-arrow-in-right-square-half" color="primary" variant="soft" :loading="busy" @click="act('post', 'boarding')" />
                            <UButton label="Departed" icon="i-bx-check" color="success" variant="soft" :loading="busy" @click="act('post', 'departed')" />
                        </div>
                    </div>

                    <div v-if="trip?.legs.length" class="rounded-xl border border-(--ops-border) p-6">
                        <h4 class="mb-4 text-lg font-semibold text-highlighted">Zones ({{ trip.legs.length }})</h4>
                        <ul class="divide-y divide-default text-sm">
                            <li v-for="l in trip.legs" :key="l.uuid" class="flex items-center justify-between gap-3 py-2">
                                <NuxtLink v-if="l.uuid !== trip.uuid" :to="resolveTo(`/trips/${l.uuid}`)" class="font-medium text-primary hover:underline">{{ l.zone ?? l.destination ?? `Trip ${l.id}` }}</NuxtLink>
                                <span v-else class="font-medium text-highlighted">{{ l.zone ?? l.destination ?? `Trip ${l.id}` }} <span class="text-muted">(this trip)</span></span>
                                <span class="flex items-center gap-3">
                                    <span class="text-muted">{{ l.available_seats ?? '-' }} seats left</span>
                                    <UBadge :label="tripStatusLabels[l.display_status ?? l.status] ?? l.status" :color="tripStatusColor(l.display_status ?? l.status)" variant="soft" class="rounded-full" />
                                </span>
                            </li>
                        </ul>
                    </div>

                    <div class="rounded-xl border border-(--ops-border) p-6">
                        <h4 class="mb-4 text-lg font-semibold text-highlighted">Passengers</h4>
                        <UTable :data="trip?.passengers ?? []" :columns="passengerColumns" empty="No passengers yet.">
                            <template v-if="!trip" #empty><AppFetching /></template>
                        </UTable>
                    </div>
                </div>

                <div class="md:col-span-5">
                    <div v-if="trip?.parent_uuid" class="rounded-xl border border-(--ops-border) p-6 text-center">
                        <h5 class="mb-4 text-highlighted">This trip is sharing the seats with another trip. To print waybill, please visit that trip.</h5>
                        <UButton label="View Trip" color="primary" variant="outline" :to="resolveTo(`/trips/${trip.parent_uuid}`)" />
                    </div>
                    <div v-else-if="trip" class="rounded-xl border border-(--ops-border) p-4">
                        <UButton label="Print Waybill" icon="i-bx-printer" block class="mb-4" :loading="printingWaybill" @click="printWaybill" />
                        <div class="rounded-lg bg-elevated p-2">
                            <WaybillPrint v-if="preview" :waybill="preview" inline />
                            <USkeleton v-else class="h-96 w-full" />
                        </div>
                    </div>
                </div>
            </div>

            <!-- Logs -->
            <div v-show="tab === 'logs'" class="rounded-xl border border-(--ops-border)">
                <div class="border-b border-(--ops-border) px-6 py-4">
                    <h3 class="flex items-center gap-1.5 text-lg font-semibold text-highlighted"><UIcon name="i-bx-history" class="text-muted" /> Activity Log</h3>
                </div>
                <div v-if="!trip?.logs.length" class="p-6 text-center">
                    <p class="text-sm text-muted">No activity logs found for this trip.</p>
                </div>
                <div v-else class="divide-y divide-default">
                    <div v-for="(log, i) in pagedLogs" :key="i" class="flex items-start gap-4 px-6 py-4">
                        <UAvatar :icon="logStyle[log.type]?.icon ?? 'i-bx-info-circle'" size="sm" :ui="{ root: 'bg-elevated' }" />
                        <div class="min-w-0 flex-1">
                            <p class="text-sm font-medium text-highlighted">{{ log.description }}</p>
                            <div class="mt-1 flex items-center gap-3 text-xs text-muted">
                                <span class="inline-flex items-center gap-1"><UIcon name="i-bx-clock" /> {{ logTime(log.at) }}</span>
                                <span class="inline-flex items-center gap-1"><UIcon :name="log.actor_type === 'user' ? 'i-bx-user' : 'i-bx-info-circle'" /> {{ log.actor }}</span>
                            </div>
                        </div>
                        <UBadge :label="logStyle[log.type]?.label ?? log.type" :color="logStyle[log.type]?.color ?? 'neutral'" variant="soft" size="sm" />
                    </div>
                </div>
                <div v-if="(trip?.logs.length ?? 0) > LOGS_PER_PAGE" class="flex items-center justify-between border-t border-(--ops-border) px-5 py-4">
                    <span class="text-sm text-muted">
                        Showing {{ (logPage - 1) * LOGS_PER_PAGE + 1 }} to {{ Math.min(logPage * LOGS_PER_PAGE, trip!.logs.length) }} of {{ trip!.logs.length }} entries
                    </span>
                    <UPagination v-model:page="logPage" :total="trip!.logs.length" :items-per-page="LOGS_PER_PAGE" size="sm" />
                </div>
            </div>
        </div>

        <div class="mt-6 flex">
            <UButton label="Back" color="neutral" :to="resolveTo('/trips')" />
        </div>
    </div>

    <WaybillPrint :waybill="waybill" />

    <OpsFormModal v-model:open="delay.open" title="Delay Departure" :saving="delay.saving" :error="delay.error" submit-label="Save Delay" @submit="saveDelay">
        <OpsFormField label="Minutes late" required :error="delayError('minutes')"><UInput v-model="delay.data.minutes" type="number" min="1" class="w-full" /></OpsFormField>
        <OpsFormField label="Reason" required :error="delayError('reason')"><UInput v-model="delay.data.reason" placeholder="Traffic on NSE" class="w-full" /></OpsFormField>
    </OpsFormModal>

    <OpsFormModal v-model:open="bus.open" title="Change Bus" :saving="bus.saving" :error="bus.error" submit-label="Save Bus" @submit="saveBus">
        <OpsFormField label="Plate number" required :error="busError('plate_no')"><UInput v-model="bus.data.plate_no" placeholder="WXY 1234" class="w-full" /></OpsFormField>
    </OpsFormModal>
</template>
