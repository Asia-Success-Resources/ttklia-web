<script setup lang="ts">
// The confirm popup of useDeleteAction: title, what will happen, the API's refusal if any, Cancel and Delete.
const props = defineProps<{ action: ReturnType<typeof useDeleteAction> }>()
const s = props.action.state
</script>

<template>
    <UModal v-model:open="s.open" :title="s.title" :ui="{ overlay: 'bg-black/50' }">
        <template #body>
            <p class="text-sm">{{ s.message }}</p>
            <UAlert v-if="s.error" class="mt-3" color="error" variant="soft" icon="i-bx-block" :title="s.error" />
        </template>
        <template #footer>
            <div class="flex w-full justify-end gap-2">
                <UButton label="Cancel" color="neutral" variant="outline" :disabled="s.busy" @click="s.open = false" />
                <UButton label="Delete" color="error" icon="i-bx-trash" :loading="s.busy" @click="props.action.confirm()" />
            </div>
        </template>
    </UModal>
</template>
