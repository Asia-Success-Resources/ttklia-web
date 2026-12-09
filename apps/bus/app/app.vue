<script setup lang="ts">
// Sidebar count for pending top-up requests: loaded once the user and workspace are known, then every minute.
const { loaded } = useMe()
const { slug } = useWorkspace()
const topUps = useTopUpPendingCount()
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    watch([loaded, slug], () => topUps.refresh(), { immediate: true })
    timer = setInterval(() => topUps.refresh(), 60_000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
    <NuxtLayout>
        <NuxtPage />
    </NuxtLayout>
</template>
