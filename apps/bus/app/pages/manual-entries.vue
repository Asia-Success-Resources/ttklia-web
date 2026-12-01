<script setup lang="ts">
// Manual Bus Entry Dashboard (v2 admin/bus/manual-entry): the bus entry gate's reads as they happen, and the form to
// register a bus the gate refused. v2 got the events live from klia-bus (BusEntryCreated); in v3 the core decides each
// read, and this page asks for new ones every 3 seconds.
// GET /ops/w/{ws}/bus/entry-events, GET …/bus/manual-entry/check-trip, POST …/bus/manual-entry (ttklia-api
// ManualBusEntryController). Permission: bus.manual_entries.read / .write (doc 27).
useHead({ title: 'Manual Bus Entry Dashboard' })

interface EntryEvent {
    id: number
    input: string | null
    plate_number: string | null
    company_name: string | null
    trip_time: string | null
    express_type: string | null
    status: string
    message: string
    platform_charges: number | null
    payment_status: string | null
    created_at: string
}

const api = useApi()
const { slug } = useWorkspace()
const toast = useToast()
const options = useBusOptions()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

const events = ref<EntryEvent[]>([])
let lastId = 0
let timer: ReturnType<typeof setInterval> | null = null

async function poll() {
    if (!slug.value) return
    try {
        const res = await api.get<{ data: EntryEvent[] }>(path('/bus/entry-events'), lastId ? { after_id: lastId } : undefined)
        if (res.data.length) {
            lastId = Math.max(lastId, ...res.data.map((e) => e.id))
            events.value = [...res.data, ...events.value].slice(0, 200)
        }
    } catch {
        // try again on the next tick
    }
}

onMounted(() => {
    options.load('operators')
    poll()
    timer = setInterval(poll, 3000)
})
onBeforeUnmount(() => timer && clearInterval(timer))

const form = reactive({ plate_number: '', company_id: undefined as string | undefined, express_type: undefined as string | undefined })
const checking = ref(false)
const submitting = ref(false)
const checked = ref(false)
const trip = ref<Record<string, string | null> | null>(null)
const bus = ref<Record<string, string | number | null> | null>(null)
const forceUpdate = ref(false)
const typeItems = [
    { label: 'Express', value: '1' },
    { label: 'Non-Express', value: '0' },
    { label: 'N/A', value: 'na' },
]
const canSubmit = computed(() => !!form.plate_number.trim() && !!form.company_id && !!form.express_type && (!bus.value || forceUpdate.value))

async function checkTrip() {
    if (!form.plate_number.trim()) return
    checking.value = true
    try {
        const res = await api.get<{ data: { trip: Record<string, string | null> | null; bus: Record<string, string | number | null> | null } }>(
            path('/bus/manual-entry/check-trip'),
            { plate_number: form.plate_number },
        )
        trip.value = res.data.trip
        bus.value = res.data.bus
        checked.value = true
        if (res.data.trip?.company_id && !form.company_id) form.company_id = String(res.data.trip.company_id)
    } finally {
        checking.value = false
    }
}

async function submit() {
    submitting.value = true
    try {
        const res = await api.post<{ data: { message: string } }>(path('/bus/manual-entry'), {
            plate_number: form.plate_number,
            company_id: Number(form.company_id),
            express_type: form.express_type === 'na' ? null : Number(form.express_type),
            force_update: forceUpdate.value,
        })
        toast.add({ title: res.data.message, color: 'success' })
        Object.assign(form, { plate_number: '', company_id: undefined, express_type: undefined })
        checked.value = false
        bus.value = null
        trip.value = null
        forceUpdate.value = false
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Could not register the bus.', color: 'error' })
    } finally {
        submitting.value = false
    }
}
</script>

