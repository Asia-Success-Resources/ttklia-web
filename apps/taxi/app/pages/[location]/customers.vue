<script setup lang="ts">
// Customers moved to Global for every workspace (user, 16 Dec 2026): this address (old links, bookmarks) opens
// admin.ttklia.com/global/customers instead.
useHead({ title: 'Customers' })
definePageMeta({ layout: false })
const target = useAppAddress().appAddress('admin', '/global/customers')
onMounted(() => {
    if (target) window.location.replace(target)
})
</script>

<template>
    <div class="flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-muted">
        <p>Customers are now in Global.</p>
        <UButton v-if="target" :to="target" external label="Open Global customers" />
    </div>
</template>
