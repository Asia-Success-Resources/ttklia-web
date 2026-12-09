<script setup lang="ts">
// A polygon drawn on a map (v2 fleet Settings "Edit Polygon on Map"): click the map to add a point, drag a point to
// move it, click a point to remove it. The value is [{lat, lng}, …] (3 or more points) or null.
// Leaflet with OpenStreetMap tiles needs no API key; it is loaded from the CDN only when the map is opened, like v2
// loaded Google Maps. TODO: move to the npm package once it is added to apps/fleet.
type Point = { lat: number; lng: number }

const props = withDefaults(defineProps<{ color?: string; center?: Point }>(), {
    color: '#dc2626',
    center: () => ({ lat: 3.4229, lng: 101.7935 }),
})
const model = defineModel<Point[] | null>({ default: null })

const LEAFLET_VERSION = '1.9.4'
const LEAFLET_CSS = { href: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`, integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=' }
const LEAFLET_JS = { src: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`, integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=' }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Leaflet = any
let loading: Promise<Leaflet> | null = null
function loadLeaflet(): Promise<Leaflet> {
    const w = window as unknown as { L?: Leaflet }
    if (w.L) return Promise.resolve(w.L)
    loading ??= new Promise((resolve, reject) => {
        const css = document.createElement('link')
        Object.assign(css, { rel: 'stylesheet', href: LEAFLET_CSS.href, integrity: LEAFLET_CSS.integrity, crossOrigin: '' })
        document.head.appendChild(css)
        const js = document.createElement('script')
        Object.assign(js, { src: LEAFLET_JS.src, integrity: LEAFLET_JS.integrity, crossOrigin: '', async: true })
        js.onload = () => resolve(w.L)
        js.onerror = () => {
            loading = null
            reject(new Error('The map could not be loaded.'))
        }
        document.head.appendChild(js)
    })
    return loading
}

const open = ref(false)
const failed = ref('')
const el = ref<HTMLElement | null>(null)
let map: Leaflet = null
let layer: Leaflet = null
let L: Leaflet = null

const points = computed(() => model.value ?? [])

function redraw() {
    if (!map) return
    layer?.remove()
    layer = L.layerGroup().addTo(map)
    const pts = points.value
    if (pts.length >= 2) {
        L.polygon(pts.map((p) => [p.lat, p.lng]), { color: props.color, fillColor: props.color, fillOpacity: 0.25, weight: 2, interactive: false }).addTo(layer)
    }
    pts.forEach((p, i) => {
        const m = L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', weight: 2, fillColor: props.color, fillOpacity: 1, bubblingMouseEvents: false }).addTo(layer)
        m.bindTooltip(`Point ${i + 1}: click to remove, drag to move`, { direction: 'top' })
        m.on('click', () => remove(i))
        // Circle markers can't be dragged, so dragging follows the mouse on the map.
        m.on('mousedown', () => {
            map.dragging.disable()
            const move = (e: Leaflet) => {
                const next = [...points.value]
                next[i] = { lat: e.latlng.lat, lng: e.latlng.lng }
                model.value = next
                m.setLatLng(e.latlng)
            }
            map.on('mousemove', move)
            map.once('mouseup', () => {
                map.off('mousemove', move)
                map.dragging.enable()
                redraw()
            })
        })
    })
}

function remove(i: number) {
    const next = points.value.filter((_, j) => j !== i)
    model.value = next.length ? next : null
    redraw()
}

function clear() {
    if (!confirm('Clear the current area?')) return
    model.value = null
    redraw()
}

async function show() {
    open.value = true
    failed.value = ''
    try {
        L = await loadLeaflet()
    } catch (e) {
        failed.value = (e as Error).message
        return
    }
    await nextTick()
    if (map || !el.value) return
    map = L.map(el.value, { zoomControl: true }).setView([props.center.lat, props.center.lng], 14)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map)
    map.getContainer().style.cursor = 'crosshair'
    map.on('click', (e: Leaflet) => {
        model.value = [...points.value, { lat: e.latlng.lat, lng: e.latlng.lng }]
        redraw()
    })
    if (points.value.length) map.fitBounds(points.value.map((p) => [p.lat, p.lng]), { padding: [30, 30] })
    redraw()
}

watch(model, () => redraw())
onBeforeUnmount(() => {
    map?.remove()
    map = null
})
</script>

<template>
    <div>
        <p v-if="points.length >= 3" class="mb-2 flex items-center gap-1 text-sm text-green-600">
            <UIcon name="i-bx-check-circle" /> Area set ({{ points.length }} points).
        </p>
        <p v-else-if="points.length" class="mb-2 flex items-center gap-1 text-sm text-amber-600">
            <UIcon name="i-bx-alert-circle" /> {{ points.length }} point{{ points.length === 1 ? '' : 's' }}: an area needs 3 or more.
        </p>
        <p v-else class="mb-2 flex items-center gap-1 text-sm text-amber-600"><UIcon name="i-bx-alert-circle" /> No area set.</p>

        <UButton v-if="!open" label="Edit area on map" icon="i-bx-map" color="neutral" variant="outline" @click="show" />
        <div v-else>
            <p class="mb-2 text-xs text-gray-500">Click the map to add points. Drag a point to move it, click it to remove it. Needs 3 or more points.</p>
            <p v-if="failed" class="mb-2 text-sm text-red-600">{{ failed }}</p>
            <div ref="el" class="h-[460px] w-full overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700" />
            <div class="mt-2 flex gap-2">
                <UButton label="Clear area" icon="i-bx-trash" color="error" variant="outline" size="sm" :disabled="!points.length" @click="clear" />
            </div>
        </div>
    </div>
</template>