<template>
    <div class="space-y-4">
        <OpsBreadcrumb title="Manual Bus Entry Dashboard" />
        <UAlert
            color="info"
            variant="soft"
            icon="i-bx-info-circle"
            title="Bus can only enter if there is a trip with the plate number. Please change the trip's plate number if needed."
        />

        <div class="rounded-2xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex items-center justify-between border-b border-(--ops-border) px-6 py-4">
                <h3 class="text-lg font-semibold">Bus Entry Events <span class="text-xs font-normal text-gray-500">(live, every 3 s)</span></h3>
                <UButton label="Clear" color="error" variant="outline" size="xs" @click="events = []" />
            </div>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead class="text-left text-[11px] uppercase tracking-wider text-gray-500">
                        <tr>
                            <th class="px-4 py-3">Input</th>
                            <th class="px-4 py-3">Plate Number</th>
                            <th class="px-4 py-3">Company</th>
                            <th class="px-4 py-3">Trip Time</th>
                            <th class="px-4 py-3">Express Type</th>
                            <th class="px-4 py-3">Status</th>
                            <th class="px-4 py-3">Message</th>
                            <th class="px-4 py-3">Platform Charges</th>
                            <th class="px-4 py-3">Payment Status</th>
                            <th class="px-4 py-3 text-right">Time</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-(--ops-border)">
                        <tr v-for="e in events" :key="e.id">
                            <td class="px-4 py-2.5 font-mono text-xs">{{ e.input || '—' }}</td>
                            <td class="px-4 py-2.5"><UBadge v-if="e.plate_number" :label="e.plate_number" variant="soft" color="neutral" /></td>
                            <td class="px-4 py-2.5">{{ e.company_name || '—' }}</td>
                            <td class="px-4 py-2.5">{{ e.trip_time || '—' }}</td>
                            <td class="px-4 py-2.5">{{ e.express_type || '—' }}</td>
                            <td class="px-4 py-2.5"><UBadge :label="e.status" :color="e.status === 'Success' ? 'success' : 'error'" variant="soft" /></td>
                            <td class="px-4 py-2.5">{{ e.message || '—' }}</td>
                            <td class="px-4 py-2.5">{{ e.platform_charges != null ? 'RM' + e.platform_charges.toFixed(2) : '—' }}</td>
                            <td class="px-4 py-2.5">
                                <UBadge v-if="e.payment_status" :label="e.payment_status === 'paid' ? 'Paid' : 'Unpaid'" :color="e.payment_status === 'paid' ? 'success' : 'neutral'" variant="soft" />
                            </td>
                            <td class="whitespace-nowrap px-4 py-2.5 text-right text-xs text-gray-500">{{ e.created_at }}</td>
                        </tr>
                        <tr v-if="events.length === 0">
                            <td colspan="10" class="px-4 py-8 text-center text-gray-500">No events yet</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>

        <div class="rounded-2xl border border-(--ops-border) bg-(--ops-card)">
            <div class="border-b border-(--ops-border) px-6 py-4">
                <h3 class="text-base font-medium">Register Bus for Gate Entry</h3>
            </div>
            <div class="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
                <UFormField label="Bus Type" required>
                    <USelect v-model="form.express_type" :items="typeItems" placeholder="Select type..." class="w-full" />
                </UFormField>
                <UFormField label="Operator" required>
                    <USelectMenu v-model="form.company_id" :items="options.operators.value" value-key="value" placeholder="Select operator..." class="w-full" />
                </UFormField>
                <UFormField label="Plate Number" required class="md:col-span-2">
                    <div class="flex gap-2">
                        <UInput v-model="form.plate_number" placeholder="e.g. ABC1234" class="w-full" @keyup.enter="checkTrip" />
                        <UButton label="Check" icon="i-bx-search" color="neutral" variant="outline" :loading="checking" @click="checkTrip" />
                    </div>
                </UFormField>
            </div>
            <div v-if="checked" class="space-y-3 px-6 pb-6">
                <UAlert v-if="trip" color="success" variant="soft" title="Trip Found"
                    :description="`${trip.trip_no || '—'} · ${trip.company_name || '—'} · ${trip.date} ${trip.time} · ${trip.status_text}`" />
                <UAlert v-else color="warning" variant="soft" title="No trip found for this plate number" />
                <div v-if="bus" class="rounded-xl border border-yellow-300 bg-yellow-50 p-4 text-sm dark:border-yellow-800 dark:bg-yellow-900/20">
                    <p class="font-semibold">Bus Already Registered</p>
                    <p>Plate <strong>{{ bus.plate_number }}</strong>: operator <strong>{{ bus.company_name || 'Unknown' }}</strong>, type <strong>{{ bus.express_type_text }}</strong>.</p>
                    <UCheckbox v-model="forceUpdate" class="mt-2" label="Force update operator and bus type" />
                </div>
            </div>
            <div class="border-t border-(--ops-border) px-6 py-4">
                <UButton label="Register Bus" icon="i-bx-check" :loading="submitting" :disabled="!canSubmit" @click="submit" />
            </div>
        </div>
    </div>
</template>
