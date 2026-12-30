<script setup lang="ts">
// Fleet Settings, copied from v2 fleet (gm) Settings: dispatch, booking commission, Genting toll zones, van service,
// car charter SST and the two Genting areas drawn on a map. Fuel is on Fuel rates, a vehicle's toll class on the
// vehicle. GET/POST /fleet/settings (each save is a new version from now). Permission: fleet.settings.read / write.
useHead({ title: 'Settings' })

type Point = { lat: number; lng: number }
interface Settings {
    dispatch_enabled: boolean
    commission_includes_toll: boolean
    toll_zone_ids: number[]
    van_penalty_fee_rm: number
    van_penalty_minutes: number
    van_booking_expiry_minutes: number
    van_advance_trip_days: number
    charter_sst_enabled: boolean
    charter_sst_percent: number
    waiting_charge_per_hour_rm: number
    waiting_commission_per_hour_rm: number
    limo_waiting_pay_after_minutes: number
    limo_waiting_pay_rm: number
    gmh_holding_area: Point[] | null
    teeko_genting_area: Point[] | null
}
interface Payload {
    settings: Settings
    is_default: boolean
    valid_from: string | null
    zones: { id: number; code: string; name: string }[]
    history: ({ id: number; valid_from: string } & Settings)[]
}

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.settings.write'))

const loading = ref(true)
const saving = ref(false)
const errors = ref<Record<string, string[]>>({})
const meta = ref<Pick<Payload, 'is_default' | 'valid_from' | 'zones' | 'history'>>({ is_default: true, valid_from: null, zones: [], history: [] })
const form = reactive<Settings>({
    dispatch_enabled: true,
    commission_includes_toll: false,
    toll_zone_ids: [],
    van_penalty_fee_rm: 0,
    van_penalty_minutes: 0,
    van_booking_expiry_minutes: 15,
    van_advance_trip_days: 1,
    charter_sst_enabled: true,
    charter_sst_percent: 0,
    waiting_charge_per_hour_rm: 80,
    waiting_commission_per_hour_rm: 6,
    limo_waiting_pay_after_minutes: 30,
    limo_waiting_pay_rm: 8,
    gmh_holding_area: null,
    teeko_genting_area: null,
})

async function load() {
    loading.value = true
    try {
        const res = await api.get<{ data: Payload }>('/fleet/settings')
        Object.assign(form, res.data.settings)
        meta.value = { is_default: res.data.is_default, valid_from: res.data.valid_from, zones: res.data.zones, history: res.data.history }
    } catch (e) {
        toast.add({ title: fleetError(e, 'Could not load the settings'), color: 'error' })
    } finally {
        loading.value = false
    }
}
onMounted(load)

const zoneItems = computed(() => meta.value.zones.map((z) => ({ label: z.name, value: z.id })))
const zoneName = (id: number) => meta.value.zones.find((z) => z.id === id)?.name ?? `Zone ${id}`
const removeZone = (id: number) => (form.toll_zone_ids = form.toll_zone_ids.filter((z) => z !== id))

async function save() {
    saving.value = true
    errors.value = {}
    try {
        await api.post('/fleet/settings', {
            ...form,
            van_penalty_fee_rm: Number(form.van_penalty_fee_rm),
            van_penalty_minutes: Number(form.van_penalty_minutes),
            van_booking_expiry_minutes: Number(form.van_booking_expiry_minutes),
            van_advance_trip_days: Number(form.van_advance_trip_days),
            charter_sst_percent: Number(form.charter_sst_percent),
            waiting_charge_per_hour_rm: Number(form.waiting_charge_per_hour_rm),
            waiting_commission_per_hour_rm: Number(form.waiting_commission_per_hour_rm),
            limo_waiting_pay_after_minutes: Number(form.limo_waiting_pay_after_minutes),
            limo_waiting_pay_rm: Number(form.limo_waiting_pay_rm),
            gmh_holding_area: form.gmh_holding_area?.length ? form.gmh_holding_area : null,
            teeko_genting_area: form.teeko_genting_area?.length ? form.teeko_genting_area : null,
        })
        toast.add({ title: 'Settings updated', color: 'success' })
        await load()
    } catch (e) {
        errors.value = (e as { data?: { errors?: Record<string, string[]> } })?.data?.errors ?? {}
        toast.add({ title: fleetError(e), color: 'error' })
    } finally {
        saving.value = false
    }
}
const err = (k: string) => errors.value[k]?.[0] ?? Object.entries(errors.value).find(([f]) => f.startsWith(`${k}.`))?.[1]?.[0]
</script>

