<script setup lang="ts">
import type { Leaflet } from '../utils/leaflet'

// Vehicles seen from above, turned to their direction and coloured by `state` (vehicleIcon.ts), with their label beside
// them, grey when `muted` (`markers`; click emits `pick`), or one vehicle's way as a line (`path`; a point's `color` colours
// the road that leads to it). `labels` false hides the plates.
// `focus` moves the view to one place (`zoom` left out: not closer than it is). An `alert` marker has a red dashed frame.
// The selected marker opens the `popup` slot. `places` are pickup points and the like (click emits
// `pickPlace`; `pickedPlace` is drawn larger); `pin` marks where an alert was.
// A marker that moved since the last refresh glides to its new place.
// The view fits everything the first time there is something to show; a later refresh leaves the user's view alone.
const props = withDefaults(defineProps<{
    markers?: { id: number; lat: number; lng: number; label: string; shape: ReturnType<typeof vehicleShape>; state: string; heading: number | null; muted?: boolean; selected?: boolean; alert?: boolean }[]
    path?: { lat: number; lng: number; color?: string }[]
    focus?: { lat: number; lng: number; zoom?: number } | null
    places?: { id: number; lat: number; lng: number; name: string }[]
    pickedPlace?: number | null
    pin?: { lat: number; lng: number; label: string } | null
    popup?: boolean
    labels?: boolean
}>(), { markers: () => [], path: () => [], focus: null, places: () => [], pickedPlace: null, pin: null, popup: false, labels: true })
const emit = defineEmits<{ pick: [id: number]; pickPlace: [id: number] }>()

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
    return L.divIcon({
        className: `fleet-vehicle${m.alert ? ' fleet-vehicle-alert' : ''}`, iconSize: [36, 36], iconAnchor: [18, 18],
        html: vehicleSvg(m.shape, m.state, m.heading, 36),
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
    else bubble = L.popup({ closeButton: false, closeOnClick: false, autoClose: false, closeOnEscapeKey: false, autoPan: false, minWidth: 256, maxWidth: 256, offset: [0, -14], className: 'fleet-popup' }).setLatLng([at.lat, at.lng]).setContent(popupEl.value).openOn(map)
}

function drawPlaces() {
    if (!map) return
    placeLayer?.remove()
    placeLayer = L.layerGroup().addTo(map)
    for (const p of props.places) {
        const picked = p.id === props.pickedPlace
        const mark = L.circleMarker([p.lat, p.lng], { radius: picked ? 10 : 5, color: picked ? '#111827' : '#fff', weight: picked ? 3 : 1.5, fillColor: '#7c3aed', fillOpacity: 1 })
            .bindTooltip(text(p.name), { direction: 'top' }).on('click', () => emit('pickPlace', p.id)).addTo(placeLayer)
        if (picked) mark.bringToFront()
    }
}

/** Where each vehicle is drawn now, by id: where its glide starts. */
let drawnAt = new Map<number, [number, number]>()
let gliding = 0
const GLIDE_MS = 1500
function glide(moves: { id: number; marker: Leaflet; from: [number, number]; to: [number, number]; selected: boolean }[]) {
    const start = performance.now()
    const step = (t: number) => {
        const part = Math.min(1, Math.max(0, (t - start) / GLIDE_MS))
        for (const m of moves) {
            const at: [number, number] = [m.from[0] + (m.to[0] - m.from[0]) * part, m.from[1] + (m.to[1] - m.from[1]) * part]
            m.marker.setLatLng(at)
            drawnAt.set(m.id, at)
            if (m.selected) bubble?.setLatLng(at)
        }
        gliding = part < 1 ? requestAnimationFrame(step) : 0
    }
    gliding = requestAnimationFrame(step)
}

function draw() {
    if (!map) return
    cancelAnimationFrame(gliding)
    const before = drawnAt
    drawnAt = new Map()
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const moves: Parameters<typeof glide>[0] = []
    layer?.remove()
    layer = L.layerGroup().addTo(map)
    for (const m of props.markers) {
        const to: [number, number] = [m.lat, m.lng]
        const was = before.get(m.id)
        const from = !still && was && (was[0] !== to[0] || was[1] !== to[1]) ? was : to
        drawnAt.set(m.id, from)
        const marker = L.marker(from, { icon: icon(m), title: m.label, zIndexOffset: m.selected ? 1000 : 0 }).on('click', () => emit('pick', m.id)).addTo(layer)
        if (props.labels || m.selected) {
            const className = `fleet-plate${m.muted ? ' fleet-plate-muted' : ''}${m.selected ? ' fleet-plate-picked' : ''}`
            marker.bindTooltip(text(m.label), { permanent: true, direction: 'right', offset: [14, 0], className })
        }
        if (from !== to) moves.push({ id: m.id, marker, from, to, selected: !!m.selected })
    }
    const path = props.path.map((p) => [p.lat, p.lng])
    if (path.length) {
        // One line per stretch of the same colour; each starts where the last one ended.
        const colorAt = (i: number) => props.path[i]?.color ?? '#0073ea'
        for (let start = 0; start < path.length - 1;) {
            let end = start + 1
            while (end < path.length - 1 && colorAt(end + 1) === colorAt(start + 1)) end++
            L.polyline(path.slice(start, end + 1), { color: colorAt(start + 1), weight: 4 }).addTo(layer)
            start = end
        }
        L.circleMarker(path[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#00c875', fillOpacity: 1 }).bindTooltip(text('Start')).addTo(layer)
        L.circleMarker(path.at(-1), { radius: 7, color: '#fff', weight: 2, fillColor: '#e2445c', fillOpacity: 1 }).bindTooltip(text('Last')).addTo(layer)
    }
    if (props.pin) L.circleMarker([props.pin.lat, props.pin.lng], { radius: 9, color: '#dc2626', weight: 3, fillColor: '#fecaca', fillOpacity: 0.9 }).bindTooltip(text(props.pin.label), { permanent: true, direction: 'top', offset: [0, -8] }).addTo(layer)
    drawPopup()
    if (moves.length) glide(moves)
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
    cancelAnimationFrame(gliding)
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
// By value: a refresh that changed nothing on the map does not redraw it.
watch(() => JSON.stringify([props.markers, props.labels, props.pin]), draw)
// After the slot is filled: Leaflet measures the popup when it opens.
watch(() => props.popup, drawPopup, { flush: 'post' })
watch(() => [props.places, props.pickedPlace], drawPlaces)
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
/* The plate beside its vehicle: dark text on a white label with a soft border, readable on any part of the map. */
.leaflet-tooltip.fleet-plate { padding: 1px 6px; border: 1px solid rgb(0 0 0 / 0.18); border-radius: 5px; background: rgb(255 255 255 / 0.94); box-shadow: 0 1px 3px rgb(0 0 0 / 0.25); color: #111827; font-size: 12px; font-weight: 600; line-height: 16px; }
.leaflet-tooltip.fleet-plate::before { display: none; }
.leaflet-tooltip.fleet-plate-muted { color: #4b5563; }
.leaflet-tooltip.fleet-plate-picked { border-color: #111827; color: #000; font-weight: 700; }
.fleet-vehicle-alert { outline: 2px dashed #dc2626; outline-offset: 1px; }
.fleet-popup .leaflet-popup-content { margin: 12px 14px; font: inherit; }
</style>
