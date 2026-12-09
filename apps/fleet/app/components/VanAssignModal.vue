<script setup lang="ts">
import type { VanBookingRow } from '~/utils/vanBookings'

// Make a trip from the bookings waiting at one pickup point on one day (user, 9 Dec 2026): pick the bookings and the
// car, and the trip gets its trip ID with its driver. One van takes 14 passengers; when no van is free, limos take 5
// each. POST /fleet/van-trips/plan (VanTripPlanController). Used by the trips board (per pickup point, "+ Add trip")
// and the bookings board (a waiting booking's driver cell).

const props = defineProps<{
    date: string
    /** The pickup point (route); empty lets staff choose it. */
    routeId?: number | null
    /** Every booking waiting for a trip that day (any point): the modal keeps those at the chosen point. */
    waiting: VanBookingRow[]
    /** Bookings ticked when it opens; default all at the point. */
    preselect?: string[]
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [tripNo: string] }>()

const api = useFleetApi()
const toast = useToast()
const routes = useApiAll<{ id: number; name: string; code: string; status: string; pickup_point?: { name: string } | null }>({ path: '/fleet/van-routes', workspaceScoped: true })
const drivers = useApiAll<{ id: number; name: string; usual_vehicle: string | null; usual_vehicle_id: number | null; usual_vehicle_type: string | null; day_status: string }>({
    path: '/fleet/drivers/today',
    workspaceScoped: true,
    query: () => ({ date: props.date }),
})

const form = reactive({
    routeId: undefined as number | undefined,
    picked: new Set<string>(),
    driverIds: [] as number[],
    pickup: '',
    back: '',
    pax: '',
    remarks: '',
    query: '',
    saving: false,
    error: '',
    errors: {} as Record<string, string[]>,
})

const atPoint = computed(() =>
    props.waiting.filter((b) => b.service_date === props.date && (form.routeId ? b.van_route_id === form.routeId : false))
        .sort((a, b) => a.pickup_at.localeCompare(b.pickup_at)),
)
const pickedBookings = computed(() => atPoint.value.filter((b) => form.picked.has(b.uuid)))
const pax = computed(() => (pickedBookings.value.length ? pickedBookings.value.reduce((n, b) => n + b.pax_count, 0) : Number(form.pax) || 0))

const chosen = computed(() => form.driverIds.map((id) => drivers.rows.value.find((d) => d.id === id)).filter((d): d is NonNullable<typeof d> => !!d))
const isVan = (d: { usual_vehicle_type: string | null }) => d.usual_vehicle_type === 'van'
const capacity = computed(() => {
    if (!chosen.value.length) return null
    return chosen.value.some(isVan) ? VAN_PAX : LIMO_PAX * chosen.value.length
})
const over = computed(() => capacity.value !== null && pax.value > capacity.value)

watch(open, (o) => {
    if (!o) return
    form.routeId = props.routeId ?? undefined
    form.driverIds = []
    Object.assign(form, { query: '', remarks: '', pax: '', error: '', errors: {}, saving: false })
    if (!routes.rows.value.length) routes.load()
    drivers.load()
    resetBookings(props.preselect)
})
watch(() => form.routeId, () => {
    if (open.value) resetBookings(props.routeId === form.routeId ? props.preselect : undefined)
})
function resetBookings(preselect?: string[]) {
    form.picked = new Set(preselect?.length ? preselect : atPoint.value.map((b) => b.uuid))
    const first = atPoint.value.find((b) => form.picked.has(b.uuid)) ?? atPoint.value[0]
    form.pickup = first ? pickupTime(first.pickup_at) : ''
    form.back = first?.return_at ? pickupTime(first.return_at) : ''
}
function toggleBooking(uuid: string) {
    const next = new Set(form.picked)
    if (next.has(uuid)) next.delete(uuid)
    else next.add(uuid)
    form.picked = next
}

