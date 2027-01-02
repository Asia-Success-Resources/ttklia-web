<script setup lang="ts">
// Month field, looking and working as AppDateInput: shows MM/YYYY, the model is YYYY-MM.
const model = defineModel<string>({ default: '' })
</script>

<template>
    <AppDateInput :model-value="model" month @update:model-value="(v) => (model = v ?? '')" />
</template>
