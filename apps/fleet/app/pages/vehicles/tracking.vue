<script setup lang="ts">
// Tracking, laid out as TrackExtreme's own screen (user, 23 Dec 2026, Research/Pasted image (2).png): a side panel with
// tabs, search, a count per state and the vehicles, the picked vehicle's details under them, and the map edge to edge
// in the rest of the page. Tabs: Live, History, Alerts (Pasted image (3).png: alert cards on the map, the vehicle's popup)
// and, under the arrow, v2's Distance report and Unbooked use (user, 23 Dec 2026: compare bookings with the trackers to
// see misuse): drives no booking or trip covers. A vehicle in use now without one is marked in the list and on its popup. TrackExtreme's Send Command is left out: it can act on a moving vehicle,
// and our token is read-only.
// Live (user, 29 Dec 2026): the trackers report about once a minute at most and the API reads them every minute
// (fleet:poll-trackers); the page asks every 15 seconds, so a new position shows soon after it is read and the vehicle
// glides to it (FleetTrackMap). Alerts are asked once a minute, as they are read.
// The distance is worked out from the saved positions (utils/trackDistance.ts).
// Fit and remove a tracker: PUT / DELETE /fleet/tracking/{id}/device.
// GET /fleet/tracking, /fleet/tracking/alerts, /fleet/tracking/unbooked, /fleet/tracking/{id}, /places. Permission: fleet.vehicles_tracking.read, fleet.vehicles.write (doc 27).
useHead({ title: 'Tracking' })
definePageMeta({ fullBleed: true })

