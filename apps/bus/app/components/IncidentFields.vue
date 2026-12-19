<script lang="ts">
// The incident report's fields (new report page and the Edit modal): when, the bus (plate, operator, driver), what
// happened (category, where, description), and the Transportation Hub incident report form's reporting part (user,
// 19 Dec 2026, Research/INCIDENT REPORT.docx): who it was reported to, the police report and who is reporting it.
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
    police_report_date: string
    police_report_no: string
    reporter_name: string
    reporter_position: string
    reporter_ic: string
    reporter_phone: string
}

export function emptyIncidentDraft(): IncidentDraft {
    return {
        occurred_at: '', plate_no: '', company_id: undefined, driver_name: '', category: '', location: '', description: '',
        reported_to: '', police_report_date: '', police_report_no: '', reporter_name: '', reporter_position: '', reporter_ic: '', reporter_phone: '',
    }
}

/** The body POST / PATCH /bus/incidents takes; empty fields go as null. */
export function incidentPayload(d: IncidentDraft) {
    const v = (s: string) => s.trim() || null
    return {
        occurred_at: d.occurred_at.replace('T', ' '), plate_no: d.plate_no, company_id: d.company_id ? Number(d.company_id) : null,
        driver_name: v(d.driver_name), category: d.category, location: v(d.location), description: d.description,
        reported_to: v(d.reported_to), police_report_date: v(d.police_report_date), police_report_no: v(d.police_report_no),
        reporter_name: v(d.reporter_name), reporter_position: v(d.reporter_position), reporter_ic: v(d.reporter_ic), reporter_phone: v(d.reporter_phone),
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
                <OpsFormField label="Police report: date report made" :error="props.fieldError('police_report_date')">
                    <UInput v-model="d.police_report_date" type="date" class="w-full" />
                </OpsFormField>
                <OpsFormField label="Police report number" :error="props.fieldError('police_report_no')">
                    <UInput v-model="d.police_report_no" maxlength="60" class="w-full" />
                </OpsFormField>
                <OpsFormField label="Reported by" :error="props.fieldError('reporter_name')">
                    <UInput v-model="d.reporter_name" maxlength="120" class="w-full" />
                </OpsFormField>
                <OpsFormField label="Position" :error="props.fieldError('reporter_position')">
                    <UInput v-model="d.reporter_position" maxlength="80" placeholder="e.g. Team leader" class="w-full" />
                </OpsFormField>
                <OpsFormField label="IC number" :error="props.fieldError('reporter_ic')">
                    <UInput v-model="d.reporter_ic" maxlength="20" class="w-full" />
                </OpsFormField>
                <OpsFormField label="Phone number" :error="props.fieldError('reporter_phone')">
                    <UInput v-model="d.reporter_phone" maxlength="20" type="tel" class="w-full" />
                </OpsFormField>
            </div>
        </div>
    </div>
</template>
