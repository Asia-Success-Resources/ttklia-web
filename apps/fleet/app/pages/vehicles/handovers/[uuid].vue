<script setup lang="ts">
// One vehicle's collection report (`new` to start one), its return report (?return=1) and, once it is back, its delivery
// order. GET/POST/PATCH /fleet/handovers, POST …/{uuid}/return, PUT …/{uuid}/delivery-order.
// Permission: fleet.drivers_today.read / write.
const route = useRoute()
const api = useFleetApi()
const toast = useToast()
const { me, can } = useMe()
const options = useFleetOptions()
const canWrite = computed(() => can('fleet.drivers_today.write'))
const isNew = computed(() => route.params.uuid === 'new')

const handover = ref<Handover | null>(null)
const loadError = ref('')
const saving = ref(false)
const errors = ref<Record<string, string[]>>({})
const formError = ref('')
const fieldError = (f: string) => errors.value[f]?.[0]

const vehicleId = ref<number | undefined>()
const report = ref<HandoverReport | null>(null)
const order = ref<DeliveryOrder>({ checks: [] })
const returning = computed(() => !!handover.value && !handover.value.returned_at && route.query.return === '1')
const vehicles = computed(() => {
    const fleet = new Set(options.vehicles.rows.value.filter((v) => ['van', 'mpv', 'car'].includes(v.type)).map((v) => v.id))
    return options.items.vehicles.value.filter((v) => fleet.has(v.value))
})
/** The chosen vehicle's paper form: vans have their own. Null until the vehicle is chosen. */
const newForm = computed<HandoverForm | null>(() => {
    const type = options.vehicles.rows.value.find((v) => v.id === vehicleId.value)?.type
    return type ? (type === 'van' ? 'van' : 'limo') : null
})
// Marks and ticks belong to one form's drawings and list, so they start again when the form changes.
watch([newForm, report], () => {
    const r = report.value
    if (isNew.value && r && newForm.value && r.form !== newForm.value) report.value = { ...r, form: newForm.value, marks: [], items: {}, jobs: [] }
})
useHead({ title: () => (handover.value ? handover.value.vehicle.plate_no : 'Collect vehicle') })

const blank = (): HandoverReport => ({
    at: toLocalInput(new Date().toISOString()), location: '', purpose: '', mileage: null, fuel: null, marks: [], items: {}, exterior: null, interior: null, jobs: [], symptoms: '', remarks: '',
    person_name: '', person_ic: '', staff_name: me.value?.name ?? '', person_signature: null, staff_signature: null,
})
function fill() {
    const h = handover.value
    errors.value = {}
    formError.value = ''
    if (!h) report.value = blank()
    else if (returning.value) report.value = { ...blank(), form: h.collection.form, person_name: h.person_name, person_ic: h.collection.person_ic }
    else if (!h.returned_at) report.value = { ...JSON.parse(JSON.stringify(h.collection)), items: { ...h.collection.items }, at: toLocalInput(h.collected_at) }
    else report.value = null
    order.value = JSON.parse(JSON.stringify(h?.delivery_order ?? { checks: [] }))
}
onMounted(async () => {
    if (isNew.value) {
        options.vehicles.load()
        if (route.query.vehicle) vehicleId.value = Number(route.query.vehicle)
    } else {
        try {
            handover.value = (await api.get<{ data: Handover }>(`/fleet/handovers/${route.params.uuid}`)).data
        } catch (e) {
            loadError.value = fleetError(e, 'Unable to load the report')
            return
        }
    }
    fill()
})
watch(() => route.query.return, fill)

async function send(run: () => Promise<{ data: Handover }>, done: string) {
    saving.value = true
    errors.value = {}
    formError.value = ''
    try {
        handover.value = (await run()).data
        toast.add({ title: done, color: 'success' })
        return true
    } catch (e) {
        errors.value = (e as { data?: { errors?: Record<string, string[]> } }).data?.errors ?? {}
        formError.value = fleetError(e)
        return false
    } finally {
        saving.value = false
    }
}
async function save() {
    const r = report.value!
    const body = { ...r, at: `${r.at.slice(0, 16)}:00+08:00`, mileage: typeof r.mileage === 'number' ? r.mileage : null }
    const id = route.params.uuid
    if (returning.value) {
        if (await send(() => api.post(`/fleet/handovers/${id}/return`, body), 'Vehicle returned')) await navigateTo(`/vehicles/handovers/${id}`, { replace: true })
    } else if (isNew.value) {
        if (await send(() => api.post('/fleet/handovers', { ...body, vehicle_id: vehicleId.value }), 'Collection saved')) await navigateTo(`/vehicles/handovers/${handover.value!.uuid}`, { replace: true })
    } else await send(() => api.patch(`/fleet/handovers/${id}`, body), 'Collection saved')
}
const saveOrder = () => send(() => api.put(`/fleet/handovers/${route.params.uuid}/delivery-order`, order.value), 'Delivery order saved')
function tick(key: string, on: boolean) {
    order.value.checks = on ? [...order.value.checks, key] : order.value.checks.filter((k) => k !== key)
}
const printLink = (form: string) => ({ path: '/vehicles/handovers/print', query: { id: String(route.params.uuid), form } })
const title = computed(() => {
    if (!handover.value) return 'Collect vehicle'
    return `${handover.value.vehicle.plate_no} · ${returning.value ? 'Return report' : handover.value.returned_at ? 'Delivery order' : 'Collection report'}`
})
</script>