interface Row extends Record<string, unknown> {
    id: number
    plate_no: string
    type: string
    vehicle_class: string
    provider: string | null
    has_tracker: boolean
    tracker_id: string | null
    recorded_at: string | null
    lat: number | null
    lng: number | null
    speed_kmh: number | null
    odometer_km: number | null
    vin: string | null
    /** The booking or trip that covers it now. */
    job: TrackJob | null
    /** In use now, engine on or moving, with no booking or trip. */
    unbooked: boolean
    /** What the tracker said at the last poll (API TrackExtreme::details); null when it was not polled lately. */
    live?: {
        heading: number | null
        ignition: boolean | null
        offline: boolean
        power: number | null
        gsm: number | null
        gps: number | null
        inputs: boolean[]
        output: boolean
        io: string | null
        ad1_percent: number | null
        engine_hours?: number | null
        state?: string
        since?: string | null
        tracker_km: number | null
    } | null
}

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.vehicles.write'))
const everyone = useApiList<Row>({ path: '/fleet/tracking', workspaceScoped: true })
const vehicles = ref<Row[]>([])
const loadError = ref('')
const loaded = ref(false)
const now = ref(Date.now())
async function loadPositions() {
    const before = shown.value
    try {
        vehicles.value = await everyone.loadAll()
        loadError.value = ''
    } catch (e) {
        loadError.value = fleetError(e, 'Unable to load the positions.')
    }
    now.value = Date.now()
    loaded.value = true
    // Only when it moved: a map the user has dragged is not pulled back for nothing.
    if (following.value && (before?.lat !== shown.value?.lat || before?.lng !== shown.value?.lng)) look()
}
async function load() {
    await loadPositions()
    await loadAlerts()
}
const REFRESH_MS = 15_000
let lastRefresh = 0
let lastAlerts = 0
let refreshing = false
async function refresh() {
    if (document.hidden || refreshing || Date.now() - lastRefresh < REFRESH_MS) return
    refreshing = true
    lastRefresh = Date.now()
    try {
        await loadPositions()
        if (Date.now() - lastAlerts >= 60_000) {
            lastAlerts = Date.now()
            await loadAlerts()
        }
    } finally {
        refreshing = false
    }
}
/** Ticks every second, for the Live line and the next refresh; back on the tab, it refreshes at once. */
const clock = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
function tick() {
    clock.value = Date.now()
    refresh()
}
onMounted(() => {
    tick()
    timer = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
})
onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', tick)
})
/** How old the newest position of the fleet is; live while it is under 3 minutes. */
const newest = computed(() => vehicles.value.reduce((t, r) => Math.max(t, r.recorded_at ? new Date(r.recorded_at).getTime() : 0), 0))
const liveLine = computed(() => {
    if (!newest.value) return { on: false, text: 'No positions' }
    const s = Math.max(0, Math.round((clock.value - newest.value) / 1000))
    const age = s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h`
    const on = s < 180 && !loadError.value
    return { on, text: `${on ? 'Live' : 'Not live'} · newest position ${age} ago` }
})

// ---------------------------------------------------------------- the list
type State = 'moving' | 'idle' | 'stopped' | 'offline' | 'none'
const STATES: { value: State; label: string; icon: string; color: string }[] = [
    { value: 'moving', label: 'Moving', icon: 'i-bx-arrow-right-circle', color: 'text-green-600 dark:text-green-400' },
    { value: 'idle', label: 'Idle (engine on)', icon: 'i-bx-pause-circle', color: 'text-amber-500' },
    { value: 'stopped', label: 'Stopped', icon: 'i-bx-hand', color: 'text-gray-500' },
    { value: 'offline', label: 'No signal', icon: 'i-bx-signal-slash', color: 'text-gray-400' },
    { value: 'none', label: 'No tracker', icon: 'i-bx-minus-circle', color: 'text-gray-400' },
]
function stateOf(r: Row): State {
    if (!r.has_tracker) return 'none'
    // TrackExtreme says itself which trackers are offline; without its word, one not heard from for 10 minutes is.
    if (!r.recorded_at || (r.live ? r.live.offline : now.value - new Date(r.recorded_at).getTime() > 600_000)) return 'offline'
    if ((r.speed_kmh ?? 0) > 0) return 'moving'
    return r.live?.ignition ? 'idle' : 'stopped'
}
const stateInfo = (r: Row) => STATES.find((s) => s.value === stateOf(r))!
const isLive = (r: Row) => !['offline', 'none'].includes(stateOf(r))

const search = ref('')
const type = ref<'all' | 'mpv' | 'van' | 'car'>('all')
const TYPES = [{ label: 'All types', value: 'all' }, { label: 'MPV', value: 'mpv' }, { label: 'Van', value: 'van' }, { label: 'Car', value: 'car' }]
/** A state of the icon row, the vehicles with an alert in the last hour, or those in use without a booking. */
type Pick = State | 'alert' | 'unbooked'
const state = ref<Pick | null>(null)
const MORE_STATES = [
    { value: 'alert' as const, label: 'Alert in the last hour', icon: 'i-bx-bell', color: 'text-red-600 dark:text-red-400' },
    { value: 'unbooked' as const, label: 'In use without a booking', icon: 'i-bx-alert-triangle', color: 'text-red-600 dark:text-red-400' },
]
const vehicleClass = ref<string | null>(null)
const classItems = computed(() => [...new Set(vehicles.value.map((r) => r.vehicle_class))].sort().map((c) => ({
    label: statusLabel(c), type: 'checkbox' as const, checked: vehicleClass.value === c, onUpdateChecked: (on: boolean) => { vehicleClass.value = on ? c : null },
})))
// Several vehicles ticked in the list: the map shows only those.
const choosing = ref(false)
const chosen = ref<Set<number>>(new Set())
function toggleChoosing() {
    choosing.value = !choosing.value
    chosen.value = new Set()
}
function choose(id: number) {
    const next = new Set(chosen.value)
    if (!next.delete(id)) next.add(id)
    chosen.value = next
}
const plain = (v: string) => v.toLowerCase().replace(/\s+/g, '')
const found = computed(() => {
    const q = plain(search.value)
    return vehicles.value.filter((r) => (type.value === 'all' || r.type === type.value) && (!vehicleClass.value || r.vehicle_class === vehicleClass.value) && (!q || plain(r.plate_no).includes(q) || !!r.tracker_id?.includes(q)))
})
const counts = computed(() => Object.fromEntries(STATES.map((s) => [s.value, found.value.filter((r) => stateOf(r) === s.value).length])) as Record<State, number>)
const alerting = computed(() => found.value.filter((r) => alertedNow.value.has(r.id)))
const unbookedNow = computed(() => found.value.filter((r) => r.unbooked))
const listed = computed(() => (state.value === 'alert' ? alerting.value : state.value === 'unbooked' ? unbookedNow.value : state.value ? found.value.filter((r) => stateOf(r) === state.value) : found.value))

const countOf = (value: Pick | null) => (value === null ? found.value.length : value === 'alert' ? alerting.value.length : value === 'unbooked' ? unbookedNow.value.length : counts.value[value])
/** How long it has been in its state; empty while that is not known (the API saw no change yet). */
const sinceOf = (r: Row) => (r.live?.since && r.live.state === stateOf(r) ? ago(r.live.since) : null)

/** "45s", "12m", "3h 13m", "2d 4h": how long ago it was heard from. */
function ago(iso: string | null): string {
    if (!iso) return 'Not seen in the last 7 days'
    const s = Math.max(0, Math.round((now.value - new Date(iso).getTime()) / 1000))
    if (s < 60) return `${s}s`
    const m = Math.floor(s / 60)
    if (m < 60) return `${m}m`
    const h = Math.floor(m / 60)
    return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`
}

const picked = ref<number | null>(null)
const shown = computed(() => vehicles.value.find((r) => r.id === picked.value))
const panelOpen = ref(true)
const detailsOpen = ref(true)
const labels = ref(true)
const mapBox = useTemplateRef<{ fitAll: () => void }>('mapBox')
const markers = computed(() => listed.value.filter((r) => r.lat !== null && r.lng !== null && (!chosen.value.size || chosen.value.has(r.id))).map((r) => ({
    id: r.id, lat: r.lat!, lng: r.lng!, shape: vehicleShape(r.type, r.vehicle_class), state: stateOf(r), heading: r.live?.heading ?? null, muted: !isLive(r), label: r.plate_no, selected: r.id === picked.value, alert: alertMarks.value && alertedNow.value.has(r.id),
})))

// ---------------------------------------------------------------- alerts
/** The last 24 hours' alerts, newest first. */
const alerts = ref<TrackAlert[]>([])
const alertError = ref('')
const HOUR = 3_600_000
/** At first, cards show only what just happened; after that, every alert that comes in while the page is open. */
const CARD_AGE = 10 * 60_000
const closed = ref<Set<string>>(new Set())
let seen: Set<string> | null = null
/** What this person chose, kept in this browser. */
const kept = useCookie<{ cards: boolean; sound: boolean; off: string[] }>('fleet_track_alerts', { default: () => ({ cards: true, sound: false, off: [] }), maxAge: 31_536_000 })
const alertMarks = ref(true)
const alertedNow = computed(() => new Set(alerts.value.filter((a) => now.value - new Date(a.at).getTime() < HOUR).map((a) => a.vehicle_id)))
const kinds = computed(() => [...new Set([...alerts.value.map((a) => alertKind(a.type)), ...kept.value.off])].sort())
const cards = computed(() => (kept.value.cards ? alerts.value.filter((a) => !closed.value.has(a.id) && !kept.value.off.includes(alertKind(a.type))) : []))
async function loadAlerts() {
    try {
        const list = (await api.get<{ data: TrackAlert[] }>('/fleet/tracking/alerts')).data
        const before = seen
        const fresh = list.filter((a) => (before ? !before.has(a.id) : Date.now() - new Date(a.at).getTime() < CARD_AGE))
        const isFresh = new Set(fresh.map((a) => a.id))
        closed.value = new Set([...closed.value, ...list.filter((a) => !before?.has(a.id) && !isFresh.has(a.id)).map((a) => a.id)])
        seen = new Set(list.map((a) => a.id))
        alerts.value = list
        alertError.value = ''
        if (before && kept.value.sound && fresh.some((a) => cards.value.includes(a))) alertSound()
    } catch (e) {
        alertError.value = fleetError(e, 'Unable to load the alerts.')
    }
}
function closeCards(ids: string[]) {
    closed.value = new Set([...closed.value, ...ids])
}
function setSound(sound: boolean) {
    kept.value = { ...kept.value, sound }
    if (sound) alertSound()
}
const alertItems = computed(() => [
    [
        { label: 'Alert cards on the map', type: 'checkbox' as const, checked: kept.value.cards, onUpdateChecked: (cards: boolean) => { kept.value = { ...kept.value, cards } } },
        { label: 'Sound', type: 'checkbox' as const, checked: kept.value.sound, onUpdateChecked: setSound },
    ],
    [
        { label: 'Cards for', type: 'label' as const },
        ...kinds.value.map((kind) => ({
            label: kind, type: 'checkbox' as const, checked: !kept.value.off.includes(kind),
            onUpdateChecked: (on: boolean) => { kept.value = { ...kept.value, off: on ? kept.value.off.filter((k) => k !== kind) : [...kept.value.off, kind] } },
        })),
    ],
])
const typeItems = computed(() => TYPES.map((t) => ({ label: t.label, type: 'checkbox' as const, checked: type.value === t.value, onUpdateChecked: () => { type.value = t.value as typeof type.value } })))
const viewItems = computed(() => [
    { label: 'Plates', type: 'checkbox' as const, checked: labels.value, onUpdateChecked: (on: boolean) => { labels.value = on } },
    { label: 'Red frame: alert in the last hour', type: 'checkbox' as const, checked: alertMarks.value, onUpdateChecked: (on: boolean) => { alertMarks.value = on } },
])

// The Alerts tab: of the picked vehicle, or of all.
const alertKindPicked = ref('all')
const ALERT_PAGE = 50
const alertPage = ref(1)
const alertRows = computed(() => alerts.value.filter((a) => (picked.value ? a.vehicle_id === picked.value : true) && (alertKindPicked.value === 'all' || alertKind(a.type) === alertKindPicked.value)))
watch([picked, alertKindPicked], () => { alertPage.value = 1 })
const pin = ref<{ lat: number; lng: number; label: string } | null>(null)
function locate(a: TrackAlert) {
    if (a.lat === null || a.lng === null) {
        toast.add({ title: 'This alert came without a position', color: 'warning' })
        return
    }
    following.value = false
    pin.value = { lat: a.lat, lng: a.lng, label: `${a.plate_no}: ${alertKind(a.type)}, ${formatDateTime(a.at)}` }
    focus.value = { lat: a.lat, lng: a.lng, zoom: 15 }
}

// ---------------------------------------------------------------- places (POI)
interface Place { id: number; name: string; lat: number | string | null; lng: number | string | null }
const placeList = useApiAll<Place>({ path: '/places', workspaceScoped: true })
const placesOn = ref(false)
const places = computed(() => (placesOn.value ? placeList.rows.value.map((p) => ({ id: p.id, name: p.name, lat: Number(p.lat), lng: Number(p.lng) })).filter((p) => p.lat && p.lng) : []))
async function togglePlaces() {
    placesOn.value = !placesOn.value
    if (placesOn.value && !placeList.rows.value.length) await placeList.load()
}

// ---------------------------------------------------------------- History and Distance: v2's form, Malaysia time
type Method = 'live' | 'history' | 'alerts' | 'distance' | 'unbooked'
const METHODS: { label: string; value: Method; icon: string }[] = [
    { label: 'Live', value: 'live', icon: 'i-bx-location' },
    { label: 'History', value: 'history', icon: 'i-bx-history' },
    { label: 'Alerts', value: 'alerts', icon: 'i-bx-bell' },
]
const MAX_DAYS = 31
/** The API's most positions in one answer; a longer track is read in parts. */
const API_POINTS = 5000
const HISTORY_PAGE = 50
const mytNow = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16)
const instant = (v: string) => new Date(`${v}:00+08:00`)
const method = ref<Method>('live')
const ask = reactive({ from: `${todayYmd()}T00:00`, to: mytNow() })
const fetching = ref(false)
const fetchError = ref('')
/** What was fetched for the picked vehicle; null = nothing yet. */
const result = ref<{ from: string; to: string } | null>(null)
const points = ref<TrackPoint[]>([])
const focus = ref<{ lat: number; lng: number; zoom?: number } | null>(null)
/** The map stays on the picked vehicle at every refresh. */
const following = ref(false)
const isTrack = computed(() => method.value === 'history' || method.value === 'distance')
const historyPage = ref(1)
const historyRows = computed(() => points.value.slice((historyPage.value - 1) * HISTORY_PAGE, historyPage.value * HISTORY_PAGE))

