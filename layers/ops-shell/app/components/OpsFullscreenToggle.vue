<script setup lang="ts">
// Full screen (user, 11/12/2026: fleet app): the header button and F11 put the whole app in full screen through the
// browser's Fullscreen API; the button, F11 or Esc leave it. Shown when app.config ops.fullscreen is on.
const active = ref(false)

async function toggle() {
    if (!import.meta.client) return
    try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
    } catch {
        // The browser refused (no user gesture, or full screen not allowed): leave the page as it is.
    }
}

function sync() {
    active.value = !!document.fullscreenElement
}

function onKey(e: KeyboardEvent) {
    if (e.key !== 'F11') return
    e.preventDefault()
    toggle()
}

onMounted(() => {
    sync()
    document.addEventListener('fullscreenchange', sync)
    window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
    document.removeEventListener('fullscreenchange', sync)
    window.removeEventListener('keydown', onKey)
})
</script>

<template>
    <UTooltip :text="active ? 'Exit full screen (F11)' : 'Full screen (F11)'">
        <UButton
            :icon="active ? 'i-bx-fullscreen-exit' : 'i-bx-fullscreen'"
            color="neutral"
            variant="ghost"
            :aria-label="active ? 'Exit full screen' : 'Full screen'"
            @click="toggle"
        />
    </UTooltip>
</template>
