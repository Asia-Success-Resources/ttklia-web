<script setup lang="ts">
// Create Bus Type, as ttklia-v2 (bus-types/create.blade.php with BusTypeForm.vue). POST /ops/w/{ws}/seat-layouts.
// Permission: bus.seat_layouts.write.
useHead({ title: 'Create Bus Type' })

const { resolveTo } = useOpsShell()
const busTypes = useBusTypes()
const toast = useStatusToast()
const draft = ref(busTypeDraft())
const busy = ref(false)
const errors = ref<Record<string, string[]>>({})

async function submit() {
    busy.value = true
    errors.value = {}
    try {
        const saved = await busTypes.create(draft.value)
        toast.success('Bus type created.')
        await navigateTo(resolveTo(`/seat-layouts/${saved.id}`))
    } catch (e) {
        const p = busTypeProblem(e, 'Unable to create the bus type.')
        errors.value = p.errors
        toast.error('Error!', p.message)
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <div>
        <OpsBreadcrumb title="Create Bus Type" :parent="{ label: 'Bus Types', to: resolveTo('/seat-layouts') }" />
        <BusTypeForm v-model="draft" :is-edit="false" :busy="busy" :errors="errors" @submit="submit" />
    </div>
</template>