async function readTrack(id: number, from: Date, to: Date): Promise<TrackPoint[]> {
    const all: TrackPoint[] = []
    for (let start = from.toISOString(); ;) {
        const part = (await api.get<{ data: { points: TrackPoint[] } }>(`/fleet/tracking/${id}`, { from: start, to: to.toISOString() })).data.points
        const last = all.at(-1)?.at
        const fresh = last ? part.filter((p) => p.at > last) : part
        all.push(...fresh)
        if (part.length < API_POINTS || !fresh.length) return all
        start = all.at(-1)!.at
    }
}

// Unbooked use: of the picked vehicle, or of all.
const MAX_UNBOOKED_DAYS = 7
const drives = ref<UnbookedDrive[] | null>(null)
async function fetchUnbooked() {
    clearTrack()
    const turn = asked
    const { from, to } = ask
    const ms = from && to ? instant(to).getTime() - instant(from).getTime() : 0
    if (ms <= 0) fetchError.value = 'To must be after From.'
    else if (ms > MAX_UNBOOKED_DAYS * 86_400_000) fetchError.value = `Please choose ${MAX_UNBOOKED_DAYS} days at most.`
    if (fetchError.value) return
    fetching.value = true
    try {
        const found = (await api.get<{ data: UnbookedDrive[] }>('/fleet/tracking/unbooked', { from: instant(from).toISOString(), to: instant(to).toISOString(), ...(picked.value ? { vehicle: picked.value } : {}) })).data
        if (turn === asked) drives.value = found
    } catch (e) {
        if (turn === asked) fetchError.value = fleetError(e, 'Unable to load the unbooked use.')
    } finally {
        if (turn === asked) fetching.value = false
    }
}
/** The drive's own track on the History tab. */
function openDrive(d: UnbookedDrive) {
    const local = (iso: string, addMs = 0) => new Date(new Date(iso).getTime() + 8 * 3_600_000 + addMs).toISOString().slice(0, 16)
    picked.value = d.vehicle_id
    following.value = false
    pin.value = null
    method.value = 'history'
    ask.from = local(d.from)
    ask.to = local(d.to, 60_000)
    fetchTrack()
}

