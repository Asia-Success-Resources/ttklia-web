<script setup lang="ts">
// The Live page's map: one dot per driver, coloured by status (online green, busy amber, offline grey), and the
// pickup of every order still finding a driver. The selected order shows its pickup, drop-off and driver joined by a
// line. Leaflet with OpenStreetMap tiles needs no API key; it is loaded from the CDN when the page opens, as the
// fleet app's FleetAreaMap does.
import { DRIVER_STATUS, type LiveDriver, type LiveOrder } from '~/utils/rideLive'

const props = defineProps<{
    drivers: LiveDriver[]
    orders: LiveOrder[]
    selectedOrder: string | null
    selectedDriver: string | null
}>()
const emit = defineEmits<{ driver: [key: string]; order: [key: string] }>()

const LEAFLET_VERSION = '1.9.4'
const LEAFLET_CSS = { href: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`, integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=' }
const LEAFLET_JS = { src: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`, integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=' }
const KL = { lat: 3.139, lng: 101.6869 }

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

const el = ref<HTMLElement | null>(null)
const failed = ref('')
let L: Leaflet = null
let map: Leaflet = null
let layer: Leaflet = null
let fitted = false

const escape = (s: string | null | undefined) => (s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function driverTooltip(d: LiveDriver): string {
    const seen = d.located_at ? `Position ${timeAgo(d.located_at)}` : ''
    return [
        `<strong>${escape(d.name)}</strong>`,
        [d.plate_no, DRIVER_STATUS[d.status].label].filter(Boolean).map(escape).join(' · '),
        seen,
        d.source === 'teeko_v2' ? 'Old Teeko' : 'v3',
    ].filter(Boolean).join('<br>')
}

function draw() {
    if (!map) return
    layer?.remove()
    layer = L.layerGroup().addTo(map)

    const order = props.orders.find((o) => o.key === props.selectedOrder) ?? null
    const focusDriver = order?.driver_key ?? props.selectedDriver

    // Orders still finding a driver: their pickup.
    for (const o of props.orders) {
        if (o.phase !== 'searching' || o.pickup_lat == null || o.pickup_lng == null || o.key === order?.key) continue
        const m = L.circleMarker([o.pickup_lat, o.pickup_lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 0.9, bubblingMouseEvents: false }).addTo(layer)
        m.bindTooltip(`<strong>${escape(o.rider_name ?? 'Rider')}</strong><br>Finding driver<br>${escape(o.pickup)}`, { direction: 'top' })
        m.on('click', () => emit('order', o.key))
    }

    // The selected order: pickup, drop-off, and the line from its driver.
    const route: [number, number][] = []
    if (order) {
        const driver = props.drivers.find((d) => d.key === order.driver_key)
        if (order.pickup_lat != null && order.pickup_lng != null) {
            L.circleMarker([order.pickup_lat, order.pickup_lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }).addTo(layer)
                .bindTooltip(`Pickup: ${escape(order.pickup)}`, { direction: 'top', permanent: false })
        }
        if (order.dropoff_lat != null && order.dropoff_lng != null) {
            L.circleMarker([order.dropoff_lat, order.dropoff_lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#111827', fillOpacity: 1 }).addTo(layer)
                .bindTooltip(`Drop-off: ${escape(order.dropoff)}`, { direction: 'top' })
        }
        if (driver) route.push([driver.lat, driver.lng])
        const onTrip = order.phase === 'on_trip'
        if (!onTrip && order.pickup_lat != null && order.pickup_lng != null) route.push([order.pickup_lat, order.pickup_lng])
        if (order.dropoff_lat != null && order.dropoff_lng != null) route.push([order.dropoff_lat, order.dropoff_lng])
        if (route.length >= 2) L.polyline(route, { color: '#2563eb', weight: 3, dashArray: '6 6', interactive: false }).addTo(layer)
    }

    // Drivers, the focused one last so it sits on top.
    const sorted = [...props.drivers].sort((a, b) => Number(a.key === focusDriver) - Number(b.key === focusDriver))
    for (const d of sorted) {
        const focus = d.key === focusDriver
        const m = L.circleMarker([d.lat, d.lng], {
            radius: focus ? 11 : 8,
            color: focus ? '#111827' : '#fff',
            weight: focus ? 3 : 2,
            fillColor: DRIVER_STATUS[d.status].color,
            fillOpacity: d.status === 'offline' ? 0.6 : 1,
            bubblingMouseEvents: false,
        }).addTo(layer)
        m.bindTooltip(driverTooltip(d), { direction: 'top' })
        m.on('click', () => emit('driver', d.key))
        if (focus) route.push([d.lat, d.lng])
    }

    if (route.length) {
        map.fitBounds(L.latLngBounds(route), { padding: [60, 60], maxZoom: 15 })
    } else if (!fitted) {
        const shown = props.drivers.filter((d) => d.status !== 'offline')
        const pts = (shown.length ? shown : props.drivers).map((d) => [d.lat, d.lng])
        if (pts.length) {
            map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 13 })
            fitted = true
        }
    }
}

onMounted(async () => {
    try {
        L = await loadLeaflet()
    } catch (e) {
        failed.value = (e as Error).message
        return
    }
    if (!el.value) return
    map = L.map(el.value).setView([KL.lat, KL.lng], 11)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map)
    draw()
})
onBeforeUnmount(() => {
    map?.remove()
    map = null
})

// Redraw on new data; moving the view only when the selection changes.
watch(() => [props.drivers, props.orders], draw)
watch(() => [props.selectedOrder, props.selectedDriver], draw)
</script>

<template>
    <div class="relative h-full min-h-96 overflow-hidden rounded-2xl border border-(--ops-border)">
        <div ref="el" class="absolute inset-0 z-0" />
        <div v-if="failed" class="absolute inset-0 flex items-center justify-center bg-(--ops-card) text-sm text-gray-500">{{ failed }}</div>
        <div class="absolute bottom-3 left-3 z-[400] flex flex-wrap gap-3 rounded-lg bg-white/90 px-3 py-2 text-xs text-gray-700 shadow">
            <span v-for="(s, key) in DRIVER_STATUS" :key="key" class="flex items-center gap-1.5"><span class="size-2.5 rounded-full" :style="{ background: s.color }" />{{ s.label }}</span>
            <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-blue-600" />Pickup</span>
            <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-gray-900" />Drop-off</span>
        </div>
    </div>
</template>