/** A van goes alone; limos (up to 4) go together. */
function toggleDriver(d: { id: number; usual_vehicle_id: number | null; usual_vehicle_type: string | null; name: string }) {
    if (!d.usual_vehicle_id) {
        toast.add({ title: `${d.name} has no car today`, description: 'Set their car on the Teeko Drivers page first.', color: 'warning', icon: 'i-bx-alert-circle' })
        return
    }
    if (form.driverIds.includes(d.id)) {
        form.driverIds = form.driverIds.filter((id) => id !== d.id)
        return
    }
    if (isVan(d)) form.driverIds = [d.id]
    else form.driverIds = [...form.driverIds.filter((id) => !chosen.value.find((c) => c.id === id && isVan(c))), d.id].slice(-4)
}
const driverOptions = computed(() => {
    const q = form.query.trim().toLowerCase()
    const rows = drivers.rows.value.filter((d) => !q || d.name.toLowerCase().includes(q) || (d.usual_vehicle ?? '').toLowerCase().includes(q))
    // Vans first, then free drivers.
    return [...rows].sort((a, b) => Number(isVan(b)) - Number(isVan(a)) || Number(b.day_status === 'available') - Number(a.day_status === 'available') || a.name.localeCompare(b.name))
})
const routeItems = computed(() => routes.rows.value.filter((r) => r.status === 'active' || r.id === form.routeId).map((r) => ({ label: `${r.name} (${r.code})`, value: r.id })))
const err = (key: string) => form.errors[key]?.[0] ?? Object.entries(form.errors).find(([k]) => k.startsWith(`${key}.`))?.[1]?.[0]

async function save() {
    Object.assign(form, { saving: true, error: '', errors: {} })
    try {
        const res = await api.post<{ data: { trip_no: string } }>('/fleet/van-trips/plan', {
            date: props.date,
            van_route_id: form.routeId,
            booking_uuids: pickedBookings.value.map((b) => b.uuid),
            pax_count: pickedBookings.value.length ? undefined : Number(form.pax) || 0,
            pickup_time: form.pickup || undefined,
            return_time: form.back || undefined,
            remarks: form.remarks || undefined,
            drivers: chosen.value.map((d) => ({ driver_id: d.id, vehicle_id: d.usual_vehicle_id })),
        })
        toast.add({ title: `Trip ${res.data.trip_no} made`, color: 'success' })
        open.value = false
        emit('saved', res.data.trip_no)
    } catch (e) {
        form.errors = (e as { data?: { errors?: Record<string, string[]> } })?.data?.errors ?? {}
        form.error = Object.keys(form.errors).length ? '' : fleetError(e)
    } finally {
        form.saving = false
    }
}
</script>

