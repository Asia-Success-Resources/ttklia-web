<script setup lang="ts">
// The incident report's fields (new report page and the Edit modal): when, the bus (plate, operator, driver), what
// happened (category, where, description). Plate numbers are normalised by the API (upper case, no spaces).
export interface IncidentDraft {
    occurred_at: string
    plate_no: string
    company_id: string | undefined
    driver_name: string
    category: string
    location: string
    description: string
}

const props = defineProps<{
    categories: { value: string; label: string }[]
    operators: { label: string; value: string }[]
    fieldError: (field: string) => string | null | undefined
}>()
const d = defineModel<IncidentDraft>({ required: true })
</script>

<template>
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <OpsFormField label="When it happened" required :error="props.fieldError('occurred_at')">
            <UInput v-model="d.occurred_at" type="datetime-local" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Bus plate number" required :error="props.fieldError('plate_no')">
            <UInput v-model="d.plate_no" placeholder="e.g. WXY 1234" class="w-full font-mono uppercase" />
        </OpsFormField>
        <OpsFormField label="Operator" :error="props.fieldError('company_id')">
            <USelectMenu v-model="d.company_id" :items="props.operators" value-key="value" placeholder="Found from the plate when registered" class="w-full" clear />
        </OpsFormField>
        <OpsFormField label="Driver name" :error="props.fieldError('driver_name')">
            <UInput v-model="d.driver_name" maxlength="120" class="w-full" />
        </OpsFormField>
        <OpsFormField label="What happened" required :error="props.fieldError('category')">
            <USelect v-model="d.category" :items="props.categories" value-key="value" placeholder="Choose the misconduct" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Where" :error="props.fieldError('location')">
            <UInput v-model="d.location" maxlength="120" placeholder="Platform, bay, gate…" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Description" required full :error="props.fieldError('description')">
            <UTextarea v-model="d.description" :rows="4" maxlength="5000" placeholder="What the crew did, who saw it, what was said…" class="w-full" />
        </OpsFormField>
    </div>
</template>
