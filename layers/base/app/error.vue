<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
// 403: no access, or a page or link whose time limit has passed (the message says which).
const TITLES: Record<number, string> = { 403: 'Access closed', 404: 'Not found', 503: 'Unavailable for a moment' }
const retry = () => window.location.reload()
const title = computed(() => TITLES[props.error.statusCode ?? 0] ?? 'Something went wrong')
</script>

<template>
    <UApp :toaster="{ position: 'top-right' }">
        <div class="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
            <p class="text-6xl font-semibold text-primary">{{ error.statusCode }}</p>
            <h1 class="text-xl font-medium">{{ title }}</h1>
            <p class="max-w-md text-sm text-muted">{{ error.message }}</p>
            <UButton v-if="error.statusCode === 503" label="Try again" icon="i-bx-refresh-cw" @click="retry" />
            <UButton v-else label="Back" icon="i-bx-arrow-left" @click="clearError({ redirect: '/' })" />
        </div>
    </UApp>
</template>
