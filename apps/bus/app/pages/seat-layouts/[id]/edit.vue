<script setup lang="ts">
// Edit Bus Type, as ttklia-v2 (bus-types/edit.blade.php with BusTypeForm.vue): Update, and Delete Bus Type (refused
// while trips, buses or routes use it). PATCH / DELETE /ops/w/{ws}/seat-layouts/{id}. Permission: bus.seat_layouts.write.
useHead({ title: 'Edit Bus Type' })

const route = useRoute()
const id = computed(() => String(route.params.id))
const { resolveTo } = useOpsShell()
const busTypes = useBusTypes()
const toast = useStatusToast()
const draft = ref(busTypeDraft())
const loaded = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)
const errors = ref<Record<string, string[]>>({})

onMounted(async () => {
    try {
        draft.value = busTypeDraft(await busTypes.get(id.value))
        loaded.value = true
    } catch (e) {
        error.value = busTypeProblem(e, 'Unable to load the bus type.').message
    }
})

async function submit() {
    busy.value = true
    errors.value = {}
    try {
        await busTypes.update(id.value, draft.value)
        toast.success('Bus type updated.')
        await navigateTo(resolveTo(`/seat-layouts/${id.value}`))
    } catch (e) {
        const p = busTypeProblem(e, 'Unable to update the bus type.')
        errors.value = p.errors
        toast.error('Error!', p.message)
    } finally {
        busy.value = false
    }
}

async function remove() {
    if (!confirm('Are you sure you want to delete this bus type? This action cannot be undone.')) return
    try {
        await busTypes.remove(id.value)
        toast.success('Bus type deleted.')
        await navigateTo(resolveTo('/seat-layouts'))
    } catch (e) {
        toast.error('Error!', busTypeProblem(e, 'Unable to delete the bus type.').message)
    }
}
</script>

<template>
    <div>
        <OpsBreadcrumb title="Edit Bus Type" :parent="{ label: 'Bus Types', to: resolveTo('/seat-layouts') }" />
        <UAlert v-if="error" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />
        <BusTypeForm v-if="loaded" v-model="draft" :is-edit="true" :busy="busy" :errors="errors" @submit="submit" @delete="remove" />
    </div>
</template>
