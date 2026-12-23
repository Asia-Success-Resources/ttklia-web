<script setup lang="ts">
import type { VanDriver } from '~/utils/vanBoard'
import type { FleetCar, PoolDriver } from '~/utils/vanCars'

// Exchange the driver of an assigned van trip, with a reason (user, 11 Dec 2026: "Once assigned, allow to exchange
// driver with reason needed"). Pick the driver coming off (when the trip has several), the new driver with
// their car (the one assigned to them first, or another: user, 23 Dec 2026; a van takes everyone off) and the reason. POST /fleet/assignments/{id}/exchange; the reason is
// kept in the audit log. Used by Van > Trips (assigned bands and the driver picker) and Van > Bookings (driver cell).

const props = defineProps<{
    tripNo: string
    /** The trip's day (YYYY-MM-DD): which drivers are free. */
    date: string
    drivers: VanDriver[]
    /** The driver coming off when it opens; default the first. */
    preselect?: number | null
    /** The new driver when it opens (picked on the board's driver picker). */
    preselectDriver?: number | null
    /** Their car, picked with them on the board. */
    preselectVehicle?: number | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

const api = useFleetApi()
const toast = useToast()
const cars = useApiAll<FleetCar>({ path: '/vehicles', workspaceScoped: true })
const pool = useApiAll<PoolDriver>({
    path: '/fleet/drivers/today',
    workspaceScoped: true,
    query: () => ({ date: props.date }),
})

const form = reactive({ replace: null as number | null, driverId: undefined as number | undefined, vehicleId: undefined as number | undefined, query: '', reason: '', saving: false, error: '', errors: {} as Record<string, string[]> })
watch(open, (o) => {
    if (!o) return
    Object.assign(form, { replace: props.preselect ?? props.drivers[0]?.assignment_id ?? null, driverId: props.preselectDriver ?? undefined, vehicleId: props.preselectVehicle ?? undefined, query: '', reason: '', saving: false, error: '', errors: {} })
    pool.load()
    if (!cars.rows.value.length) cars.load()
}, { immediate: true })

const onTrip = computed(() => new Set(props.drivers.map((d) => d.driver_id)))
const driverItems = computed(() => pool.rows.value.filter((d) => !onTrip.value.has(d.id)).map((d) => ({
    label: d.name,
    value: d.id,
    description: d.day_status === 'available'
        ? [d.usual_vehicle, d.usual_vehicle_type ? (d.usual_vehicle_type === 'van' ? 'Van' : 'Limo') : ''].filter(Boolean).join(' · ') || 'No usual vehicle'
        : d.day_status.replace(/_/g, ' '),
})))
const shownDrivers = computed(() => {
    const q = form.query.trim().toLowerCase()
    return q ? driverItems.value.filter((d) => d.label.toLowerCase().includes(q)) : driverItems.value
})
const newDriver = computed(() => pool.rows.value.find((d) => d.id === form.driverId) ?? null)
const stayingPlates = computed(() => props.drivers.filter((d) => d.assignment_id !== form.replace).map((d) => d.vehicle_plate))
const carItems = computed(() => carOptions(cars.rows.value, newDriver.value))
const newCar = computed(() => carItems.value.find((c) => c.value === form.vehicleId) ?? null)
// The driver's own car is chosen with them; not when it is off the road or stays on the trip with someone else.
watch(newDriver, (d) => {
    if (!d || form.vehicleId) return
    form.vehicleId = carItems.value.find((c) => c.own && !c.disabled && !stayingPlates.value.includes(c.plate))?.value
})
function pickDriver(id: number) {
    if (form.driverId === id) return
    form.vehicleId = undefined
    form.driverId = id
}
const comingOff = computed(() => {
    if (newCar.value?.isVan) return props.drivers
    return props.drivers.filter((d) => d.assignment_id === form.replace)
})
const err = (k: string) => form.errors[k]?.[0]

async function save() {
    form.error = ''
    form.errors = {}
    if (!form.replace) { form.error = 'Choose the driver coming off'; return }
    if (!newDriver.value) { form.errors = { driver_id: ['Choose New Driver'] }; return }
    if (!form.vehicleId) { form.errors = { vehicle_id: ['Choose the car'] }; return }
    if (!form.reason.trim()) { form.errors = { reason: ['Give the reason for the exchange'] }; return }
    form.saving = true
    try {
        await api.post(`/fleet/assignments/${form.replace}/exchange`, { driver_id: newDriver.value.id, vehicle_id: form.vehicleId, reason: form.reason.trim() })
        toast.add({ title: `${newDriver.value.name} now drives ${props.tripNo}`, color: 'success' })
        open.value = false
        emit('saved')
    } catch (e) {
        form.errors = (e as { data?: { errors?: Record<string, string[]> } })?.data?.errors ?? {}
        form.error = Object.keys(form.errors).length ? '' : fleetError(e)
    } finally {
        form.saving = false
    }
}
</script>

<template>
    <UModal v-model:open="open" :title="`Exchange driver: ${tripNo}`" :description="date">
        <template #body>
            <form class="space-y-4" @submit.prevent="save">
                <UFormField v-if="drivers.length > 1" label="Coming off" required>
                    <div class="flex flex-col gap-1">
                        <label v-for="d in drivers" :key="d.assignment_id" class="flex cursor-pointer items-center gap-2 rounded border border-(--ops-border) px-3 py-2 text-sm">
                            <input v-model="form.replace" type="radio" :value="d.assignment_id">
                            <span class="font-medium">{{ d.name ?? '?' }}</span>
                            <span class="text-gray-500">{{ d.vehicle_plate }} · {{ d.is_van ? 'Van' : 'Limo' }}</span>
                        </label>
                    </div>
                </UFormField>
                <p v-else-if="drivers[0]" class="text-sm">Coming off: <span class="font-medium">{{ drivers[0].name ?? '?' }}</span> <span class="text-gray-500">{{ drivers[0].vehicle_plate }}</span></p>
                <!-- A list inside the modal, not a dropdown, so it never runs past the modal (user, 11 Dec 2026). -->
                <UFormField label="Choose New Driver" required :error="err('driver_id')">
                    <UInput v-model="form.query" icon="i-bx-search" placeholder="Search driver" class="mb-2 w-full" />
                    <AppFetching v-if="pool.pending.value && !pool.rows.value.length" />
                    <div v-else class="max-h-56 overflow-y-auto rounded border border-(--ops-border)">
                        <button
                            v-for="d in shownDrivers"
                            :key="d.value"
                            type="button"
                            class="flex w-full items-center justify-between gap-2 border-b border-(--ops-border) px-3 py-2 text-left text-sm last:border-b-0 hover:bg-elevated"
                            :class="form.driverId === d.value ? 'bg-(--gm-action)/15 font-semibold' : ''"
                            @click="pickDriver(d.value)"
                        >
                            <span class="truncate">{{ d.label }}</span>
                            <span class="shrink-0 text-xs text-gray-500">{{ d.description }}</span>
                        </button>
                        <p v-if="!shownDrivers.length" class="px-3 py-3 text-sm text-gray-500">No driver found.</p>
                    </div>
                </UFormField>
                <UFormField v-if="newDriver" label="Car" required :error="err('vehicle_id')">
                    <USelectMenu v-model="form.vehicleId" :items="carItems" value-key="value" placeholder="Choose the car" :loading="cars.pending.value" class="w-full" />
                </UFormField>
                <p v-if="newCar?.isVan && drivers.length > 1" class="text-sm text-warning">A van takes everyone off: {{ comingOff.map((d) => d.name ?? '?').join(', ') }}.</p>
                <UFormField label="Reason" required :error="err('reason')">
                    <UTextarea v-model="form.reason" :rows="3" maxlength="255" placeholder="e.g. driver sick, van breakdown" class="w-full" />
                </UFormField>
                <UAlert v-if="form.error" color="error" variant="soft" :title="form.error" />
                <div class="flex justify-end gap-2">
                    <UButton label="Cancel" color="neutral" variant="ghost" @click="open = false" />
                    <UButton type="submit" color="warning" icon="i-bx-swap-horizontal" label="Exchange driver" :loading="form.saving" />
                </div>
            </form>
        </template>
    </UModal>
</template>
