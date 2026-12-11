<script setup lang="ts">
import type { VanDriver } from '~/utils/vanBoard'

// Exchange the driver of an assigned van trip, with a reason (user, 11 Dec 2026: "Once assigned, allow to exchange
// driver with reason needed"). Pick the driver coming off (when the trip has several), the new driver (their usual
// car goes with them; a van takes everyone off) and the reason. POST /fleet/assignments/{id}/exchange; the reason is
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
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

const api = useFleetApi()
const toast = useToast()
const pool = useApiAll<{ id: number; name: string; usual_vehicle: string | null; usual_vehicle_id: number | null; usual_vehicle_type: string | null; day_status: string }>({
    path: '/fleet/drivers/today',
    workspaceScoped: true,
    query: () => ({ date: props.date }),
})

const form = reactive({ replace: null as number | null, driverId: undefined as number | undefined, reason: '', saving: false, error: '', errors: {} as Record<string, string[]> })
watch(open, (o) => {
    if (!o) return
    Object.assign(form, { replace: props.preselect ?? props.drivers[0]?.assignment_id ?? null, driverId: props.preselectDriver ?? undefined, reason: '', saving: false, error: '', errors: {} })
    pool.load()
}, { immediate: true })

const onTrip = computed(() => new Set(props.drivers.map((d) => d.driver_id)))
const driverItems = computed(() => pool.rows.value.filter((d) => !onTrip.value.has(d.id)).map((d) => ({
    label: d.name,
    value: d.id,
    description: d.day_status === 'available'
        ? [d.usual_vehicle, d.usual_vehicle_type ? (d.usual_vehicle_type === 'van' ? 'Van' : 'Limo') : ''].filter(Boolean).join(' · ') || 'No usual vehicle'
        : d.day_status.replace(/_/g, ' '),
})))
const newDriver = computed(() => pool.rows.value.find((d) => d.id === form.driverId) ?? null)
const comingOff = computed(() => {
    if (newDriver.value?.usual_vehicle_type === 'van') return props.drivers
    return props.drivers.filter((d) => d.assignment_id === form.replace)
})
const err = (k: string) => form.errors[k]?.[0]

async function save() {
    form.error = ''
    form.errors = {}
    if (!form.replace) { form.error = 'Choose the driver coming off'; return }
    if (!newDriver.value) { form.errors = { driver_id: ['Choose the new driver'] }; return }
    if (!newDriver.value.usual_vehicle_id) { form.errors = { driver_id: ['This driver has no usual vehicle; set today\'s car on Drivers first'] }; return }
    if (!form.reason.trim()) { form.errors = { reason: ['Give the reason for the exchange'] }; return }
    form.saving = true
    try {
        await api.post(`/fleet/assignments/${form.replace}/exchange`, { driver_id: newDriver.value.id, vehicle_id: newDriver.value.usual_vehicle_id, reason: form.reason.trim() })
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
                <UFormField label="New driver" required :error="err('driver_id') || err('vehicle_id')">
                    <USelectMenu v-model="form.driverId" :items="driverItems" value-key="value" :loading="pool.pending.value" placeholder="Choose the driver" class="w-full" />
                </UFormField>
                <p v-if="newDriver?.usual_vehicle_type === 'van' && drivers.length > 1" class="text-sm text-warning">A van takes everyone off: {{ comingOff.map((d) => d.name ?? '?').join(', ') }}.</p>
                <UFormField label="Reason" required :error="err('reason')">
                    <UTextarea v-model="form.reason" :rows="3" maxlength="255" placeholder="e.g. driver sick, van breakdown" class="w-full" />
                </UFormField>
                <UAlert v-if="form.error" color="error" variant="soft" :title="form.error" />
                <div class="flex justify-end gap-2">
                    <UButton label="Cancel" color="neutral" variant="ghost" @click="open = false" />
                    <UButton type="submit" icon="i-bx-transfer" label="Exchange driver" :loading="form.saving" />
                </div>
            </form>
        </template>
    </UModal>
</template>
