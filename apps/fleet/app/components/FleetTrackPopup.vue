<script setup lang="ts">
// The picked vehicle's popup on the map: speed, how long it has been in its state, when, where, and what can be done.
const props = defineProps<{
    vehicle: { id: number; plate_no: string; tracker_id: string | null; recorded_at: string | null; lat: number | null; lng: number | null; speed_kmh: number | null; has_tracker: boolean; job: TrackJob | null; unbooked: boolean }
    live: boolean
    stateLabel: string
    since: string | null
    following: boolean
    canWrite: boolean
}>()
const emit = defineEmits<{ close: []; copy: []; history: []; alerts: []; follow: []; locate: []; tracker: [] }>()
const actions = computed(() => [
    { icon: 'i-bx-history', label: 'History', run: () => emit('history') },
    { icon: 'i-bx-bell', label: 'Alerts', run: () => emit('alerts') },
    { icon: 'i-bx-target', label: props.following ? 'Stop following' : 'Follow on the map', on: props.following, run: () => emit('follow') },
    { icon: 'i-bx-crosshair', label: 'Zoom to the vehicle', run: () => emit('locate') },
    ...(props.canWrite ? [{ icon: 'i-bx-slider', label: 'Change tracker', run: () => emit('tracker') }] : []),
])
const mapUrl = computed(() => `https://www.google.com/maps?q=${props.vehicle.lat},${props.vehicle.lng}`)
</script>

<template>
    <div class="w-64 text-xs text-gray-700">
        <div class="flex items-start justify-between">
            <strong class="text-sm text-gray-900">{{ vehicle.plate_no }}</strong>
            <button type="button" class="text-gray-500 hover:text-gray-900" aria-label="Close" @click="emit('close')"><UIcon name="i-bx-x" class="block size-4" /></button>
        </div>
        <button v-if="vehicle.tracker_id" type="button" class="flex items-center gap-1 text-gray-500 hover:text-gray-900" aria-label="Copy the tracker ID" @click="emit('copy')">{{ vehicle.tracker_id }}<UIcon name="i-bx-copy" class="size-3.5" /></button>
        <p class="mt-2 flex items-center gap-1.5 rounded bg-gray-100 px-2 py-1.5">
            <UIcon name="i-bx-tachometer" class="size-4" /><strong class="text-[13px]">{{ vehicle.speed_kmh ?? '—' }} km/h</strong>
            <UIcon :name="live ? 'i-bx-rss' : 'i-bx-signal-slash'" class="size-4" :class="live ? 'text-green-600' : 'text-gray-400'" />
            <span class="ms-auto rounded bg-gray-200 px-1.5 py-0.5">{{ since ? `${stateLabel} ${since}` : stateLabel }}</span>
        </p>
        <p v-if="vehicle.has_tracker" class="mt-2 flex items-start gap-1" :class="{ 'font-semibold text-red-700': vehicle.unbooked }"><UIcon :name="vehicle.unbooked ? 'i-bx-alert-triangle' : 'i-bx-calendar-check'" class="size-4 shrink-0" />{{ jobText(vehicle) }}</p>
        <p class="mt-2 flex items-center gap-1"><UIcon name="i-bx-clock" class="size-4" />{{ formatDateTime(vehicle.recorded_at) }}</p>
        <a :href="mapUrl" target="_blank" rel="noopener" title="View on Google Maps" class="mt-1 flex items-center gap-1 !text-blue-700 hover:underline"><UIcon name="i-bx-location" class="size-4" />{{ vehicle.lat?.toFixed(4) }}, {{ vehicle.lng?.toFixed(4) }}</a>
        <div class="mt-3 flex gap-1.5 border-t border-gray-200 pt-3">
            <button v-for="a in actions" :key="a.label" type="button" :title="a.label" :aria-label="a.label" :aria-pressed="a.on" class="grid h-7 flex-1 place-items-center rounded border" :class="a.on ? 'border-green-600 bg-green-50 text-green-700' : 'border-gray-300 text-gray-700 hover:bg-gray-100'" @click="a.run()"><UIcon :name="a.icon" class="size-4" /></button>
            <NuxtLink :to="`/vehicles/${vehicle.id}`" title="Vehicle page" aria-label="Vehicle page" class="grid h-7 flex-1 place-items-center rounded border border-gray-300 !text-blue-700 hover:bg-gray-100"><UIcon name="i-bx-arrow-out-up-right-square" class="size-4" /></NuxtLink>
        </div>
    </div>
</template>