let asked = 0
function clearTrack() {
    asked++
    fetching.value = false
    fetchError.value = ''
    result.value = null
    points.value = []
    drives.value = null
}
async function fetchTrack() {
    clearTrack()
    const turn = asked
    const id = picked.value
    const { from, to } = ask
    const ms = from && to ? instant(to).getTime() - instant(from).getTime() : 0
    if (!id) fetchError.value = 'Please select a vehicle.'
    else if (ms <= 0) fetchError.value = 'To must be after From.'
    else if (ms > MAX_DAYS * 86_400_000) fetchError.value = `Please choose ${MAX_DAYS} days at most.`
    if (!id || fetchError.value) return
    fetching.value = true
    try {
        const track = await readTrack(id, instant(from), instant(to))
        if (turn !== asked) return
        points.value = track
        historyPage.value = 1
        result.value = { from, to }
    } catch (e) {
        if (turn === asked) fetchError.value = fleetError(e, 'Unable to load the positions.')
    } finally {
        if (turn === asked) fetching.value = false
    }
}
function look(zoom?: number) {
    const r = shown.value
    focus.value = r && r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng, zoom } : null
}
/** A vehicle picked in the list or on the map; History and Distance read its track at once. */
function pick(id: number) {
    if (picked.value !== id) following.value = false
    picked.value = id
    pin.value = null
    panelOpen.value = true
    detailsOpen.value = true
    clearTrack()
    if (isTrack.value) fetchTrack()
    else {
        look()
        if (method.value === 'unbooked') fetchUnbooked()
    }
}
function unpick() {
    picked.value = null
    following.value = false
    focus.value = null
    clearTrack()
    if (method.value === 'unbooked') fetchUnbooked()
}
function follow() {
    following.value = !following.value
    if (following.value) look()
}
function setMethod(value: Method) {
    if (method.value === value) return
    method.value = value
    pin.value = null
    clearTrack()
    if (value === 'live') look()
    else if (value !== 'alerts') {
        ask.to = mytNow()
        if (value === 'unbooked') fetchUnbooked()
        else if (picked.value) fetchTrack()
    }
}

const km = (r: Row) => {
    const value = r.odometer_km ?? r.live?.tracker_km
    return value ? `${value.toLocaleString('en-MY')} km` : '—'
}
const yesNo = (v: boolean | null | undefined) => (v === null || v === undefined ? '—' : v ? 'On' : 'Off')
const levels = computed(() => (['gps', 'gsm', 'power'] as const).map((key) => ({
    name: key === 'power' ? 'Power' : key.toUpperCase(), value: shown.value?.live?.[key] ?? null,
    color: { gps: '#3b82f6', gsm: '#16a34a', power: '#f97316' }[key],
})))
const tiles = computed<[string, string][]>(() => {
    const r = shown.value
    if (!r) return []
    const ad1 = r.live?.ad1_percent
    const hours = r.live?.engine_hours
    return [
        ['Ignition', yesNo(r.live?.ignition)], ['Engine Hours', hours === null || hours === undefined ? '—' : `${hours.toLocaleString('en-MY')} h`], ['Odometer', km(r)],
        ['IO', r.live?.io ?? '—'], ['AD1 Percent', ad1 === null || ad1 === undefined ? '—' : `${ad1}%`],
    ]
})
const about = computed<[string, string][]>(() => {
    const r = shown.value
    return r ? [['License Plate', r.plate_no], ['VIN', r.vin || '—'], ['Class', statusLabel(r.vehicle_class)]] : []
})
async function copyId(id: string) {
    try {
        await navigator.clipboard.writeText(id)
        toast.add({ title: 'Tracker ID copied', color: 'success' })
    } catch {
        toast.add({ title: 'Unable to copy', color: 'warning' })
    }
}
const distanceFacts = computed<[string, string][]>(() => {
    const p = points.value
    return [
        ['Distance', p.length ? `${trackKm(p).toFixed(1)} km` : '—'],
        ['Top speed', p.length ? `${p.reduce((top, x) => Math.max(top, x.speed_kmh ?? 0), 0)} km/h` : '—'],
        ['First position', formatDateTime(p[0]?.at)],
        ['Last position', formatDateTime(p.at(-1)?.at)],
    ]
})

