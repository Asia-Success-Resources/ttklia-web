<script setup lang="ts">
import type { Leaflet } from '../utils/leaflet'

// Vehicles as dots (`markers`, grey when `muted`; click emits `pick`) or one vehicle's way as a line (`path`).
// `focus` moves the view to one place.
// The view fits everything the first time there is something to show; a later refresh leaves the user's view alone.
const props = withDefaults(defineProps<{
    markers?: { id: number; lat: number; lng: number; label: string; muted?: boolean }[]
    path?: { lat: number; lng: number }[]
    focus?: { lat: number; lng: number } | null
}>(), { markers: () => [], path: () => [], focus: null })
const emit = defineEmits<{ pick: [id: number] }>()

const el = ref<HTMLElement | null>(null)
const failed = ref('')
let L: Leaflet = null
let map: Leaflet = null
let layer: Leaflet = null
let fitted = false

function text(label: string) {
    const span = document.createElement('span')
    span.textContent = label
    return span
}

function look() {
    if (map && props.focus) map.setView([props.focus.lat, props.focus.lng], 16)
}

function draw() {
    if (!map) return
    layer?.remove()
    layer = L.layerGroup().addTo(map)
    for (const m of props.markers) {
        L.circleMarker([m.lat, m.lng], { radius: 8, color: '#fff', weight: 2, fillColor: m.muted ? '#797e93' : '#0073ea', fillOpacity: 1 })
            .bindTooltip(text(m.label), { direction: 'top' }).on('click', () => emit('pick', m.id)).addTo(layer)
    }
    const path = props.path.map((p) => [p.lat, p.lng])
    if (path.length) {
        L.polyline(path, { color: '#0073ea', weight: 4 }).addTo(layer)
        L.circleMarker(path[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#00c875', fillOpacity: 1 }).bindTooltip(text('Start')).addTo(layer)
        L.circleMarker(path.at(-1), { radius: 7, color: '#fff', weight: 2, fillColor: '#e2445c', fillOpacity: 1 }).bindTooltip(text('Last')).addTo(layer)
    }
    const all = [...props.markers.map((m) => [m.lat, m.lng]), ...path]
    if (all.length && !fitted) {
        map.fitBounds(all, { padding: [30, 30], maxZoom: 15 })
        fitted = true
    }
}

onMounted(async () => {
    try {
        L = await loadLeaflet()
        if (!el.value) return
        map = L.map(el.value).setView([3.0, 101.6], 9)
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map)
        draw()
        look()
    } catch (e) {
        failed.value = e instanceof Error ? e.message : 'The map could not be loaded.'
    }
})
onBeforeUnmount(() => map?.remove())
watch(() => props.markers, draw)
watch(() => props.path, () => { fitted = false; draw() })
watch(() => props.focus, look)
</script>

<template>
    <div class="relative isolate overflow-hidden rounded-lg">
        <div ref="el" class="size-full" />
        <p v-if="failed" class="absolute inset-0 grid place-items-center text-sm text-gray-500">{{ failed }}</p>
    </div>
</template>
