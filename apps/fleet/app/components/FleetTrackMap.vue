<script setup lang="ts">
import type { Leaflet } from '../utils/leaflet'

// Vehicles as arrows in their direction (a dot when it is not known), grey when `muted`, with their label beside them
// (`markers`; click emits `pick`), or one vehicle's way as a line (`path`). `labels` false hides the plates.
// `focus` moves the view to one place.
// The view fits everything the first time there is something to show; a later refresh leaves the user's view alone.
const props = withDefaults(defineProps<{
    markers?: { id: number; lat: number; lng: number; label: string; heading: number | null; muted?: boolean; selected?: boolean }[]
    path?: { lat: number; lng: number }[]
    focus?: { lat: number; lng: number } | null
    labels?: boolean
}>(), { markers: () => [], path: () => [], focus: null, labels: true })
const emit = defineEmits<{ pick: [id: number] }>()

const el = ref<HTMLElement | null>(null)
const failed = ref('')
const noTiles = ref(false)
let L: Leaflet = null
let map: Leaflet = null
let layer: Leaflet = null
let fitted = false
let resized: ResizeObserver | null = null

function text(label: string) {
    const span = document.createElement('span')
    span.textContent = label
    return span
}

function icon(m: (typeof props.markers)[number]) {
    const [fill, edge] = m.muted ? ['#c4c8cf', '#8b919c'] : ['#22a315', '#0f5f08']
    const shape = m.heading === null ? '<circle cx="12" cy="12" r="6"/>' : '<path d="M12 2 21 12.5h-4.8V21H7.8v-8.5H3Z"/>'
    return L.divIcon({
        className: 'fleet-arrow', iconSize: [22, 22], iconAnchor: [11, 11],
        html: `<svg viewBox="0 0 24 24" width="22" height="22" fill="${fill}" stroke="${edge}" stroke-width="1.5" stroke-linejoin="round" style="transform:rotate(${Number(m.heading ?? 0)}deg)">${shape}</svg>`,
    })
}

function look() {
    if (map && props.focus) map.setView([props.focus.lat, props.focus.lng], 16)
}

function draw() {
    if (!map) return
    layer?.remove()
    layer = L.layerGroup().addTo(map)
    for (const m of props.markers) {
        const marker = L.marker([m.lat, m.lng], { icon: icon(m), title: m.label, zIndexOffset: m.selected ? 1000 : 0 }).on('click', () => emit('pick', m.id)).addTo(layer)
        if (props.labels || m.selected) {
            const className = `fleet-plate${m.muted ? ' fleet-plate-muted' : ''}${m.selected ? ' fleet-plate-picked' : ''}`
            marker.bindTooltip(text(m.label), { permanent: true, direction: 'right', offset: [8, 4], className })
        }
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
        const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' })
        tiles.on('tileerror', () => { noTiles.value = true }).on('tileload', () => { noTiles.value = false }).addTo(map)
        // The side panel opens and closes beside the map: Leaflet must be told its new size.
        resized = new ResizeObserver(() => map?.invalidateSize())
        resized.observe(el.value)
        draw()
        look()
    } catch (e) {
        failed.value = e instanceof Error ? e.message : 'The map could not be loaded.'
    }
})
onBeforeUnmount(() => {
    resized?.disconnect()
    map?.remove()
    map = null
})
/** Everything on the map in view again. */
function fitAll() {
    fitted = false
    draw()
}
defineExpose({ fitAll })
watch(() => [props.markers, props.labels], draw)
watch(() => props.path, () => { fitted = false; draw() })
watch(() => props.focus, look)
</script>

<template>
    <div class="relative isolate overflow-hidden rounded-lg">
        <div ref="el" class="size-full" />
        <p v-if="failed" class="absolute inset-0 grid place-items-center text-sm text-gray-500">{{ failed }}</p>
        <p v-else-if="noTiles" class="absolute bottom-6 left-1/2 z-[1000] -translate-x-1/2 rounded bg-white px-3 py-1.5 text-sm text-red-700 shadow">The map pictures are not loading. Check the internet connection or an ad blocker.</p>
    </div>
</template>

<style>
/* The plate beside its dot, as on TrackExtreme's map: plain text with a white edge, no box. */
.leaflet-tooltip.fleet-plate { padding: 0; border: 0; background: none; box-shadow: none; color: #14532d; font-size: 12px; text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 3px #fff; }
.leaflet-tooltip.fleet-plate::before { display: none; }
.leaflet-tooltip.fleet-plate-muted { color: #4b5563; }
.leaflet-tooltip.fleet-plate-picked { color: #000; font-weight: 700; }
</style>