<template>
    <OpsFormModal v-model:open="open" :title="`Trip with driver · ${props.date}`" :saving="form.saving" :error="form.error" submit-label="Make trip" wide @submit="save">
        <OpsFormField label="Pick up point" required full :error="err('van_route_id')">
            <USelectMenu v-model="form.routeId" :items="routeItems" value-key="value" class="w-full" :disabled="!!props.routeId" placeholder="Choose the pickup point" />
        </OpsFormField>

        <!-- Bookings waiting at the point -->
        <div class="space-y-2 sm:col-span-2">
            <div class="flex items-center justify-between">
                <p class="text-xs font-semibold uppercase tracking-wide text-gray-500">Bookings waiting here</p>
                <span class="text-xs text-gray-500">{{ pickedBookings.length }} of {{ atPoint.length }} picked</span>
            </div>
            <p v-if="!form.routeId" class="text-sm text-gray-500">Choose the pickup point first.</p>
            <p v-else-if="!atPoint.length" class="text-sm text-gray-500">No bookings wait here that day: fill the pax for a trip without names.</p>
            <div v-else class="max-h-56 divide-y divide-(--ops-border) overflow-y-auto rounded-lg border border-(--ops-border)">
                <label v-for="b in atPoint" :key="b.uuid" class="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-gray-50 dark:hover:bg-white/5">
                    <input type="checkbox" class="size-4 accent-(--gm-focus)" :checked="form.picked.has(b.uuid)" @change="toggleBooking(b.uuid)">
                    <span class="w-24 shrink-0 font-mono text-xs">{{ b.reference }}</span>
                    <span class="min-w-0 flex-1 truncate">{{ b.passengers.map((p) => p.name).join(', ') || b.guest_name || '-' }}</span>
                    <span class="shrink-0 text-xs text-gray-500">{{ pickupTime(b.pickup_at) }}</span>
                    <span class="w-14 shrink-0 text-right text-xs font-medium">{{ b.pax_count }} pax</span>
                </label>
            </div>
            <p v-if="err('booking_uuids')" class="text-sm text-error">{{ err('booking_uuids') }}</p>
        </div>

        <OpsFormField v-if="form.routeId && !pickedBookings.length" label="Pax" required :error="err('pax_count')">
            <UInput v-model="form.pax" type="number" inputmode="numeric" min="0" max="99" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Pick up" :required="!pickedBookings.length" :error="err('pickup_time')"><UInput v-model="form.pickup" type="time" class="w-full" /></OpsFormField>
        <OpsFormField label="Return" :error="err('return_time')"><UInput v-model="form.back" type="time" class="w-full" /></OpsFormField>
        <OpsFormField label="Remarks" full :error="err('remarks')"><UInput v-model="form.remarks" class="w-full" /></OpsFormField>

        <!-- The car: one van, or limos when no van is free -->
        <div class="space-y-2 sm:col-span-2">
            <div class="flex items-center justify-between gap-2">
                <p class="text-xs font-semibold uppercase tracking-wide text-gray-500">Driver</p>
                <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="over ? 'bg-red-500/15 text-red-500' : 'bg-gray-500/10 text-gray-500'">
                    {{ pax }} pax{{ capacity !== null ? ` / ${capacity} seats` : '' }}
                </span>
            </div>
            <p class="text-xs text-gray-500">One van takes {{ VAN_PAX }}. When no van is free, pick limos: {{ LIMO_PAX }} each, up to 4.</p>
            <div v-if="chosen.length" class="flex flex-wrap gap-1.5">
                <span v-for="d in chosen" :key="d.id" class="flex items-center gap-1 rounded-full bg-(--gm-action) px-2.5 py-1 text-xs font-medium text-white">
                    {{ d.name }} · {{ d.usual_vehicle }} · {{ isVan(d) ? 'Van' : 'Limo' }}
                    <button type="button" :aria-label="`Remove ${d.name}`" @click="toggleDriver(d)"><UIcon name="i-bx-x" class="size-3.5" /></button>
                </span>
            </div>
            <p v-if="over" class="text-sm text-error">{{ pax }} passengers do not fit: untick bookings{{ chosen.some(isVan) ? ' (the rest go on another trip)' : ' or add limos' }}.</p>
            <UInput v-model="form.query" icon="i-bx-search" placeholder="Search driver or plate" class="w-full" />
            <div class="max-h-56 divide-y divide-(--ops-border) overflow-y-auto rounded-lg border border-(--ops-border)">
                <button
                    v-for="d in driverOptions"
                    :key="d.id"
                    type="button"
                    class="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5"
                    :class="{ 'bg-(--gm-action)/10': form.driverIds.includes(d.id) }"
                    @click="toggleDriver(d)"
                >
                    <UIcon :name="form.driverIds.includes(d.id) ? 'i-bx-check-square' : 'i-bx-square'" class="size-4 shrink-0" />
                    <span class="min-w-0 flex-1 truncate font-medium">{{ d.name }}</span>
                    <span class="shrink-0 text-xs text-gray-500">{{ d.day_status === 'available' ? [d.usual_vehicle, d.usual_vehicle_type ? (isVan(d) ? 'Van' : 'Limo') : ''].filter(Boolean).join(' · ') : d.day_status.replace(/_/g, ' ') }}</span>
                </button>
                <p v-if="!driverOptions.length" class="px-3 py-2 text-sm text-gray-500">No drivers found.</p>
            </div>
            <p v-if="err('drivers')" class="text-sm text-error">{{ err('drivers') }}</p>
        </div>
    </OpsFormModal>
</template>