// ---------------------------------------------------------------- fit and remove a tracker
const { form, fieldError, show, submit } = useFormModal(() => ({ id: 0, plate: '', tracker_id: '', odometer_baseline_km: '' }))
async function saveTracker() {
    const saved = await submit((d) => api.put(`/fleet/tracking/${d.id}/device`, { tracker_id: String(d.tracker_id).trim(), odometer_baseline_km: Number(d.odometer_baseline_km) }))
    if (saved) {
        toast.add({ title: 'Tracker fitted', color: 'success' })
        await load()
    }
}
const del = useDeleteAction()
function askRemove(r: Row) {
    del.ask({
        title: `Remove the tracker of ${r.plate_no}`,
        message: `Tracker ${r.tracker_id} can then be fitted to another vehicle. Past positions of ${r.plate_no} stay.`,
        run: async () => {
            await api.del(`/fleet/tracking/${r.id}/device`)
            del.state.done = 'Tracker removed'
            await load()
        },
    })
}

const askTracker = (r: Row) => show({ id: r.id, plate: r.plate_no, tracker_id: '', odometer_baseline_km: r.odometer_km ? String(r.odometer_km) : '' })
const mapUrl = (r: { lat: number | null; lng: number | null }) => `https://www.google.com/maps?q=${r.lat},${r.lng}`
</script>

