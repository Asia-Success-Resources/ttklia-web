<script setup lang="ts">
import type { DriverRow } from '~/utils/rideDrivers'

// Edit a driver's details, with the fields of v2's driver form: account, licence and PSV (number and expiry), address
// and emergency contact. The phone number is the driver's sign-in and is shown only; the IC number is kept as a hash.
// A name, email, licence or PSV saved here is no longer changed by old Teeko (legacy:sync-teeko).
// GET /ops/w/{workspace}/drivers/{id}, PATCH …/{id}. Permission: ride.drivers.read / write (doc 27).
interface DriverDetails extends DriverRow {
    email: string | null
    licence_no: string | null
    address_text: string | null
    emergency_contact_name: string | null
    emergency_contact_relationship: string | null
    emergency_contact_phone: string | null
}

const emit = defineEmits<{ saved: [] }>()
const api = useRideApi()
const toast = useToast()
const LANGUAGES = ['malay', 'english', 'chinese', 'tamil'].map((l) => ({ label: statusLabel(l), value: l }))

const { form, fieldError, show, submit } = useFormModal(() => ({
    id: 0, phone_e164: '', name: '', email: '', driver_no: '', languages: [] as string[],
    licence_no: '', licence_class: '', licence_expires_on: '', psv_no: '', psv_expires_on: '',
    address_text: '', emergency_contact_name: '', emergency_contact_relationship: '', emergency_contact_phone: '',
}))

async function open(row: DriverRow) {
    try {
        const d = (await api.get<{ data: DriverDetails }>(`/drivers/${row.id}`)).data
        show({
            id: d.id, phone_e164: d.phone_e164 ?? '', name: d.name ?? '', email: d.email ?? '', driver_no: d.driver_no ?? '', languages: d.languages,
            licence_no: d.licence_no ?? '', licence_class: d.licence_class ?? '', licence_expires_on: d.licence_expires_on ?? '',
            psv_no: d.psv_no ?? '', psv_expires_on: d.psv_expires_on ?? '', address_text: d.address_text ?? '',
            emergency_contact_name: d.emergency_contact_name ?? '', emergency_contact_relationship: d.emergency_contact_relationship ?? '',
            emergency_contact_phone: d.emergency_contact_phone ?? '',
        })
    } catch (e) {
        toast.add({ title: rideError(e, 'Unable to load the driver'), color: 'error' })
    }
}
defineExpose({ open })

async function save() {
    const ok = await submit(({ id, phone_e164: _phone, name, languages, ...rest }) =>
        // An emptied field is cleared.
        api.patch(`/drivers/${id}`, { name, languages, ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v || null])) }))
    if (ok) {
        toast.add({ title: `${form.data.name} saved`, color: 'success' })
        emit('saved')
    }
}
</script>

<template>
    <OpsFormModal v-model:open="form.open" title="Edit Driver" :saving="form.saving" :error="form.error" submit-label="Save Driver" @submit="save">
        <OpsFormField label="Name" required :error="fieldError('name')"><UInput v-model="form.data.name" maxlength="160" class="w-full" /></OpsFormField>
        <OpsFormField label="Phone (sign-in, cannot be changed)"><UInput v-model="form.data.phone_e164" disabled class="w-full" /></OpsFormField>
        <OpsFormField label="Email" :error="fieldError('email')"><UInput v-model="form.data.email" type="email" class="w-full" /></OpsFormField>
        <OpsFormField label="Driver code" :error="fieldError('driver_no')"><UInput v-model="form.data.driver_no" maxlength="20" class="w-full uppercase" /></OpsFormField>
        <OpsFormField label="Licence number" :error="fieldError('licence_no')"><UInput v-model="form.data.licence_no" maxlength="60" class="w-full" /></OpsFormField>
        <OpsFormField label="Licence expiry" :error="fieldError('licence_expires_on')"><AppDateInput v-model="form.data.licence_expires_on" clearable class="w-full" /></OpsFormField>
        <OpsFormField label="Licence class" full :error="fieldError('licence_class')"><UInput v-model="form.data.licence_class" maxlength="20" placeholder="D, E, GDL…" class="w-full" /></OpsFormField>
        <OpsFormField label="PSV number" :error="fieldError('psv_no')"><UInput v-model="form.data.psv_no" maxlength="60" class="w-full" /></OpsFormField>
        <OpsFormField label="PSV expiry" :error="fieldError('psv_expires_on')"><AppDateInput v-model="form.data.psv_expires_on" clearable class="w-full" /></OpsFormField>
        <OpsFormField label="Address" full :error="fieldError('address_text')"><UInput v-model="form.data.address_text" maxlength="255" class="w-full" /></OpsFormField>
        <OpsFormField label="Emergency contact name" :error="fieldError('emergency_contact_name')"><UInput v-model="form.data.emergency_contact_name" maxlength="160" class="w-full" /></OpsFormField>
        <OpsFormField label="Emergency contact phone" :error="fieldError('emergency_contact_phone')"><UInput v-model="form.data.emergency_contact_phone" maxlength="20" class="w-full" /></OpsFormField>
        <OpsFormField label="Relationship" full :error="fieldError('emergency_contact_relationship')"><UInput v-model="form.data.emergency_contact_relationship" maxlength="40" class="w-full" /></OpsFormField>
        <OpsFormField label="Languages" full :error="fieldError('languages')"><UCheckboxGroup v-model="form.data.languages" :items="LANGUAGES" orientation="horizontal" /></OpsFormField>
    </OpsFormModal>
</template>