<template>
    <div>
        <OpsBreadcrumb title="Fleet Settings" />
        <p class="mb-4 text-sm text-gray-500">
            <template v-if="meta.is_default">Using the default settings: nothing has been saved yet.</template>
            <template v-else-if="meta.valid_from">In force since {{ formatDateTime(meta.valid_from) }}.</template>
        </p>

        <form class="space-y-5" @submit.prevent="save">
            <fieldset :disabled="!canWrite || loading" class="space-y-5">
                <UCard>
                    <template #header><h5 class="font-semibold">Dispatch</h5></template>
                    <USwitch v-model="form.dispatch_enabled" label="Dispatch enabled" description="When off, jobs are not offered to drivers automatically." />
                </UCard>

                <UCard>
                    <template #header><h5 class="font-semibold">Booking</h5></template>
                    <USwitch v-model="form.commission_includes_toll" label="Driver commission includes toll fare" description="When on, the toll fare is included in the driver commission calculation." />
                    <p class="mt-3 text-sm text-gray-500">The commission per zone, vehicle and charter is on <NuxtLink to="/driver-commissions" class="underline">Driver commission</NuxtLink>.</p>
                </UCard>

                <UCard>
                    <template #header><h5 class="font-semibold">Toll Fare</h5></template>
                    <!-- As v2: a multi-select of every fleet zone by name, the chosen ones shown as removable chips. -->
                    <UFormField label="Genting Zones" :error="err('toll_zone_ids')" help="Toll only applies when one end of the booking is one of these zones." class="md:w-1/3">
                        <USelectMenu v-model="form.toll_zone_ids" :items="zoneItems" value-key="value" multiple placeholder="Choose zones" class="w-full">
                            <template #default>
                                <div v-if="form.toll_zone_ids.length" class="flex flex-wrap gap-1 py-0.5">
                                    <UBadge v-for="id in form.toll_zone_ids" :key="id" color="neutral" variant="soft" class="gap-1">
                                        {{ zoneName(id) }}
                                        <UIcon v-if="canWrite" name="i-bx-x" class="cursor-pointer" @click.stop="removeZone(id)" @pointerdown.stop />
                                    </UBadge>
                                </div>
                                <span v-else class="text-gray-400">Choose zones</span>
                            </template>
                        </USelectMenu>
                    </UFormField>
                </UCard>

                <UCard>
                    <template #header><h5 class="font-semibold">Van Service</h5></template>
                    <div class="grid gap-5 md:grid-cols-4">
                        <UFormField label="Driver penalty fee (RM)" :error="err('van_penalty_fee_rm')" help="Charged to the driver per no-show or cancellation penalty.">
                            <UInput v-model="form.van_penalty_fee_rm" type="number" min="0" step="0.01" class="w-full" />
                        </UFormField>
                        <UFormField label="Penalty threshold (minutes)" :error="err('van_penalty_minutes')" help="Minutes after the trip departs before the penalty applies.">
                            <UInput v-model="form.van_penalty_minutes" type="number" min="0" step="1" class="w-full" />
                        </UFormField>
                        <UFormField label="Booking expiry (minutes)" :error="err('van_booking_expiry_minutes')" help="Minutes before an unpaid booking expires.">
                            <UInput v-model="form.van_booking_expiry_minutes" type="number" min="1" step="1" class="w-full" />
                        </UFormField>
                        <UFormField label="Advance trip generation (days)" :error="err('van_advance_trip_days')" help="How many days ahead van trips are generated (0 = today only).">
                            <UInput v-model="form.van_advance_trip_days" type="number" min="0" step="1" class="w-full" />
                        </UFormField>
                    </div>
                </UCard>

                <UCard>
                    <template #header><h5 class="font-semibold">Car Charter</h5></template>
                    <USwitch v-model="form.charter_sst_enabled" label="Charge SST on car charters" description="Added to every new limo and van charter: on the price, waiting and extra charges less the discount, not on the toll. Bookings already made keep their SST." class="mb-5" />
                    <UFormField label="Car charter SST (%)" :error="err('charter_sst_percent')" help="A new rate applies to bookings made after it." class="md:w-1/4">
                        <UInput v-model="form.charter_sst_percent" :disabled="!form.charter_sst_enabled" type="number" min="0" max="100" step="0.01" class="w-full" />
                    </UFormField>
                </UCard>

                <UCard>
                    <template #header><h5 class="font-semibold">Waiting Time</h5></template>
                    <div class="grid gap-5 md:grid-cols-4">
                        <UFormField label="Waiting charge per hour (RM)" :error="err('waiting_charge_per_hour_rm')" help="Charged to the client for the waiting time (WC) on a limo booking and shown in Remarks: 30 minutes is half of it. A new rate applies to waiting times saved after it.">
                            <UInput v-model="form.waiting_charge_per_hour_rm" type="number" min="0" step="0.01" class="w-full" />
                        </UFormField>
                        <UFormField label="Driver waiting commission per hour (RM)" :error="err('waiting_commission_per_hour_rm')" help="Added to the driver commission for each hour of waiting.">
                            <UInput v-model="form.waiting_commission_per_hour_rm" type="number" min="0" step="0.01" class="w-full" />
                        </UFormField>
                        <UFormField label="Limo: driver waiting pay per trip (RM)" :error="err('limo_waiting_pay_rm')" help="Paid to the driver once per limo trip when the wait reaches the minutes below (or the booking is marked Waiting Charge). Shown in Driver payout.">
                            <UInput v-model="form.limo_waiting_pay_rm" type="number" min="0" step="0.01" class="w-full" />
                        </UFormField>
                        <UFormField label="Limo: waiting pay from (minutes)" :error="err('limo_waiting_pay_after_minutes')" help="A shorter wait earns nothing; any longer wait earns the same pay.">
                            <UInput v-model="form.limo_waiting_pay_after_minutes" type="number" min="0" step="1" class="w-full" />
                        </UFormField>
                    </div>
                </UCard>

                <UCard>
                    <template #header><h5 class="font-semibold">Genting (GMH) Driver Holding Area</h5></template>
                    <p class="mb-3 text-sm text-gray-500">Drivers inside this area are in the GMH queue zone.</p>
                    <FleetAreaMap v-if="!loading" v-model="form.gmh_holding_area" color="#dc2626" />
                    <p v-if="err('gmh_holding_area')" class="mt-2 text-sm text-red-600">{{ err('gmh_holding_area') }}</p>
                </UCard>

                <UCard>
                    <template #header><h5 class="font-semibold">Teeko Genting Pickup/Dropoff Area</h5></template>
                    <p class="mb-3 text-sm text-gray-500">Where Teeko picks up and drops off passengers at Genting.</p>
                    <FleetAreaMap v-if="!loading" v-model="form.teeko_genting_area" color="#2563eb" />
                    <p v-if="err('teeko_genting_area')" class="mt-2 text-sm text-red-600">{{ err('teeko_genting_area') }}</p>
                </UCard>
            </fieldset>

            <div v-if="canWrite" class="flex justify-end">
                <UButton type="submit" label="Save settings" :loading="saving" :disabled="loading" />
            </div>
        </form>

        <UCard v-if="meta.history.length" class="mt-6">
            <template #header><h5 class="font-semibold">Changes</h5></template>
            <ul class="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                <li v-for="h in meta.history" :key="h.id" class="flex flex-wrap gap-x-4 gap-y-1 py-2">
                    <span class="font-medium">{{ formatDateTime(h.valid_from) }}</span>
                    <span class="text-gray-500">
                        Dispatch {{ h.dispatch_enabled ? 'on' : 'off' }} · Toll in commission {{ h.commission_includes_toll ? 'yes' : 'no' }} ·
                        Penalty RM {{ h.van_penalty_fee_rm.toFixed(2) }} after {{ h.van_penalty_minutes }} min · Expiry {{ h.van_booking_expiry_minutes }} min ·
                        Trips {{ h.van_advance_trip_days }} day(s) ahead · Charter SST {{ h.charter_sst_enabled ? `${h.charter_sst_percent}%` : 'off' }} · Waiting RM {{ h.waiting_charge_per_hour_rm.toFixed(2) }}/h, driver RM {{ h.waiting_commission_per_hour_rm.toFixed(2) }}/h · Limo waiting RM {{ (h.limo_waiting_pay_rm ?? 8).toFixed(2) }} from {{ h.limo_waiting_pay_after_minutes ?? 30 }} min
                    </span>
                </li>
            </ul>
        </UCard>
    </div>
</template>
