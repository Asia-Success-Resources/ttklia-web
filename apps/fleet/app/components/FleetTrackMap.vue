<script setup lang="ts">
import type { Leaflet } from '../utils/leaflet'

// Vehicles as arrows in their direction (a dot when it is not known), grey when `muted`, with their label beside them
// (`markers`; click emits `pick`), or one vehicle's way as a line (`path`). `labels` false hides the plates.
// `focus` moves the view to one place (`zoom` left out: not closer than it is). An `alert` marker has a red dashed frame.
// The selected marker opens the `popup` slot. `places` are pickup points and the like; `pin` marks where an alert was.
// The view fits everything the first time there is something to show; a later refresh leaves the user's view alone.
const props = withDefaults(defineProps<{
    markers?: { id: number; lat: number; lng: number; label: string; heading: number | null; muted?: boolean; selected?: boolean; alert?: boolean }[]
    path?: { lat: number; lng: number }[]
    focus?: { lat: number; lng: number; zoom?: number } | null
    places?: { id: number; lat: number; lng: number; name: string }[]
    pin?: { lat: number; lng: number; label: string } | null
    popup?: boolean
    labels?: boolean
}>(), { markers: () => [], path: () => [], focus: null, places: () => [], pin: null, popup: false, labels: true })
const emit = defineEmits<{ pick: [id: number] }>()

const el = ref<HTMLElement | null>(null)
/** The popup slot's element: Leaflet moves it into its own popup, Vue keeps filling it. */
const popupEl = ref<HTMLElement | null>(null)
const failed = ref('')
const noTiles = ref(false)
let L: Leaflet = null
let map: Leaflet = null
let layer: Leaflet = null
let placeLayer: Leaflet = null
let bubble: Leaflet = null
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
        className: `fleet-arrow${m.alert ? ' fleet-arrow-alert' : ''}`, iconSize: [22, 22], iconAnchor: [11, 11],
        html: `<svg viewBox="0 0 24 24" width="22" height="22" fill="${fill}" stroke="${edge}" stroke-width="1.5" stroke-linejoin="round" style="transform:rotate(${Number(m.heading ?? 0)}deg)">${shape}</svg>`,
    })
}

function look() {
    if (!map || !props.focus) return
    const zoom = props.focus.zoom ?? Math.max(map.getZoom(), 11)
    // A little below the middle, and left of it on a wide map: room for the popup above and the alert cards at the right.
    const middle = map.project([props.focus.lat, props.focus.lng], zoom).add([map.getSize().x > 640 ? 100 : 0, -60])
    map.setView(map.unproject(middle, zoom), zoom)
}

function drawPopup() {
    const at = props.popup ? props.markers.find((m) => m.selected) : undefined
    if (!map || !at || !popupEl.value) {
        bubble?.remove()
        bubble = null
        return
    }
    if (bubble) bubble.setLatLng([at.lat, at.lng])
    else bubble = L.popup({ closeButton: false, closeOnClick: false, autoClose: false, closeOnEscapeKey: false, autoPan: false, minWidth: 256, maxWidth: 256, offset: [0, -6], className: 'fleet-popup' }).setLatLng([at.lat, at.lng]).setContent(popupEl.value).openOn(map)
}

function drawPlaces() {
    if (!map) return
    placeLayer?.remove()
    placeLayer = L.layerGroup().addTo(map)
    for (const p of props.places) L.circleMarker([p.lat, p.lng], { radius: 5, color: '#fff', weight: 1.5, fillColor: '#7c3aed', fillOpacity: 1 }).bindTooltip(text(p.name), { direction: 'top' }).addTo(placeLayer)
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
    if (props.pin) L.circleMarker([props.pin.lat, props.pin.lng], { radius: 9, color: '#dc2626', weight: 3, fillColor: '#fecaca', fillOpacity: 0.9 }).bindTooltip(text(props.pin.label), { permanent: true, direction: 'top', offset: [0, -8] }).addTo(layer)
    drawPopup()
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
        drawPlaces()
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
watch(() => [props.markers, props.labels, props.pin], draw)
// After the slot is filled: Leaflet measures the popup when it opens.
watch(() => props.popup, drawPopup, { flush: 'post' })
watch(() => props.places, drawPlaces)
watch(() => props.path, () => { fitted = false; draw() })
watch(() => props.focus, look)
</script>

<template>
    <div class="relative isolate overflow-hidden rounded-lg">
        <div ref="el" class="size-full" />
        <div class="hidden"><div ref="popupEl"><slot name="popup" /></div></div>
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
.fleet-arrow-alert { outline: 2px dashed #dc2626; outline-offset: 1px; }
.fleet-popup .leaflet-popup-content { margin: 12px 14px; font: inherit; }
</style>
