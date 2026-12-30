<script setup lang="ts">
// The collection report (`kind` collection) or return report (return), field by field as on paper. A van's follows the van
// Checklist (`form.form` van), the same one both times.
const props = defineProps<{ kind: 'collection' | 'return'; error: (field: string) => string | null | undefined; before?: HandoverMark[] }>()
const form = defineModel<HandoverReport>({ required: true })
const back = computed(() => props.kind === 'return')
const van = computed(() => form.value.form === 'van')
const items = computed(() => (van.value ? VAN_ITEMS : back.value ? RETURN_ITEMS : COLLECTION_ITEMS))
const date = computed({ get: () => form.value.at.slice(0, 10), set: (v) => { form.value.at = `${v}T${form.value.at.slice(11, 16)}` } })
const time = computed({ get: () => form.value.at.slice(11, 16), set: (v) => { form.value.at = `${form.value.at.slice(0, 10)}T${v}` } })
const mark = ref<MarkKind>('scratch')
const CONDITION = [{ label: 'Clean', value: 'clean' }, { label: 'Dirty', value: 'dirty' }]
function setNote(i: number, note: string) {
    form.value.marks = form.value.marks.map((m, n) => (n === i ? { ...m, note: note || null } : m))
}
function tickJob(key: string, on: boolean) {
    const jobs = form.value.jobs ?? []
    form.value.jobs = on ? [...jobs, key] : jobs.filter((k) => k !== key)
}
const FUEL = [0, 1, 2, 3, 4, 5, 6, 7, 8]
</script>

