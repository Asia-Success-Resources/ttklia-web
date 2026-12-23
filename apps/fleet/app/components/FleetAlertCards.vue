<script setup lang="ts">
// The newest alerts as cards over the map, as on TrackExtreme's screen: Locate, sound on or off, close one or all.
const props = defineProps<{ alerts: TrackAlert[]; sound: boolean }>()
const emit = defineEmits<{ 'locate': [alert: TrackAlert]; 'close': [ids: string[]]; 'hide': []; 'update:sound': [on: boolean] }>()
const SHOWN = 3
const cards = computed(() => props.alerts.slice(0, SHOWN))
const more = computed(() => props.alerts.length - cards.value.length)
</script>

<template>
    <div v-if="alerts.length" role="log" aria-label="New alerts" class="flex w-68 max-w-full flex-col gap-2 text-xs">
        <article v-for="a in cards" :key="a.id" class="rounded border-l-4 border-red-600 bg-red-50 px-3 py-2 text-gray-800 shadow-md dark:bg-red-950 dark:text-gray-100">
            <header class="flex items-center gap-1.5 text-red-700 dark:text-red-300">
                <UIcon name="i-bx-bell" class="size-4 shrink-0" /><h2 class="min-w-0 flex-1 truncate text-[13px] font-semibold" :title="a.type">{{ alertKind(a.type) }}</h2>
                <button type="button" class="text-gray-500 hover:text-red-700" :aria-label="`Close the alert of ${a.plate_no}`" @click="emit('close', [a.id])"><UIcon name="i-bx-x" class="block size-4" /></button>
            </header>
            <p class="mt-1.5 flex items-center gap-1"><UIcon name="i-bx-truck" class="size-3.5" /><strong>{{ a.plate_no }}</strong><span class="text-gray-500 dark:text-gray-400">{{ a.tracker_id }}</span></p>
            <p class="mt-1.5 flex justify-between gap-2">
                <span class="flex items-center gap-1"><UIcon name="i-bx-clock" class="size-3.5" />{{ formatDateTime(a.at) }}</span>
                <span class="flex items-center gap-1"><UIcon name="i-bx-tachometer" class="size-3.5" />{{ a.speed_kmh ?? '—' }} km/h</span>
            </p>
            <footer class="mt-2 flex justify-between border-t border-red-200 pt-2 dark:border-red-900">
                <UButton size="xs" color="neutral" variant="outline" icon="i-bx-crosshair" label="Locate" @click="emit('locate', a)" />
                <UButton size="xs" color="neutral" variant="outline" :icon="sound ? 'i-bx-volume-full' : 'i-bx-volume-mute'" :aria-label="sound ? 'Turn the alert sound off' : 'Turn the alert sound on'" @click="emit('update:sound', !sound)" />
            </footer>
        </article>
        <div class="flex items-center rounded bg-amber-50 px-3 py-1.5 text-gray-800 shadow-md dark:bg-amber-950 dark:text-gray-100">
            <button type="button" class="flex flex-1 items-center gap-1.5 font-semibold hover:underline" @click="emit('close', alerts.map((a) => a.id))"><UIcon name="i-bx-x-circle" class="size-4" />Close All<span v-if="more" class="font-normal">({{ more }} more)</span></button>
            <button type="button" aria-label="Stop showing alert cards" title="Stop showing alert cards" @click="emit('hide')"><UIcon name="i-bx-eye-slash" class="block size-4" /></button>
        </div>
    </div>
</template>
