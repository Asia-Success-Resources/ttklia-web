<script setup lang="ts">
// Add or edit a tour (ttklia-v2's Tour $createFields), for the Tours list and the tour's page: `open(id?)`, then `saved`.
// GET /tours/{id}, GET /tours/options, POST /tours, PATCH /tours/{id}. Permission: bus.tours.write.
interface Details extends Record<string, unknown> { id: number; name: string; is_active: boolean }
const emit = defineEmits<{ saved: [] }>()

const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const toast = useToast()

const options = ref<{ trip_types: { value: string; label: string }[]; commission_types: { value: string; label: string }[] }>({ trip_types: [], commission_types: [] })
onMounted(async () => {
    try { options.value = (await api.get<{ data: typeof options.value }>(path('/tours/options'))).data } catch { /* the form keeps empty lists */ }
})

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const blank = () => ({
    name: '', description: '', owner_name: '', trip_type: 'one_way_or_return', adult_price_rm: '', child_price_rm: '', senior_price_rm: '',
    total_available: '', daily_limit: '', min_days: '', max_days: '', commission_type: 'none', commission_amount: '',
    start_selling_date: '', start_date: '', end_date: '', is_active: true,
})
const editing = ref<Details | null>(null)
const { form, fieldError, show, submit } = useFormModal(blank)
/** The form for a tour, or a blank one. */
async function open(id?: number) {
    editing.value = null
    if (!id) return show({})
    try {
        const d = (await api.get<{ data: Details }>(path(`/tours/${id}`))).data
        editing.value = d
        show(Object.fromEntries(Object.keys(blank()).map((k) => [k, k === 'is_active' ? d.is_active : str(d[k])])) as ReturnType<typeof blank>)
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to open this tour', color: 'error' })
    }
}
const orNull = (v: string) => (v === '' ? null : v)
async function save() {
    const d = form.data
    const body = {
        ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' && k !== 'name' ? orNull(v.trim()) : v])),
        trip_type: d.trip_type, commission_type: d.commission_type,
    }
    const ok = await submit(() => (editing.value ? api.patch(path(`/tours/${editing.value.id}`), body) : api.post(path('/tours'), body)))
    if (ok) {
        toast.add({ title: editing.value ? `${d.name} saved` : `${d.name} added`, color: 'success' })
        emit('saved')
    }
}

const yesNo = [{ label: 'Active', value: true }, { label: 'Inactive', value: false }]
defineExpose({ open })
</script>

<template>
    <OpsFormModal v-model:open="form.open" :title="editing ? `Edit ${editing.name}` : 'Add Tour'" :saving="form.saving" :error="form.error" submit-label="Save" wide @submit="save">
        <OpsFormField label="Name" required full :error="fieldError('name')"><UInput v-model="form.data.name" maxlength="190" class="w-full" /></OpsFormField>
        <OpsFormField label="Description" full :error="fieldError('description')"><UTextarea v-model="form.data.description" :rows="4" class="w-full" /></OpsFormField>
        <OpsFormField label="Adult Price (RM)" :error="fieldError('adult_price_rm')"><UInput v-model="form.data.adult_price_rm" inputmode="decimal" placeholder="0.00" class="w-full" /></OpsFormField>
        <OpsFormField label="Child Price (RM)" :error="fieldError('child_price_rm')"><UInput v-model="form.data.child_price_rm" inputmode="decimal" placeholder="0.00" class="w-full" /></OpsFormField>
        <OpsFormField label="Senior Price (RM)" :error="fieldError('senior_price_rm')"><UInput v-model="form.data.senior_price_rm" inputmode="decimal" placeholder="0.00" class="w-full" /></OpsFormField>
        <OpsFormField label="Trip Type" :error="fieldError('trip_type')"><USelect v-model="form.data.trip_type" :items="options.trip_types" class="w-full" /></OpsFormField>
        <OpsFormField label="Total Available" :error="fieldError('total_available')"><UInput v-model="form.data.total_available" type="number" min="0" placeholder="No limit" class="w-full" /></OpsFormField>
        <OpsFormField label="Daily Limit (pax)" :error="fieldError('daily_limit')"><UInput v-model="form.data.daily_limit" type="number" min="0" placeholder="No cap" class="w-full" /></OpsFormField>
        <OpsFormField label="Min Days" :error="fieldError('min_days')"><UInput v-model="form.data.min_days" type="number" min="0" class="w-full" /></OpsFormField>
        <OpsFormField label="Max Days" :error="fieldError('max_days')"><UInput v-model="form.data.max_days" type="number" min="0" class="w-full" /></OpsFormField>
        <OpsFormField label="Start Selling Date" :error="fieldError('start_selling_date')"><AppDateInput v-model="form.data.start_selling_date" clearable class="w-full" /></OpsFormField>
        <OpsFormField label="Status" :error="fieldError('is_active')"><USelect v-model="form.data.is_active" :items="yesNo" class="w-full" /></OpsFormField>
        <OpsFormField label="Start Date" :error="fieldError('start_date')"><AppDateInput v-model="form.data.start_date" clearable class="w-full" /></OpsFormField>
        <OpsFormField label="End Date" :error="fieldError('end_date')"><AppDateInput v-model="form.data.end_date" clearable class="w-full" /></OpsFormField>
        <OpsFormField label="Owner Name" :error="fieldError('owner_name')"><UInput v-model="form.data.owner_name" maxlength="190" class="w-full" /></OpsFormField>
        <OpsFormField label="Commission Type" :error="fieldError('commission_type')"><USelect v-model="form.data.commission_type" :items="options.commission_types" class="w-full" /></OpsFormField>
        <OpsFormField label="Commission Amount" :error="fieldError('commission_amount')"><UInput v-model="form.data.commission_amount" inputmode="decimal" placeholder="Blank = no commission" class="w-full" /></OpsFormField>
    </OpsFormModal>
</template>
