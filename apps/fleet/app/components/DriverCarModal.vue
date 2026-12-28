<script setup lang="ts">
import type { FleetCar, PoolDriver } from '~/utils/vanCars'
import type { CarDay } from '~/utils/carDay'

// Record which driver takes which car on a day (user, 25 Dec 2026: drivers and cars are separate, the system shows who
// takes which car). Opened for a driver (Drivers today: choose the car) or for a car (Vehicle assignment: choose the
// driver). A car another driver has moves to the new one, and says so first. PUT /fleet/drivers/{id}/car.

const props = defineProps<{
    date: string
    driver?: { id: number; name: string; vehicleId: number | null } | null
    car?: { id: number; plate_no: string } | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

const api = useFleetApi()
const toast = useToast()
const drivers = useApiAll<PoolDriver>({ path: '/fleet/drivers/today', workspaceScoped: true, query: () => ({ date: props.date }) })
const cars = ref<CarDay[]>([])
const { form, fieldError, show, submit } = useFormModal(() => ({ driver_id: undefined as number | undefined, vehicle_id: undefined as number | undefined }))

watch(open, async (o) => {
    if (!o) return
    cars.value = []
    show({ driver_id: props.driver?.id, vehicle_id: props.car?.id ?? props.driver?.vehicleId ?? undefined })
    if (!props.driver) drivers.load()
    try {
        cars.value = (await api.get<{ data: { cars: CarDay[] } }>('/fleet/driver-cars', { date: props.date })).data.cars
    } catch (e) {
        form.error = fleetError(e, 'Unable to load the cars')
    }
})
watch(() => form.open, (o) => { if (!o) open.value = false })

const carItems = computed(() => {
    const fleet: FleetCar[] = cars.value
    return carOptions(fleet, null).map((c) => {
        const holder = carHolder(cars.value.find((x) => x.id === c.value))
        return { label: `${c.label}${holder && holder.driver_id !== form.data.driver_id ? ` · with ${holder.driver_name}` : ''}`, value: c.value, disabled: c.disabled }
    })
})
const driverItems = computed(() => drivers.rows.value.map((d) => ({
    label: `${d.name}${d.day_status !== 'available' ? ` (${d.day_status.replace(/_/g, ' ')})` : d.car ? ` · ${d.car}` : ''}`,
    value: d.id,
})))
/** The other driver who has the chosen car now. */
const movesFrom = computed(() => {
    const holder = carHolder(cars.value.find((c) => c.id === form.data.vehicle_id))
    return holder && holder.driver_id !== form.data.driver_id ? holder.driver_name : null
})
const missing = ref(false)
watch(() => [form.data.driver_id, form.data.vehicle_id], () => { missing.value = false })

async function save() {
    missing.value = !form.data.driver_id || !form.data.vehicle_id
    if (missing.value) return
    const name = props.driver?.name ?? drivers.rows.value.find((d) => d.id === form.data.driver_id)?.name ?? 'Driver'
    const plate = props.car?.plate_no ?? cars.value.find((c) => c.id === form.data.vehicle_id)?.plate_no ?? 'the car'
    if (await submit((d) => api.put(`/fleet/drivers/${d.driver_id}/car`, { vehicle_id: d.vehicle_id, date: props.date }))) {
        toast.add({ title: `${name} takes ${plate}`, color: 'success' })
        emit('saved')
    }
}
</script>

<template>
    <OpsFormModal v-model:open="form.open" :title="driver ? `Car for ${driver.name} · ${date}` : `Who takes ${car?.plate_no ?? 'the car'} · ${date}`" :saving="form.saving" :error="form.error" submit-label="Save" @submit="save">
        <OpsFormField v-if="!driver" label="Driver" required full :error="fieldError('driver_id') ?? (missing && !form.data.driver_id ? 'Choose the driver' : undefined)">
            <USelectMenu v-model="form.data.driver_id" :items="driverItems" value-key="value" placeholder="Choose the driver" :loading="drivers.pending.value" class="w-full" />
        </OpsFormField>
        <OpsFormField v-if="!car" label="Car" required full :error="fieldError('vehicle_id') ?? (missing && !form.data.vehicle_id ? 'Choose the car' : undefined)">
            <USelectMenu v-model="form.data.vehicle_id" :items="carItems" value-key="value" placeholder="Choose the car" class="w-full" />
        </OpsFormField>
        <p v-if="driver && fieldError('driver_id')" class="text-sm text-error sm:col-span-2">{{ fieldError('driver_id') }}</p>
        <p v-if="car && fieldError('vehicle_id')" class="text-sm text-error sm:col-span-2">{{ fieldError('vehicle_id') }}</p>
        <p v-if="movesFrom" class="text-sm text-warning sm:col-span-2">{{ movesFrom }} has this car: saving moves it from them.</p>
    </OpsFormModal>
</template>
