<script setup lang="ts">
import type { CarDay } from '~/utils/carDay'

// Vehicle assignment (user, 25 Dec 2026: "Seperate them and show in the system who takes which car"). No car belongs to
// a driver: for each day this lists every fleet car with who took it, from when to when, and its jobs that day. A job
// driven by someone who did not take the car is marked. Give a car to a driver, or take it back; past days are the
// record and do not change. GET /fleet/driver-cars?date, PUT/DELETE /fleet/drivers/{id}/car.
// Permission: fleet.drivers_today.read / write.
useHead({ title: 'Vehicle assignment' })

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const date = ref(todayYmd())
const search = ref('')
const show = ref<'all' | 'out' | 'free'>('all')
const cars = ref<CarDay[]>([])
const loading = ref(false)
const error = ref('')
const canWrite = computed(() => can('fleet.drivers_today.write') && date.value >= todayYmd())

async function load() {
    const asked = date.value
    if (!asked) return
    loading.value = true
    error.value = ''
    try {
        const res = await api.get<{ data: { cars: CarDay[] } }>('/fleet/driver-cars', { date: asked })
        if (asked === date.value) cars.value = res.data.cars
    } catch (e) {
        if (asked === date.value) error.value = fleetError(e, 'Unable to load the cars')
    } finally {
        if (asked === date.value) loading.value = false
    }
}
onMounted(load)
watch(date, () => {
    cars.value = []
    load()
})

const rows = computed(() => {
    const q = search.value.trim().toLowerCase()
    return cars.value
        .filter((c) => show.value === 'all' || (show.value === 'out') === !!carHolder(c))
        .filter((c) => !q || [c.plate_no, c.vehicle_class, ...c.taken.map((t) => t.driver_name), ...c.jobs.map((j) => j.driver_name)].some((v) => v?.toLowerCase().includes(q)))
})
const out = computed(() => cars.value.filter((c) => carHolder(c)).length)

const modal = reactive({ open: false, car: null as { id: number; plate_no: string } | null })
function give(car: CarDay) {
    modal.car = { id: car.id, plate_no: car.plate_no }
    modal.open = true
}
async function giveBack(car: CarDay) {
    const holder = carHolder(car)
    if (!holder || !confirm(`${holder.driver_name} gives back ${car.plate_no}?`)) return
    try {
        await api.del(`/fleet/drivers/${holder.driver_id}/car?date=${date.value}`)
        toast.add({ title: `${holder.driver_name} gave back ${car.plate_no}`, color: 'success' })
    } catch (e) {
        toast.add({ title: fleetError(e), color: 'error' })
    }
    await load()
}
</script>

<template>
    <div class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 class="text-2xl font-bold">Vehicle assignment</h1>
                <p class="text-sm text-(--gm-text-soft)">{{ out }} of {{ cars.length }} cars with a driver. Every day starts with none.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <UInput v-model="search" icon="i-bx-search" placeholder="Search plate or driver" class="w-52" />
                <UInput v-model="date" type="date" class="w-40" />
                <USelect v-model="show" :items="[{ label: 'All cars', value: 'all' }, { label: 'With a driver', value: 'out' }, { label: 'Not taken', value: 'free' }]" class="w-36" />
            </div>
        </div>

        <UAlert v-if="error" color="error" variant="soft" :title="error" />
        <AppFetching v-else-if="loading && !cars.length" />

        <div v-else class="overflow-auto rounded-md border border-(--ops-border)">
            <table class="min-w-full border-collapse text-sm">
                <thead class="bg-(--ops-card) text-left text-xs text-(--gm-text-soft)">
                    <tr>
                        <th class="px-3 py-2 font-medium">Car</th>
                        <th class="px-3 py-2 font-medium">Taken by</th>
                        <th class="px-3 py-2 font-medium">Jobs</th>
                        <th v-if="canWrite" class="px-3 py-2" />
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="c in rows" :key="c.id" class="border-t border-(--ops-border) align-top">
                        <td class="whitespace-nowrap px-3 py-2">
                            <NuxtLink :to="`/vehicles/${c.id}`" class="font-medium hover:underline">{{ c.plate_no }}</NuxtLink>
                            <div class="text-xs text-(--gm-text-soft)">{{ statusLabel(c.vehicle_class) }}<span v-if="c.blocked" class="text-error"> · off the road</span></div>
                        </td>
                        <td class="px-3 py-2">
                            <div v-for="(t, i) in c.taken" :key="i" :class="t.until ? 'text-(--gm-text-soft)' : 'font-medium'">
                                <NuxtLink :to="`/drivers/${t.driver_id}`" class="hover:underline">{{ t.driver_name }}</NuxtLink>
                                <span class="ml-1 text-xs font-normal text-(--gm-text-soft)">{{ pickupTime(t.from) }} – {{ t.until ? pickupTime(t.until) : 'not given back' }}</span>
                            </div>
                            <span v-if="!c.taken.length" class="text-(--gm-text-soft)">Not taken</span>
                        </td>
                        <td class="px-3 py-2">
                            <div v-for="(j, i) in c.jobs" :key="i">
                                <span class="text-xs text-(--gm-text-soft)">{{ pickupTime(j.pickup_at) }}</span>
                                <NuxtLink v-if="j.booking_uuid" :to="`/limo/${j.booking_uuid}`" class="ml-1 hover:underline">{{ j.reference }}</NuxtLink>
                                <span v-else class="ml-1">{{ j.reference }}</span>
                                · {{ j.driver_name }}
                                <span v-if="otherDrivers(c).includes(j)" class="ml-1 text-xs font-medium text-warning">did not take this car</span>
                            </div>
                            <span v-if="!c.jobs.length" class="text-(--gm-text-soft)">None</span>
                        </td>
                        <td v-if="canWrite" class="whitespace-nowrap px-3 py-2 text-right">
                            <UButton v-if="carHolder(c)" label="Give back" size="xs" color="neutral" variant="ghost" @click="giveBack(c)" />
                            <UButton :label="carHolder(c) ? 'Change driver' : 'Give to driver'" size="xs" variant="soft" :disabled="c.blocked" @click="give(c)" />
                        </td>
                    </tr>
                    <tr v-if="!rows.length">
                        <td :colspan="canWrite ? 4 : 3" class="py-8 text-center text-(--gm-text-soft)">No cars found.</td>
                    </tr>
                </tbody>
            </table>
        </div>

        <DriverCarModal v-model:open="modal.open" :date="date" :car="modal.car" @saved="load" />
    </div>
</template>