<template>
    <div class="isolate flex flex-col bg-(--ops-card) md:h-[calc(100dvh-4rem)] md:flex-row md:overflow-hidden">
        <!-- Side panel -->
        <aside v-show="panelOpen" aria-label="Vehicles" class="order-2 flex min-h-0 w-full shrink-0 flex-col text-[13px] md:order-1 md:w-[284px] md:border-r md:border-(--ops-border)">
            <h1 class="sr-only">Vehicle GPS Tracking</h1>
            <p v-if="loaded" class="flex shrink-0 items-center gap-2 px-3 py-1.5 text-xs" :class="liveLine.on ? 'text-green-700 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'">
                <span class="size-2 rounded-full bg-current" :class="{ 'motion-safe:animate-pulse': liveLine.on }" />{{ liveLine.text }}
            </p>
            <div role="tablist" class="flex shrink-0 border-b border-(--ops-border)">
                <button
                    v-for="m in METHODS" :key="m.value" type="button" role="tab" :aria-selected="method === m.value"
                    class="flex flex-1 items-center justify-center gap-1 border-t-2 py-2 font-medium"
                    :class="method === m.value ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-primary'"
                    @click="setMethod(m.value)"
                >
                    <UIcon :name="m.icon" class="size-4" />{{ m.label }}
                </button>
                <UDropdownMenu :items="[{ label: 'Distance report', icon: 'i-bx-route', onSelect: () => setMethod('distance') }, { label: 'Unbooked use', icon: 'i-bx-alert-triangle', onSelect: () => setMethod('unbooked') }]" :content="{ align: 'end' }">
                    <button type="button" aria-label="More" class="border-t-2 px-1.5" :class="method === 'distance' || method === 'unbooked' ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-primary'"><UIcon name="i-bx-chevron-down" class="block size-4" /></button>
                </UDropdownMenu>
            </div>
            <div class="shrink-0 space-y-1 p-2 pb-1">
                <USelect v-model="type" :items="TYPES" icon="i-bx-truck" aria-label="Type" size="sm" class="w-full" />
                <div class="flex gap-1">
                    <UInput v-model="search" icon="i-bx-search" placeholder="Search" aria-label="Search plate or tracker" size="sm" class="min-w-0 flex-1" />
                    <UDropdownMenu :items="classItems" :content="{ align: 'end' }"><UButton size="sm" color="neutral" :variant="vehicleClass ? 'soft' : 'outline'" icon="i-bx-filter" aria-label="Filter by class" title="Filter by class" /></UDropdownMenu>
                    <UButton size="sm" color="neutral" :variant="choosing ? 'soft' : 'outline'" icon="i-bx-check-square" aria-label="Choose vehicles to show on the map" title="Choose vehicles to show on the map" :aria-pressed="choosing" @click="toggleChoosing" />
                </div>
            </div>
            <div class="flex shrink-0 border-b border-(--ops-border) px-2">
                <button
                    v-for="s in [{ value: null, label: 'All vehicles', icon: 'i-bx-list-ul', color: 'text-primary' }, ...STATES, ...MORE_STATES]" :key="s.label" type="button"
                    :title="s.label" :aria-label="`${s.label}: ${countOf(s.value)}`" :aria-pressed="state === s.value"
                    class="flex flex-1 items-start justify-center gap-0.5 rounded-t border border-b-0 py-1.5"
                    :class="state === s.value ? 'border-(--ops-border) bg-primary/10' : 'border-transparent hover:bg-primary/5'" @click="state = s.value"
                >
                    <UIcon :name="s.icon" class="size-4" :class="s.color" /><span class="-mt-1 text-[10px]">{{ countOf(s.value) }}</span>
                </button>
            </div>
            <UAlert v-if="loadError" class="m-2 w-auto shrink-0" color="error" variant="soft" :title="loadError" />

            <ul class="max-h-72 min-h-28 flex-1 overflow-y-auto md:max-h-none">
                <li v-for="r in listed" :key="r.id" class="flex items-stretch border-b border-(--ops-border)">
                    <label v-if="choosing" class="grid w-8 shrink-0 place-items-center"><input type="checkbox" class="size-4" :checked="chosen.has(r.id)" :aria-label="`Show ${r.plate_no} on the map`" @change="choose(r.id)"></label>
                    <button
                        type="button" class="flex min-w-0 flex-1 items-center gap-2 px-2 py-1 text-left hover:bg-primary/5"
                        :class="{ 'bg-primary/10': r.id === picked }" :aria-current="r.id === picked" @click="pick(r.id)"
                    >
                        <span class="grid size-6 shrink-0 place-items-center rounded-full border border-(--ops-border)">
                            <!-- eslint-disable-next-line vue/no-v-html -- vehicleSvg: fixed shapes and colours only -->
                            <span v-html="vehicleSvg(vehicleShape(r.type, r.vehicle_class), stateOf(r), null, 22)" />
                        </span>
                        <span class="min-w-0 flex-1 leading-tight">
                            <span class="block truncate font-medium" :class="isLive(r) ? 'text-green-700 dark:text-green-400' : 'text-gray-700 dark:text-gray-300'">{{ r.plate_no }}<template v-if="r.tracker_id"> - {{ r.tracker_id }}</template></span>
                            <span class="block text-xs text-gray-500">{{ r.has_tracker ? ago(r.recorded_at) : 'No tracker fitted' }}</span>
                        </span>
                        <UIcon v-if="r.unbooked" name="i-bx-alert-triangle" class="size-3.5 shrink-0 text-red-600 dark:text-red-400" title="In use without a booking" />
                        <UIcon v-if="alertedNow.has(r.id)" name="i-bx-bell" class="size-3.5 shrink-0 text-red-600 dark:text-red-400" title="Alert in the last hour" />
                        <UIcon :name="stateInfo(r).icon" class="size-4 shrink-0" :class="stateInfo(r).color" :title="stateInfo(r).label" />
                    </button>
                </li>
                <li v-if="!listed.length" class="p-4 text-center text-gray-500">{{ loaded ? 'No vehicles.' : 'Loading…' }}</li>
            </ul>

            <button
                v-if="shown || method !== 'live'" type="button" class="flex h-4 w-full shrink-0 items-center justify-center border-y border-(--ops-border) bg-gray-100 text-gray-500 dark:bg-white/5"
                :aria-label="detailsOpen ? 'Hide the details' : 'Show the details'" @click="detailsOpen = !detailsOpen"
            >
                <UIcon :name="detailsOpen ? 'i-bx-chevron-down' : 'i-bx-chevron-up'" class="size-4" />
            </button>

            <!-- The picked vehicle, or History and Distance's dates -->
            <div v-if="detailsOpen && (shown || method !== 'live')" class="shrink-0 overflow-y-auto p-2 md:max-h-[60%]">
                <div v-if="shown" class="mb-2 flex items-center gap-2 rounded bg-gray-100 p-2 dark:bg-white/5">
                    <UIcon name="i-bx-truck" class="size-7 shrink-0 text-gray-400" />
                    <div class="min-w-0 flex-1 leading-tight">
                        <NuxtLink :to="`/vehicles/${shown.id}`" class="text-sm font-medium hover:underline">{{ shown.plate_no }}</NuxtLink>
                        <p class="flex items-center gap-1 text-[11px] text-gray-500">
                            {{ shown.tracker_id ?? 'No tracker fitted' }}
                            <button v-if="shown.tracker_id" type="button" aria-label="Copy the tracker ID" class="hover:text-primary" @click="copyId(shown.tracker_id)"><UIcon name="i-bx-copy" class="block size-3.5" /></button>
                            <button v-if="shown.lat !== null" type="button" aria-label="Zoom to the vehicle" title="Zoom to the vehicle" class="hover:text-primary" @click="look(16)"><UIcon name="i-bx-crosshair" class="block size-3.5" /></button>
                        </p>
                    </div>
                    <UButton size="xs" color="neutral" variant="ghost" icon="i-bx-minus" aria-label="Close" @click="unpick" />
                </div>

                <template v-if="method === 'live' && shown">
                    <div class="space-y-2">
                        <p class="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                            <span class="flex items-center gap-1"><UIcon name="i-bx-calendar" class="size-4" />{{ shown.recorded_at ? formatDateTime(shown.recorded_at) : 'Not seen in 7 days' }}</span>
                            <a v-if="shown.lat !== null" :href="mapUrl(shown)" target="_blank" rel="noopener" title="View on Google Maps" class="flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-400"><UIcon name="i-bx-location" class="size-4" />{{ shown.lat.toFixed(4) }} {{ shown.lng?.toFixed(4) }}</a>
                        </p>
                        <p v-if="shown.has_tracker" class="flex items-start gap-1 text-xs" :class="{ 'font-semibold text-red-700 dark:text-red-400': shown.unbooked }"><UIcon :name="shown.unbooked ? 'i-bx-alert-triangle' : 'i-bx-calendar-check'" class="size-4 shrink-0" />{{ jobText(shown) }}</p>
                        <p v-if="shown.has_tracker" class="flex justify-between text-xs">
                            <span v-for="l in levels" :key="l.name" class="flex items-center gap-1" :title="l.value === null ? 'Not known' : `${l.value}%`">
                                {{ l.name }}<span class="block h-1.5 w-7 border border-gray-300"><span class="block h-full" :style="{ width: `${l.value ?? 0}%`, backgroundColor: l.color }" /></span>
                            </span>
                        </p>
                        <p class="flex items-center justify-between text-xs">
                            <span class="flex items-center gap-1"><UIcon name="i-bx-tachometer" class="size-4" />{{ shown.speed_kmh ?? '—' }} km/h</span>
                            <span class="flex items-center gap-1"><UIcon name="i-bx-truck" class="size-4" />{{ km(shown) }}</span>
                            <span class="flex items-center gap-1" :title="stateInfo(shown).label"><UIcon :name="stateInfo(shown).icon" class="size-4" :class="stateInfo(shown).color" />{{ sinceOf(shown) ?? stateInfo(shown).label }}</span>
                        </p>
                        <p class="border-t border-(--ops-border) pt-2 font-semibold">Data</p>
                        <p v-if="shown.live" class="flex justify-between text-xs">
                            <span>In <span v-for="(on, i) in shown.live.inputs" :key="i" class="ml-1" :class="on ? 'font-bold text-green-600' : 'text-gray-400'" :title="on ? 'On' : 'Off'">{{ i + 1 }}</span></span>
                            <span>Out <span class="ml-1" :class="shown.live.output ? 'font-bold text-green-600' : 'text-gray-400'" :title="shown.live.output ? 'On' : 'Off'">1</span></span>
                        </p>
                        <dl class="grid grid-cols-3 gap-1">
                            <div v-for="[name, value] in tiles" :key="name" class="border border-(--ops-border)">
                                <dt class="bg-gray-100 px-1 py-1 text-[11px] font-medium dark:bg-white/5">{{ name }}</dt><dd class="break-words px-1 py-1.5 text-xs">{{ value }}</dd>
                            </div>
                        </dl>
                        <table class="w-full text-xs">
                            <tbody><tr v-for="[name, value] in about" :key="name" class="border border-(--ops-border)"><th class="w-1/2 bg-gray-100 px-1.5 py-1 text-left font-medium dark:bg-white/5">{{ name }}</th><td class="break-all px-1.5 py-1">{{ value }}</td></tr></tbody>
                        </table>
                        <div v-if="canWrite" class="flex flex-wrap gap-2">
                            <UButton size="xs" variant="outline" icon="i-bx-plus" :label="shown.has_tracker ? 'Change tracker' : 'Fit tracker'" @click="askTracker(shown)" />
                            <UButton v-if="shown.has_tracker" size="xs" color="error" variant="outline" icon="i-bx-trash" label="Remove tracker" @click="askRemove(shown)" />
                        </div>
                    </div>
                </template>

                <template v-else-if="method === 'alerts'">
                    <USelect v-model="alertKindPicked" :items="[{ label: 'All alerts', value: 'all' }, ...kinds.map((k) => ({ label: k, value: k }))]" aria-label="Kind of alert" size="sm" class="w-full" />
                    <UAlert v-if="alertError" class="mt-2" color="error" variant="soft" :title="alertError" />
                    <p class="my-2 text-xs text-gray-500">{{ alertRows.length }} in the last 24 hours{{ shown ? '' : ', all vehicles' }}</p>
                    <ul>
                        <li v-for="a in alertRows.slice((alertPage - 1) * ALERT_PAGE, alertPage * ALERT_PAGE)" :key="a.id">
                            <button type="button" class="w-full border-b border-(--ops-border) py-1.5 text-left text-xs hover:bg-primary/5" @click="locate(a)">
                                <span class="block truncate font-medium text-red-700 dark:text-red-400" :title="a.type">{{ a.type }}</span>
                                <span class="flex justify-between gap-2 text-gray-500"><span>{{ a.plate_no }}, {{ formatDateTime(a.at) }}</span><span class="shrink-0">{{ a.speed_kmh ?? '—' }} km/h</span></span>
                            </button>
                        </li>
                    </ul>
                    <UPagination v-if="alertRows.length > ALERT_PAGE" v-model:page="alertPage" size="xs" :sibling-count="0" class="mt-3" :total="alertRows.length" :items-per-page="ALERT_PAGE" />
                </template>

                <template v-else-if="method === 'unbooked'">
                    <form class="space-y-2" @submit.prevent="fetchUnbooked">
                        <label class="flex items-center gap-2 text-sm"><span class="w-10">From</span><UInput v-model="ask.from" type="datetime-local" class="flex-1" /></label>
                        <label class="flex items-center gap-2 text-sm"><span class="w-10">To</span><UInput v-model="ask.to" type="datetime-local" class="flex-1" /></label>
                        <UButton type="submit" block icon="i-bx-search" label="Fetch" :loading="fetching" />
                    </form>
                    <UAlert v-if="fetchError" class="mt-2" color="warning" variant="soft" :title="fetchError" />
                    <template v-if="drives">
                        <p class="my-2 text-xs text-gray-500">{{ drives.length }} {{ drives.length === 1 ? 'drive' : 'drives' }} without a booking{{ shown ? '' : ', all vehicles' }}. Check for a workshop visit or a booking not keyed in before calling it misuse.</p>
                        <ul>
                            <li v-for="d in drives" :key="`${d.vehicle_id} ${d.from}`">
                                <button type="button" title="Show the track" class="w-full border-b border-(--ops-border) py-1.5 text-left text-xs hover:bg-primary/5" @click="openDrive(d)">
                                    <span class="flex justify-between gap-2 font-medium text-red-700 dark:text-red-400"><span>{{ d.plate_no }}</span><span class="shrink-0">{{ d.km }} km, {{ d.minutes }} min</span></span>
                                    <span class="block text-gray-500">{{ formatDateTime(d.from) }}, up to {{ d.top_speed_kmh }} km/h</span>
                                    <span v-if="d.last_job" class="block text-gray-500">Last booking: {{ jobName(d.last_job) }}</span>
                                    <span v-if="d.next_job" class="block text-gray-500">Next booking: {{ jobName(d.next_job) }}</span>
                                </button>
                            </li>
                        </ul>
                    </template>
                </template>

                <template v-else-if="isTrack">
                    <form class="space-y-2" @submit.prevent="fetchTrack">
                        <label class="flex items-center gap-2 text-sm"><span class="w-10">From</span><UInput v-model="ask.from" type="datetime-local" class="flex-1" /></label>
                        <label class="flex items-center gap-2 text-sm"><span class="w-10">To</span><UInput v-model="ask.to" type="datetime-local" class="flex-1" /></label>
                        <UButton type="submit" block icon="i-bx-search" label="Fetch" :loading="fetching" />
                    </form>
                    <p v-if="!shown && !fetchError" class="mt-2 text-sm text-gray-500">Pick a vehicle in the list or on the map.</p>
                    <UAlert v-if="fetchError" class="mt-2" color="warning" variant="soft" :title="fetchError" />
                    <template v-if="result && method === 'distance'">
                        <dl class="mt-3 grid grid-cols-2 gap-2">
                            <div v-for="[name, value] in distanceFacts" :key="name" class="rounded border border-(--ops-border) px-2 py-1.5">
                                <dt class="text-xs text-gray-500">{{ name }}</dt><dd class="text-sm font-medium">{{ value }}</dd>
                            </div>
                        </dl>
                        <p class="mt-2 text-xs text-gray-500">Estimate from {{ points.length }} GPS positions.</p>
                    </template>
                    <template v-if="result && method === 'history'">
                        <p v-if="!points.length" class="mt-3 text-sm text-gray-500">No records.</p>
                        <ul v-else class="mt-3 text-sm">
                            <li v-for="p in historyRows" :key="p.at">
                                <button type="button" class="flex w-full justify-between gap-2 border-b border-(--ops-border) py-1.5 text-left hover:text-primary" @click="focus = { lat: p.lat, lng: p.lng }">
                                    <span>{{ formatDateTime(p.at) }}</span><span class="text-gray-500">{{ p.speed_kmh === null ? '—' : `${p.speed_kmh} km/h` }}</span>
                                </button>
                            </li>
                        </ul>
                        <UPagination v-if="points.length > HISTORY_PAGE" v-model:page="historyPage" size="xs" :sibling-count="0" class="mt-3" :total="points.length" :items-per-page="HISTORY_PAGE" />
                    </template>
                </template>
            </div>
        </aside>

        <!-- Map -->
        <div class="relative order-1 h-[60dvh] w-full shrink-0 md:order-2 md:h-full md:w-auto md:min-w-0 md:flex-1">
            <FleetTrackMap
                ref="mapBox" :markers="points.length ? [] : markers" :path="points" :focus="focus" :labels="labels" :places="places" :pin="pin"
                :popup="!!shown && !isTrack && !pin" class="size-full !rounded-none" @pick="pick"
            >
                <template #popup>
                    <FleetTrackPopup
                        v-if="shown" :vehicle="shown" :live="isLive(shown)" :state-label="stateInfo(shown).label" :since="sinceOf(shown)" :following="following" :can-write="canWrite"
                        @close="unpick" @copy="copyId(shown.tracker_id ?? '')" @history="setMethod('history')" @alerts="setMethod('alerts')" @follow="follow" @locate="look(16)" @tracker="askTracker(shown)"
                    />
                </template>
            </FleetTrackMap>
            <div class="absolute left-14 top-2.5 z-10 flex items-center rounded bg-(--ops-card) shadow-md">
                <UDropdownMenu :items="alertItems"><UButton color="neutral" variant="ghost" icon="i-bx-bell" label="Alert" trailing-icon="i-bx-chevron-down" /></UDropdownMenu>
                <UDropdownMenu :items="typeItems"><UButton color="neutral" :variant="type === 'all' ? 'ghost' : 'soft'" icon="i-bx-truck" trailing-icon="i-bx-chevron-down" aria-label="Vehicle type" title="Vehicle type" /></UDropdownMenu>
                <UDropdownMenu :items="viewItems"><UButton color="neutral" variant="ghost" icon="i-bx-eye" trailing-icon="i-bx-chevron-down" aria-label="Show on the map" title="Show on the map" /></UDropdownMenu>
                <UButton color="neutral" :variant="placesOn ? 'soft' : 'ghost'" icon="i-bx-location" label="POI" title="Places" :aria-pressed="placesOn" :loading="placesOn && placeList.pending.value" @click="togglePlaces" />
                <UButton color="neutral" variant="ghost" icon="i-bx-map" aria-label="Show all vehicles" title="Show all vehicles" @click="mapBox?.fitAll()" />
            </div>
            <FleetAlertCards :alerts="cards" :sound="kept.sound" class="absolute right-2 top-14 z-10 md:top-2.5" :class="{ 'max-md:hidden': shown && !isTrack && !pin }" @locate="locate" @close="closeCards" @hide="kept = { ...kept, cards: false }" @update:sound="setSound" />
            <button
                type="button" class="absolute left-0 top-1/2 z-10 hidden h-11 w-4 -translate-y-1/2 place-items-center rounded-r bg-(--ops-card) shadow md:grid"
                :aria-label="panelOpen ? 'Hide the vehicle panel' : 'Show the vehicle panel'" @click="panelOpen = !panelOpen"
            >
                <UIcon :name="panelOpen ? 'i-bx-chevron-left' : 'i-bx-chevron-right'" class="size-4" />
            </button>
            <p v-if="points.length" class="absolute bottom-6 left-1/2 z-10 -translate-x-1/2 rounded bg-(--ops-card) px-3 py-1 text-xs shadow">{{ shown?.plate_no }}: green is the start, red the last position</p>
        </div>
    </div>
    <OpsDeleteModal :action="del" />
    <OpsFormModal v-model:open="form.open" :title="`Tracker of ${form.data.plate}`" :saving="form.saving" :error="form.error" submit-label="Fit" @submit="saveTracker">
        <OpsFormField label="Tracker ID (TrackExtreme, Trackers page)" required :error="fieldError('tracker_id')"><UInput v-model="form.data.tracker_id" class="w-full" /></OpsFormField>
        <OpsFormField label="Dashboard odometer now (km)" required :error="fieldError('odometer_baseline_km')"><UInput v-model="form.data.odometer_baseline_km" type="number" min="0" class="w-full" /></OpsFormField>
    </OpsFormModal>
</template>