<template>
    <div class="space-y-6 text-sm">
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <OpsFormField :label="back ? 'Date of return' : 'Date of collection'" required :error="props.error('at')"><AppDateInput v-model="date" /></OpsFormField>
            <OpsFormField :label="back ? 'Time of return' : 'Time of collection'" required><UInput v-model="time" type="time" class="w-full" /></OpsFormField>
            <OpsFormField :label="back ? 'Location of return' : 'Location of collection'" :error="props.error('location')"><UInput :model-value="form.location ?? ''" class="w-full" @update:model-value="form.location = String($event)" /></OpsFormField>
            <OpsFormField label="Mileage (km)" :error="props.error('mileage')"><UInput v-model.number="form.mileage" type="number" min="0" class="w-full" /></OpsFormField>
            <OpsFormField v-if="!back" label="Purpose of collection" full :error="props.error('purpose')"><UInput :model-value="form.purpose ?? ''" class="w-full" @update:model-value="form.purpose = String($event)" /></OpsFormField>
        </div>

        <div>
            <div v-if="van" class="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Kind of mark">
                <button
                    v-for="k in MARK_KINDS" :key="k.value" type="button" role="radio" :aria-checked="mark === k.value"
                    class="flex h-9 items-center gap-2 rounded-md border border-(--ops-border) px-3"
                    :class="mark === k.value ? 'bg-primary font-semibold text-white' : 'hover:bg-gray-100 dark:hover:bg-white/5'"
                    @click="mark = k.value"
                >
                    <svg viewBox="-8 -8 16 16" class="size-4" stroke="currentColor" stroke-width="2" :fill="k.solid ? 'currentColor' : 'none'" aria-hidden="true"><path :d="k.path" /></svg>{{ k.label }}
                </button>
            </div>
            <p class="mb-1 text-gray-600 dark:text-gray-300">{{ van ? 'Choose the kind of mark, then' : 'Damage:' }} click the drawing to mark it, click a mark to take it off.<span v-if="props.before?.length"> Grey marks were there at collection.</span></p>
            <div class="max-w-3xl"><HandoverDrawing v-model="form.marks" edit :before="props.before" :form="form.form" :kind="mark" /></div>
            <ul v-if="van && form.marks.length" class="mt-3 max-w-3xl space-y-2">
                <li v-for="(m, i) in form.marks" :key="i" class="flex items-center gap-2">
                    <span class="w-40 shrink-0">{{ markKind(m).label }}, {{ VIEW_LABELS[m.view].toLowerCase() }}</span>
                    <UInput :model-value="m.note ?? ''" maxlength="60" placeholder="Note, e.g. cover missing" :aria-label="`Note for ${markKind(m).label}, ${VIEW_LABELS[m.view]}`" class="flex-1" @update:model-value="setNote(i, String($event))" />
                    <UButton icon="i-bx-x" color="neutral" variant="ghost" aria-label="Remove mark" @click="form.marks = form.marks.filter((_, n) => n !== i)" />
                </li>
            </ul>
        </div>

        <div>
            <p class="mb-1 text-gray-600 dark:text-gray-300">Fuel tank level</p>
            <div class="flex max-w-md" role="radiogroup" aria-label="Fuel tank level">
                <button
                    v-for="f in FUEL" :key="f" type="button" role="radio" :aria-checked="form.fuel === f"
                    class="h-9 flex-1 border border-(--ops-border) text-xs first:rounded-l-md last:rounded-r-md"
                    :class="form.fuel === f ? 'bg-primary font-semibold text-white' : 'hover:bg-gray-100 dark:hover:bg-white/5'"
                    @click="form.fuel = f"
                >{{ fuelText(f) }}</button>
            </div>
        </div>

        <div v-if="van" class="grid max-w-3xl gap-4 sm:grid-cols-2">
            <URadioGroup :model-value="form.exterior ?? undefined" :items="CONDITION" legend="Exterior" orientation="horizontal" @update:model-value="form.exterior = String($event)" />
            <URadioGroup :model-value="form.interior ?? undefined" :items="CONDITION" legend="Interior" orientation="horizontal" @update:model-value="form.interior = String($event)" />
        </div>

        <div>
            <p class="mb-2 text-gray-600 dark:text-gray-300">Tick what is in the vehicle</p>
            <div class="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <template v-for="(col, c) in items" :key="c">
                    <div class="space-y-2"><UCheckbox v-for="[key, label] in col" :key="key" v-model="form.items[key]" :label="label" /></div>
                </template>
            </div>
        </div>

        <template v-if="van">
            <div>
                <p class="mb-2 text-gray-600 dark:text-gray-300">Jobs classification: tick what needs work</p>
                <div class="grid gap-x-6 gap-y-2 sm:grid-cols-3">
                    <div v-for="(col, c) in VAN_JOBS" :key="c" class="space-y-2">
                        <UCheckbox v-for="[key, label] in col" :key="key" :model-value="(form.jobs ?? []).includes(key)" :label="label" @update:model-value="tickJob(key, $event === true)" />
                    </div>
                </div>
            </div>
            <OpsFormField label="Symptom description" :error="props.error('symptoms')"><UTextarea :model-value="form.symptoms ?? ''" :rows="4" class="w-full" @update:model-value="form.symptoms = String($event)" /></OpsFormField>
        </template>

        <OpsFormField label="Remarks" :error="props.error('remarks')"><UTextarea :model-value="form.remarks ?? ''" :rows="2" class="w-full" @update:model-value="form.remarks = String($event)" /></OpsFormField>

        <div class="grid gap-6 lg:grid-cols-2">
            <div class="space-y-3">
                <p class="font-semibold">For Global Marque</p>
                <OpsFormField label="Name" required :error="props.error('staff_name')"><UInput v-model="form.staff_name" class="w-full" /></OpsFormField>
                <OpsFormField label="Signature" :error="props.error('staff_signature')"><SignaturePad v-model="form.staff_signature" /></OpsFormField>
            </div>
            <div class="space-y-3">
                <p class="font-semibold">{{ back ? 'Returned by' : 'Collected by' }}</p>
                <div class="grid gap-3 sm:grid-cols-2">
                    <OpsFormField label="Name" required :error="props.error('person_name')"><UInput v-model="form.person_name" class="w-full" /></OpsFormField>
                    <OpsFormField label="NRIC no." :error="props.error('person_ic')"><UInput :model-value="form.person_ic ?? ''" class="w-full" @update:model-value="form.person_ic = String($event)" /></OpsFormField>
                </div>
                <OpsFormField label="Signature" :error="props.error('person_signature')"><SignaturePad v-model="form.person_signature" /></OpsFormField>
            </div>
        </div>
    </div>
</template>
