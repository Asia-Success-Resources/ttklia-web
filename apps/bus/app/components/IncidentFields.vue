<script lang="ts">
// The incident report's fields (new report page and the Edit modal): when, the bus (plate, operator, driver), what
// happened (category, where, description), and the Transportation Hub incident report form's reporting part (user,
// 19 Dec 2026, Research/INCIDENT REPORT.docx): who it was reported to and who is reporting it. User, 22 Dec 2026: no police
// report, IC number or phone number; "Reported by" is the signed-in account's name (the API sets it), shown read-only.
// Plate numbers are normalised by the API (upper case, no spaces).
export interface IncidentDraft {
    occurred_at: string
    plate_no: string
    company_id: string | undefined
    driver_name: string
    category: string
    location: string
    description: string
    reported_to: string
    reporter_name: string
    reporter_position: string
}

export function emptyIncidentDraft(): IncidentDraft {
    return {
        occurred_at: '', plate_no: '', company_id: undefined, driver_name: '', category: '', location: '', description: '',
        reported_to: '', reporter_name: '', reporter_position: '',
    }
}

/** The body POST / PATCH /bus/incidents takes; empty fields go as null. */
export function incidentPayload(d: IncidentDraft) {
    const v = (s: string) => s.trim() || null
    return {
        occurred_at: d.occurred_at.replace('T', ' '), plate_no: d.plate_no, company_id: d.company_id ? Number(d.company_id) : null,
        driver_name: v(d.driver_name), category: d.category, location: v(d.location), description: d.description,
        reported_to: v(d.reported_to), reporter_position: v(d.reporter_position),
    }
}
</script>

<script setup lang="ts">
const props = defineProps<{
    categories: { value: string; label: string }[]
    operators: { label: string; value: string }[]
    fieldError: (field: string) => string | null | undefined
}>()
const d = defineModel<IncidentDraft>({ required: true })
</script>

<template>
    <div class="space-y-6">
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
            <OpsFormField label="Location of incident" :error="props.fieldError('location')">
                <UInput v-model="d.location" maxlength="120" placeholder="Platform, bay, gate…" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Details of incident" required full :error="props.fieldError('description')">
                <UTextarea v-model="d.description" :rows="4" maxlength="5000" placeholder="What the crew did, who saw it, what was said…" class="w-full" />
            </OpsFormField>
        </div>

        <div>
            <h4 class="mb-3 text-sm font-semibold text-highlighted">Reporting</h4>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <OpsFormField label="Incident reported to" :error="props.fieldError('reported_to')">
                    <UInput v-model="d.reported_to" maxlength="120" placeholder="Name of the person told" class="w-full" />
                </OpsFormField>
                <div class="hidden sm:block" />
                <OpsFormField label="Reported by" help="The account that reports it.">
                    <UInput :model-value="d.reporter_name" disabled class="w-full" />
                </OpsFormField>
                <OpsFormField label="Position" :error="props.fieldError('reporter_position')">
                    <UInput v-model="d.reporter_position" maxlength="80" placeholder="e.g. Team leader" class="w-full" />
                </OpsFormField>
            </div>
        </div>
    </div>
</template>
