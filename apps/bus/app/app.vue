<script setup lang="ts">
// Sidebar counts for pending top-up requests and bus registrations: loaded once the user and workspace are known, then every minute.
const { loaded } = useMe()
const { slug } = useWorkspace()
const topUps = useTopUpPendingCount()
const registrations = useRegistrationPendingCount()
const refresh = () => Promise.all([topUps.refresh(), registrations.refresh()])
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    watch([loaded, slug], () => refresh(), { immediate: true })
    timer = setInterval(() => refresh(), 60_000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
    <NuxtLayout>
        <NuxtPage />
    </NuxtLayout>
</template>