<template>
    <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2">
                <UButton icon="i-bx-arrow-left" color="neutral" variant="ghost" aria-label="Back to the list" to="/vehicles/handovers" />
                <div>
                    <h1 class="text-2xl font-bold">{{ title }}</h1>
                    <p v-if="handover" class="text-sm text-(--gm-text-soft)">
                        {{ handover.vehicle.model }} · {{ handover.person_name }} · out {{ formatDateTime(handover.collected_at) }}{{ handover.returned_at ? ` · back ${formatDateTime(handover.returned_at)}` : '' }}
                    </p>
                </div>
            </div>
            <div v-if="handover" class="flex flex-wrap gap-2">
                <UButton label="Collection report" icon="i-bx-printer" color="neutral" variant="outline" :to="printLink('collection')" target="_blank" />
                <template v-if="handover.returned_at">
                    <UButton label="Return report" icon="i-bx-printer" color="neutral" variant="outline" :to="printLink('return')" target="_blank" />
                    <UButton label="Delivery order" icon="i-bx-printer" :to="printLink('do')" target="_blank" />
                </template>
                <UButton v-else-if="canWrite && !returning" label="Return vehicle" icon="i-bx-undo" :to="{ query: { return: '1' } }" />
            </div>
        </div>

        <UAlert v-if="loadError" color="error" variant="soft" :title="loadError" />

        <form v-else-if="report" class="space-y-6 rounded-lg border border-(--ops-border) bg-(--ops-card) p-5" @submit.prevent="save">
            <OpsFormField v-if="isNew" label="Vehicle" required :error="fieldError('vehicle_id')">
                <USelectMenu v-model="vehicleId" :items="vehicles" value-key="value" placeholder="Choose a van or limo" class="w-full max-w-md" />
            </OpsFormField>
            <fieldset v-if="!isNew || report.form" :disabled="!canWrite">
                <HandoverReportForm
                    :key="`${returning ? 'return' : 'collection'}-${report.form}`" v-model="report" :kind="returning ? 'return' : 'collection'" :error="fieldError"
                    :before="returning ? handover?.collection.marks : undefined"
                />
            </fieldset>
            <UAlert v-if="formError" color="error" variant="soft" :title="formError" />
            <div v-if="canWrite && (!isNew || report.form)" class="flex justify-end">
                <UButton type="submit" size="lg" :loading="saving" :label="returning ? 'Save return and make delivery order' : 'Save collection report'" />
            </div>
        </form>

        <form v-else-if="handover?.do_no" class="space-y-6 rounded-lg border border-(--ops-border) bg-(--ops-card) p-5 text-sm" @submit.prevent="saveOrder">
            <p class="text-lg font-semibold">D/O No: {{ handover.do_no }}</p>
            <fieldset :disabled="!canWrite" class="space-y-6">
                <URadioGroup :model-value="order.type ?? undefined" :items="DO_TYPES" orientation="horizontal" @update:model-value="order.type = String($event)" />
                <div class="grid gap-4 sm:grid-cols-2">
                    <OpsFormField v-for="[key, label] in DO_FIELDS" :key="key" :label="label" :error="fieldError(key)">
                        <UInput :model-value="(order[key] as string | null) ?? ''" class="w-full" @update:model-value="order[key] = String($event) || null" />
                    </OpsFormField>
                </div>
                <div class="grid gap-2 sm:grid-cols-2">
                    <div v-for="(col, c) in DO_CHECKS" :key="c" class="space-y-2">
                        <UCheckbox v-for="[key, label] in col" :key="key" :model-value="order.checks.includes(key)" :label="label" @update:model-value="tick(key, $event === true)" />
                    </div>
                </div>
            </fieldset>
            <UAlert v-if="formError" color="error" variant="soft" :title="formError" />
            <div v-if="canWrite" class="flex justify-end"><UButton type="submit" size="lg" :loading="saving" label="Save delivery order" /></div>
        </form>
    </div>
</template>
