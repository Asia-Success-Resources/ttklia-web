<script setup lang="ts">
import type { VanBookingColumnKey, VanBookingRow } from '~/utils/vanBookings'
import type { VanRow } from '~/utils/vanBoard'

// The van bookings board (fleet /van/bookings; user, 9 Dec 2026): the van trips board as it was (user, 10 Dec 2026:
// "bookings stay as the original trip style"), one row per booking in its columns, one table per date. A booking has its booking ID from the start; it waits at its
// pickup point until it is put on a trip with a driver (VanAssignModal, or Van > Trips), and from then on its Trip
// columns show the trip's ID, driver, phone and car. A booking on a trip may move to a later trip at the same point
// (another driver) or go back to waiting. The receipt is the GGM "Van Namelist" sheet (pages/van/namelist.vue).
// GET/POST/PATCH/DELETE /fleet/van-bookings, POST /fleet/van-bookings/{uuid}/trip, PUT /fleet/bookings/{uuid}/passengers.

const toast = useToast()
const api = useFleetApi()
const { can } = useMe()
const canWrite = computed(() => can('fleet.van_seats.write') || can('fleet.van_trips.write'))
const canPlan = computed(() => can('fleet.van_trips.write'))

const today = todayYmd()
const activeMonth = ref(today.slice(0, 7))
function monthRange(month: string) {
    const [y, m] = month.split('-').map(Number) as [number, number]
    return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) }
}
const list = useApiAll<VanBookingRow>({ path: '/fleet/van-bookings', workspaceScoped: true, query: () => monthRange(activeMonth.value), max: 5000 })
// The month's trips: where a booking may move (a later trip at its point).
const trips = useApiAll<VanRow>({ path: '/fleet/van-trips', workspaceScoped: true, query: () => monthRange(activeMonth.value), max: 5000 })
const routes = useApiAll<{ id: number; name: string; code: string; status: string }>({ path: '/fleet/van-routes', workspaceScoped: true })
const monthCounts = ref<{ month: string; bookings: number }[]>([])
async function loadMonths() {
    try {
        monthCounts.value = (await api.get<{ data: { month: string; bookings: number }[] }>('/fleet/van-bookings/months')).data
    } catch {
        monthCounts.value = []
    }
}
const reload = () => Promise.all([list.load(), trips.load(), loadMonths()])
onMounted(() => {
    reload()
    routes.load()
})
watch(activeMonth, () => Promise.all([list.load(), trips.load()]))

async function patch(b: VanBookingRow, body: Record<string, unknown>, what: string) {
    try {
        await api.patch(`/fleet/van-bookings/${b.uuid}`, body)
        toast.add({ title: `${what} saved`, color: 'success' })
    } catch (e) {
        toast.add({ title: `${what} not saved`, description: fleetError(e), color: 'error', icon: 'i-bx-alert-circle' })
    }
    await list.load()
}

// ---------------------------------------------------------------- months, dates and pickup points
const addedMonths = ref<string[]>([])
const addedDates = ref<string[]>([])
const collapsed = ref<Record<string, boolean>>({})
const searchQuery = ref('')

const months = computed(() => {
    const counts = new Map(monthCounts.value.map((m) => [m.month, m.bookings]))
    const keys = new Set([today.slice(0, 7), ...addedMonths.value, ...counts.keys()])
    return [...keys].sort().map((month) => ({ month, groups: month === activeMonth.value ? list.rows.value.length : (counts.get(month) ?? 0) }))
})
function selectMonth(month: string) {
    if (dateFilter.value && !dateFilter.value.startsWith(month)) dateFilter.value = ''
    activeMonth.value = month
}
function addMonth() {
    const [y, m] = months.value.at(-1)!.month.split('-').map(Number) as [number, number]
    const next = ymd(new Date(y, m, 1)).slice(0, 7)
    addedMonths.value.push(next)
    activeMonth.value = next
}
const monthLabel = computed(() => {
    const [y, m] = activeMonth.value.split('-').map(Number) as [number, number]
    return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
})

function matches(b: VanBookingRow): boolean {
    const q = searchQuery.value.trim().toLowerCase()
    if (!q) return true
    return [b.reference, b.trip_no, b.guest_name, b.guest_phone, b.pickup_point_name, b.driver_name, b.vehicle_plate, b.remarks, ...b.passengers.flatMap((p) => [p.name, p.id_no])]
        .some((v) => v?.toLowerCase().includes(q))
}

// Date filter (user, 11 Dec 2026): one day only; its month opens with it.
const dateFilter = ref('')
watch(dateFilter, (d) => { if (d && !d.startsWith(activeMonth.value)) activeMonth.value = d.slice(0, 7) })
/** Dates of the month (newest first), each with its bookings by pickup time. */
const groups = computed(() => {
    const byDate: Record<string, VanBookingRow[]> = {}
    for (const b of list.rows.value) (byDate[b.service_date] ||= []).push(b)
    const dates = [...new Set([...Object.keys(byDate), ...addedDates.value])].filter((d) => d.startsWith(activeMonth.value) && (!dateFilter.value || d === dateFilter.value)).sort()
    return dates.map((date, i) => {
        const all = byDate[date] ?? []
        const items = all.filter(matches).sort((a, b) => a.pickup_at.localeCompare(b.pickup_at) || a.reference.localeCompare(b.reference))
        return { date, title: groupTitle(date), color: GROUP_COLOURS[i % GROUP_COLOURS.length]!, all, items }
    }).reverse()
})
const livePax = (items: VanBookingRow[]) => items.filter((b) => !CLOSED_BOOKING.includes(b.status)).reduce((n, b) => n + b.pax_count, 0)
const waitingOf = (items: VanBookingRow[]) => items.filter(isWaiting)
/** The summary row, as the trips board: the time range, the status mix and the pax. */
function timeRange(items: VanBookingRow[], key: 'pickupTime' | 'returnTime'): string {
    const times = items.filter((b) => !CLOSED_BOOKING.includes(b.status)).map((b) => bookingCellValue(b, key)).filter(Boolean).sort()
    if (!times.length) return ''
    return times[0] === times.at(-1) ? times[0]! : `${times[0]} - ${times.at(-1)}`
}
function statusBreakdown(items: VanBookingRow[]) {
    const counts = new Map<string, number>()
    for (const b of items) {
        const c = bookingStatus(b).color
        counts.set(c, (counts.get(c) ?? 0) + 1)
    }
    return [...counts].map(([color, n]) => ({ color, percent: (n / items.length) * 100 }))
}

// ---------------------------------------------------------------- add a booking (staff), with the public form's fields
const paxLookup = usePassengerLookup()
const { form: addForm, fieldError: addError, show: showAdd, submit: submitAdd } = useFormModal(() => ({
    date: '', van_route_id: undefined as number | undefined, pickup: '09:00', back: '', remarks: '',
    phone: '', passengers: [{ name: '', id_no: '' }] as { name: string; id_no: string }[],
}))
const routeItems = computed(() => routes.rows.value.filter((r) => r.status === 'active').map((r) => ({ label: `${r.name} (${r.code})`, value: r.id })))
// Pick up and return times come with the pickup point (user, 11 Dec 2026: "disable the time input as from pickup point
// there's already pickup and return time"): the online form's points (GET /fleet/online-booking, config
// fleet_online_booking.php) by van_route code. A route with no point there, or points at different times, stays typed.
const publicApi = useApi()
const pointTimes = ref<Map<string, { departs: string; returns: string } | null>>(new Map())
async function loadPointTimes() {
    if (pointTimes.value.size) return
    try {
        const points = (await publicApi.get<{ data: { pickup_points: { van_route?: string; departs: string; returns: string }[] } }>('/fleet/online-booking')).data.pickup_points
        const map = new Map<string, { departs: string; returns: string } | null>()
        for (const p of points) {
            if (!p.van_route) continue
            const seen = map.get(p.van_route)
            map.set(p.van_route, seen === undefined || (seen && seen.departs === p.departs && seen.returns === p.returns) ? { departs: p.departs, returns: p.returns } : null)
        }
        pointTimes.value = map
    } catch {
        // Times stay typed by hand.
    }
}
const addTimes = computed(() => {
    const code = routes.rows.value.find((r) => r.id === addForm.data.van_route_id)?.code
    return code ? pointTimes.value.get(code) ?? null : null
})
watch(addTimes, (t) => {
    if (t) Object.assign(addForm.data, { pickup: t.departs, back: t.returns })
})
function addBooking(date: string, routeId?: number | null) {
    loadPointTimes()
    showAdd({ date, van_route_id: routeId ?? undefined })
}
async function saveBooking() {
    let made = ''
    const saved = await submitAdd(async (d) => {
        made = (await api.post<{ data: VanBookingRow }>('/fleet/van-bookings', {
        date: d.date, van_route_id: d.van_route_id, pickup_time: d.pickup, return_time: d.back || null, remarks: d.remarks || null,
        phone: d.phone, passengers: d.passengers.map((p) => ({ name: p.name, id_no: p.id_no })),
        })).data.reference
    })
    if (saved) {
        toast.add({ title: `Booking ${made} made`, description: 'It waits for a trip with a driver.', color: 'success' })
        await reload()
    }
}
const newDate = ref('')
function addDate() {
    if (!newDate.value) return
    if (!addedDates.value.includes(newDate.value)) addedDates.value.push(newDate.value)
    activeMonth.value = newDate.value.slice(0, 7)
    addBooking(newDate.value)
    newDate.value = ''
}

// ---------------------------------------------------------------- passengers popup (view and edit)
const paxView = reactive({ open: false, booking: null as VanBookingRow | null, editing: false, saving: false, phone: '', passengers: [] as { name: string; id_no: string }[], errors: {} as Record<string, string[]>, error: '' })
const paxErr = (key: string) => paxView.errors[key]?.[0]
function openPassengers(b: VanBookingRow) {
    Object.assign(paxView, { open: true, booking: b, editing: false, errors: {}, error: '' })
}

// ---------------------------------------------------------------- trip popup: every passenger on the booking's trip
// (user, 10 Dec 2026: "Trip ID in booking opens the same modal as the passenger details but list all under same trips")
const tripView = reactive({ open: false, booking: null as VanBookingRow | null })
const tripBookings = computed(() => {
    const b = tripView.booking
    if (!b?.van_trip_id) return []
    return list.rows.value.filter((x) => x.van_trip_id === b.van_trip_id && !CLOSED_BOOKING.includes(x.status))
        .sort((x, y) => x.reference.localeCompare(y.reference))
})
const tripLines = computed(() => tripBookings.value.flatMap((b) =>
    (b.passengers.length ? b.passengers : [{ seq: 1, name: b.guest_name ?? '', id_no: null, phone: b.guest_phone }])
        .map((p) => ({ booking: b, name: p.name, id_no: p.id_no }))))
function openTrip(b: VanBookingRow) {
    Object.assign(tripView, { open: true, booking: b })
}
function openFromTrip(b: VanBookingRow) {
    tripView.open = false
    openPassengers(b)
}
function editPassengers() {
    const b = paxView.booking!
    Object.assign(paxView, {
        editing: true, phone: b.guest_phone ?? '',
        passengers: b.passengers.length ? b.passengers.map((p) => ({ name: p.name ?? '', id_no: p.id_no ?? '' })) : [{ name: b.guest_name ?? '', id_no: '' }],
    })
    paxLookup.checkAll(paxView.passengers)
}
async function savePassengers() {
    const b = paxView.booking!
    Object.assign(paxView, { saving: true, errors: {}, error: '' })
    try {
        await api.put(`/fleet/bookings/${b.uuid}/passengers`, { phone: paxView.phone, passengers: paxView.passengers })
        toast.add({ title: 'Passengers updated', color: 'success' })
        paxView.open = false
        await list.load()
    } catch (e) {
        paxView.errors = (e as { data?: { errors?: Record<string, string[]> } })?.data?.errors ?? {}
        paxView.error = Object.keys(paxView.errors).length ? (paxErr('passengers') ?? '') : fleetError(e)
    } finally {
        paxView.saving = false
    }
}

// ---------------------------------------------------------------- trip: make one, move to a later one, take off
const assign = reactive({ open: false, date: '', routeId: null as number | null, preselect: [] as string[] })
const waitingAll = computed(() => list.rows.value.filter(isWaiting))
function openAssign(date: string, routeId: number | null, preselect: string[] = []) {
    Object.assign(assign, { open: true, date, routeId, preselect })
}

const actions = reactive({ booking: null as VanBookingRow | null, x: 0, y: 0, anchor: 0 })
function openActions(b: VanBookingRow, event: MouseEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    Object.assign(actions, { booking: actions.booking === b ? null : b, x: rect.left + rect.width / 2, y: rect.bottom + 8, anchor: rect.top })
}
/** Trips the booking may move to: same day and point, not closed, later than its trip, with room. */
const moveTargets = computed(() => {
    const b = actions.booking
    if (!b || CLOSED_BOOKING.includes(b.status)) return []
    const from = b.van_trip_id ? trips.rows.value.find((t) => t.id === b.van_trip_id) : null
    return trips.rows.value.filter((t) =>
        t.id !== b.van_trip_id && t.service_date === b.service_date && t.van_route_id === b.van_route_id
        && !['completed', 'cancelled', 'departed', 'at_destination', 'returned'].includes(t.status)
        && (!from || t.pickup_at >= from.pickup_at),
    ).map((t) => {
        const free = t.capacity == null ? null : t.capacity - (t.pax_count ?? 0)
        return { trip: t, free, fits: free === null || free >= b.pax_count }
    }).sort((a, z) => a.trip.pickup_at.localeCompare(z.trip.pickup_at))
})
async function moveTo(tripId: number | null) {
    const b = actions.booking
    actions.booking = null
    if (!b) return
    try {
        await api.post(`/fleet/van-bookings/${b.uuid}/trip`, { van_trip_id: tripId })
        toast.add({ title: tripId ? `${b.reference} moved` : `${b.reference} back to waiting`, color: 'success' })
    } catch (e) {
        toast.add({ title: 'Not moved', description: fleetError(e), color: 'error', icon: 'i-bx-alert-circle' })
    }
    await Promise.all([list.load(), trips.load()])
}
// ---------------------------------------------------------------- driver exchange on an assigned booking's trip
// The Driver cell of a booking on a trip with a driver opens a picker that swaps the trip's driver, with their usual
// car (user, 11 Dec 2026: "allow driver exchange after driver has been set"; chosen: change the trip's driver). It
// changes the whole trip, as on Van > Trips: release the driver being replaced (a van replaces everyone), then
// POST /fleet/assignments. A limo takes the replaced driver's leg. Not once the trip has left.
const drivers = useApiAll<{ id: number; name: string; usual_vehicle: string | null; usual_vehicle_id: number | null; usual_vehicle_type: string | null; day_status: string }>({
    path: '/fleet/drivers/today',
    workspaceScoped: true,
})
const WORKED_TRIP = ['completed', 'cancelled', 'departed', 'at_destination', 'returned']
const tripOf = (b: VanBookingRow) => (b.van_trip_id ? trips.rows.value.find((t) => t.id === b.van_trip_id) ?? null : null)
/** On a trip with a driver that has not left: its driver may be exchanged. */
const canExchange = (b: VanBookingRow) => {
    const t = tripOf(b)
    return canPlan.value && !!t && !!b.drivers.length && !WORKED_TRIP.includes(t.status) && !CLOSED_BOOKING.includes(b.status)
}
const driverPick = reactive({ booking: null as VanBookingRow | null, replace: null as number | null, query: '', x: 0, y: 0, anchor: 0, saving: false })
function openDriverPick(b: VanBookingRow, event: MouseEvent) {
    actions.booking = null
    if (driverPick.booking === b) { driverPick.booking = null; return }
    if (!drivers.rows.value.length) drivers.load()
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    Object.assign(driverPick, { booking: b, replace: b.drivers[0]?.assignment_id ?? null, query: '', x: rect.left + rect.width / 2, y: rect.bottom + 8, anchor: rect.top })
}
const driverOptions = computed(() => {
    const q = driverPick.query.trim().toLowerCase()
    const onTrip = new Set(driverPick.booking?.drivers.map((d) => d.driver_id) ?? [])
    return drivers.rows.value
        .filter((d) => !onTrip.has(d.id) && (!q || d.name.toLowerCase().includes(q)))
        .map((d) => ({
            ...d,
            sub: d.day_status === 'available' ? [d.usual_vehicle, d.usual_vehicle_type ? (d.usual_vehicle_type === 'van' ? 'Van' : 'Limo') : ''].filter(Boolean).join(' · ') : d.day_status.replace(/_/g, ' '),
        }))
})
async function exchangeDriver(driverId: number) {
    const b = driverPick.booking
    const trip = b ? tripOf(b) : null
    const driver = drivers.rows.value.find((d) => d.id === driverId)
    if (!b || !trip || !driver) return
    if (!driver.usual_vehicle_id) {
        toast.add({ title: 'No usual vehicle for this driver', color: 'warning', icon: 'i-bx-alert-circle' })
        return
    }
    const isVan = driver.usual_vehicle_type === 'van'
    const replaced = b.drivers.find((d) => d.assignment_id === driverPick.replace) ?? b.drivers[0]!
    const off = isVan ? b.drivers : b.drivers.filter((d) => d.assignment_id === replaced.assignment_id || d.is_van)
    const others = list.rows.value.filter((r) => r.van_trip_id === trip.id && r.uuid !== b.uuid && !CLOSED_BOOKING.includes(r.status)).length
    if (!confirm(`Change the driver of trip ${trip.trip_no}: ${off.map((d) => d.name ?? '?').join(', ')} off, ${driver.name} on.${others ? ` This changes the driver for ${others} other booking${others === 1 ? '' : 's'} on the trip too.` : ''}`)) return
    driverPick.saving = true
    try {
        for (const d of off) await api.post(`/fleet/assignments/${d.assignment_id}/release`)
        await api.post('/fleet/assignments', {
            van_trip_id: trip.id, driver_id: driver.id, vehicle_id: driver.usual_vehicle_id, ...(isVan ? {} : { leg: replaced.is_van ? 'both' : replaced.leg }),
        })
        toast.add({ title: `${driver.name} now drives ${trip.trip_no}`, color: 'success' })
    } catch (e) {
        toast.add({ title: 'Driver not changed', description: fleetError(e), color: 'error', icon: 'i-bx-alert-circle' })
    } finally {
        driverPick.saving = false
        driverPick.booking = null
    }
    await Promise.all([list.load(), trips.load(), drivers.load()])
}
async function cancelBooking() {
    const b = actions.booking
    actions.booking = null
    if (!b || !confirm(`Cancel booking ${b.reference}? It comes off its trip.`)) return
    await patch(b, { status: 'cancelled' }, 'Cancellation')
    await trips.load()
}
async function restoreBooking() {
    const b = actions.booking
    actions.booking = null
    if (b) await patch(b, { status: 'confirmed' }, 'Booking')
}
// A booking's receipt lists that booking's passengers only, also once it is on a trip (user, 10 Dec 2026): the
// trip's car and driver still fill the header. The whole trip's namelist prints from Van > Trips.
function openTripNamelist(tripId: number, sheet?: 'manifest') {
    window.open(`/van/namelist?trip=${tripId}${sheet ? `&sheet=${sheet}` : ''}`, '_blank')
}
function openReceipt(b: VanBookingRow) {
    window.open(`/van/namelist?booking=${b.uuid}`, '_blank')
}

// ---------------------------------------------------------------- inline edits (waiting bookings only for times)
function saveTime(b: VanBookingRow, key: VanBookingColumnKey, value: string) {
    if (!value) return
    patch(b, { [key === 'returnTime' ? 'return_time' : 'pickup_time']: value }, key === 'returnTime' ? 'Return time' : 'Pick up time')
}
function commitRemarks(event: Event, b: VanBookingRow) {
    const el = event.target as HTMLElement
    el.blur()
    patch(b, { remarks: el.innerText.trim() || null }, 'Remarks')
}
function revertEdit(event: Event, saved: string | null) {
    ;(event.target as HTMLElement).innerText = saved ?? ''
}
const chipStyle = (b: VanBookingRow) => {
    const bg = bookingStatus(b).color
    return { backgroundColor: bg, color: statusTextColor(bg) }
}

// ---------------------------------------------------------------- select and delete
const picked = ref(new Set<string>())
function togglePick(b: VanBookingRow) {
    const next = new Set(picked.value)
    if (next.has(b.uuid)) next.delete(b.uuid)
    else next.add(b.uuid)
    picked.value = next
}
function toggleGroup(items: VanBookingRow[]) {
    const all = items.length > 0 && items.every((b) => picked.value.has(b.uuid))
    const next = new Set(picked.value)
    for (const b of items) {
        if (all) next.delete(b.uuid)
        else next.add(b.uuid)
    }
    picked.value = next
}
const del = useDeleteAction()
function deletePicked() {
    const rows = list.rows.value.filter((b) => picked.value.has(b.uuid))
    if (!rows.length) return
    del.ask({
        title: `Delete ${rows.length} booking${rows.length === 1 ? '' : 's'}`,
        message: 'For bookings keyed in by mistake: they come off their trips. Cancel a real booking instead.',
        done: `${rows.length} deleted`,
        run: async () => {
            const failed: string[] = []
            for (const b of rows) {
                try {
                    await api.del(`/fleet/van-bookings/${b.uuid}`)
                    picked.value.delete(b.uuid)
                } catch (e) {
                    failed.push(`${b.reference}: ${fleetError(e)}`)
                }
            }
            picked.value = new Set(picked.value)
            await reload()
            if (failed.length) throw { data: { detail: `Not deleted: ${failed.join(' · ')}` } }
        },
    })
}

const REF_WIDTH = 150
const tripCols = VAN_BOOKING_COLUMNS
</script>

<template>
    <div class="isolate flex h-[calc(100dvh-6rem)] min-h-0 overflow-hidden rounded-md bg-zinc-900 font-sans text-(--gm-board-text) md:h-[calc(100dvh-7rem)]">
        <LimoMonthPanel :months="months" :active="activeMonth" @select="selectMonth" @add="addMonth" />

        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
            <div class="shrink-0 border-b border-(--gm-board-border-strong) px-5 pb-0 pt-4">
                <div class="flex items-center gap-1 pb-3">
                    <h1 class="text-[26px] font-bold leading-tight text-white">Van bookings</h1>
                    <span class="ml-2 self-end pb-1 text-[15px] text-(--gm-board-placeholder)">{{ monthLabel }}</span>
                </div>
                <div class="flex flex-wrap items-center gap-2 py-2.5">
                    <template v-if="canWrite">
                        <input v-model="newDate" type="date" class="time-input h-8 rounded border border-(--gm-board-border-strong) bg-transparent px-2 text-sm" aria-label="Booking date">
                        <button type="button" class="flex h-8 items-center rounded bg-(--gm-action) px-3.5 text-sm font-medium text-white transition hover:bg-(--gm-action-hover) disabled:opacity-50" :disabled="!newDate" @click="addDate">
                            New booking
                        </button>
                    </template>
                    <div class="flex items-center gap-1">
                        <input v-model="dateFilter" type="date" class="time-input h-8 rounded border border-(--gm-board-border-strong) bg-transparent px-2 text-sm" aria-label="Show one date" title="Show one date">
                        <button v-if="dateFilter" type="button" class="flex size-8 items-center justify-center rounded text-(--gm-board-placeholder) hover:bg-(--gm-board-chip) hover:text-white" aria-label="Clear date filter" @click="dateFilter = ''">
                            <UIcon name="i-bx-x" class="size-4" />
                        </button>
                    </div>
                    <div class="relative">
                        <UIcon name="i-bx-search" class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-(--gm-board-placeholder)" />
                        <input v-model="searchQuery" type="text" placeholder="Search booking, trip, name, Genting ID" aria-label="Search bookings" class="h-8 w-72 rounded border-none bg-transparent pl-8 pr-2 text-sm text-(--gm-board-text) placeholder-(--gm-board-placeholder) focus:outline-none focus:ring-2 focus:ring-(--gm-focus)">
                    </div>
                    <NuxtLink to="/van/trips" class="ml-auto flex h-8 items-center gap-1.5 rounded border border-(--gm-action) px-3 text-sm font-medium text-white transition hover:bg-(--gm-action)">
                        <UIcon name="i-bx-bus" class="size-4" /> Trips
                    </NuxtLink>
                </div>
            </div>

            <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
                <AppFetching v-if="list.pending.value && !list.rows.value.length" />
                <p v-else-if="groups.length === 0" class="py-2 text-sm text-(--gm-board-placeholder)">No bookings this month.</p>

                <div v-for="group in groups" :key="group.date" class="mb-3">
                    <div class="flex items-center gap-3" style="height: 40px">
                        <button type="button" class="flex items-center gap-1.5" :style="{ color: group.color }" @click="collapsed[group.date] = !collapsed[group.date]">
                            <UIcon name="i-bxf-chevron-down" class="size-5 transition-transform" :class="{ '-rotate-90': collapsed[group.date] }" />
                            <span class="text-[15px] font-bold">{{ group.title }}</span>
                        </button>
                        <span class="text-xs text-(--gm-board-placeholder)">{{ group.all.length }} booking{{ group.all.length === 1 ? '' : 's' }} · {{ livePax(group.all) }} pax · {{ waitingOf(group.all).length }} waiting</span>
                    </div>

                    <div v-show="!collapsed[group.date]" class="scrollbar-hidden w-full min-w-0 max-h-[75vh] overflow-auto">
                        <div style="width: max-content; min-width: 100%">
                            <div class="overflow-clip rounded-md border border-(--gm-board-border-strong) [overflow-clip-margin:0px]">
                                <!-- Header -->
                                <div class="sticky top-0 z-40 flex items-stretch bg-(--gm-board-header) text-[13px] text-(--gm-board-text-soft) shadow-[0_1px_0_var(--gm-board-border-strong)]" style="height: 42px">
                                    <div :style="{ width: `${CHECKBOX_WIDTH}px` }" class="sticky left-0 z-30 flex shrink-0 items-center justify-center bg-(--gm-board-header)">
                                        <div class="absolute bottom-0 left-0 top-0 w-1.5" :style="{ backgroundColor: group.color }" />
                                        <input type="checkbox" class="size-4 accent-(--gm-focus)" aria-label="Select all" :checked="group.all.length > 0 && group.all.every((b) => picked.has(b.uuid))" @change="toggleGroup(group.all)">
                                    </div>
                                    <div :style="{ width: `${REF_WIDTH}px`, left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 items-center justify-center border-l border-(--gm-board-border-strong) bg-(--gm-board-header) font-medium">Booking ID</div>
                                    <div v-for="col in tripCols" :key="col.key" :style="{ width: `${col.width}px` }" class="flex shrink-0 flex-col items-center justify-center border-l border-(--gm-board-border-strong) leading-tight">
                                        <span v-if="col.group" class="text-[10px] uppercase tracking-wide text-(--gm-board-placeholder)">{{ col.group }}</span>
                                        <span class="font-medium">{{ col.label }}</span>
                                    </div>
                                </div>

                                    <div v-for="b in group.items" :key="b.uuid" class="group/row flex items-stretch border-b border-(--gm-board-border) bg-(--gm-board-row) hover:bg-(--gm-board-row-hover)" :class="{ 'opacity-55': CLOSED_BOOKING.includes(b.status) }" style="height: 38px">
                                        <div :style="{ width: `${CHECKBOX_WIDTH}px` }" class="sticky left-0 z-30 flex shrink-0 items-center justify-center bg-(--gm-board-row) group-hover/row:bg-(--gm-board-row-hover)">
                                            <div class="absolute bottom-0 left-0 top-0 w-1.5" :style="{ backgroundColor: group.color }" />
                                            <input type="checkbox" class="size-4 accent-(--gm-focus) opacity-70 group-hover/row:opacity-100" :aria-label="`Select ${b.reference}`" :checked="picked.has(b.uuid)" @change="togglePick(b)">
                                        </div>
                                        <div :style="{ width: `${REF_WIDTH}px`, left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 items-center justify-between gap-1 border-l border-(--gm-board-border) bg-(--gm-board-row) pl-3 pr-1 text-[13px] group-hover/row:bg-(--gm-board-row-hover)">
                                            <span class="truncate font-mono">{{ b.reference }}</span>
                                            <button type="button" class="flex size-6 items-center justify-center rounded text-(--gm-board-placeholder) opacity-0 hover:text-white group-hover/row:opacity-100" title="Confirmation receipt (van namelist)" @click="openReceipt(b)">
                                                <UIcon name="i-bx-printer" class="size-4" />
                                            </button>
                                        </div>

                                        <template v-for="col in tripCols" :key="col.key">
                                            <div v-if="col.key === 'status'" :style="{ width: `${col.width}px` }" class="shrink-0 border-l border-(--gm-board-border)">
                                                <button type="button" class="flex size-full items-center justify-center px-2 text-[13px] font-medium" :style="chipStyle(b)" :disabled="!canWrite" title="Trip, move or cancel" @click="openActions(b, $event)">
                                                    {{ bookingStatus(b).label }}
                                                </button>
                                            </div>
                                            <div v-else-if="col.key === 'customer'" :style="{ width: `${col.width}px` }" class="flex shrink-0 cursor-pointer items-center justify-center border-l border-(--gm-board-border) text-[13px] text-(--gm-action) hover:underline" :title="b.passengers.map((p) => `${p.name} (${p.id_no ?? '-'})`).join('\n')" @click="openPassengers(b)">
                                                <span class="truncate px-2">{{ bookingCellValue(b, 'customer') || '-' }}</span>
                                            </div>
                                            <div v-else-if="col.key === 'pickupTime' || col.key === 'returnTime'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center border-l border-(--gm-board-border)">
                                                <input
                                                    v-if="isWaiting(b) && canWrite"
                                                    type="time"
                                                    :value="bookingCellValue(b, col.key)"
                                                    class="time-input w-full bg-transparent px-2 text-center text-[13px] outline-none focus:ring-2 focus:ring-(--gm-focus)"
                                                    :aria-label="`${col.label} for ${b.reference}`"
                                                    @change="saveTime(b, col.key, ($event.target as HTMLInputElement).value)"
                                                >
                                                <span v-else class="text-[13px]" :title="b.van_trip_id ? 'The trip\'s time' : undefined">{{ bookingCellValue(b, col.key) || '-' }}</span>
                                            </div>
                                            <div v-else-if="col.key === 'driverName' && isWaiting(b)" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center border-l border-(--gm-board-border)">
                                                <button v-if="canPlan && b.van_route_id" type="button" class="flex items-center gap-1 rounded px-2 py-0.5 text-[13px] text-(--gm-action) hover:bg-(--gm-board-cell-hover)" @click="openAssign(b.service_date, b.van_route_id, [b.uuid])">
                                                    <UIcon name="i-bx-user-plus" class="size-4" /> Assign driver
                                                </button>
                                                <span v-else class="text-[13px] text-(--gm-board-placeholder)">-</span>
                                            </div>
                                            <div v-else-if="col.key === 'driverName' && canExchange(b)" :style="{ width: `${col.width}px` }" class="shrink-0 border-l border-(--gm-board-border)">
                                                <button
                                                    type="button"
                                                    class="group/picker flex size-full items-center justify-center gap-1 px-2 text-[13px] text-(--gm-board-text) hover:bg-(--gm-board-cell-hover)"
                                                    :class="{ 'outline-2 -outline-offset-2 outline-(--gm-action) outline': driverPick.booking === b }"
                                                    :title="`${bookingCellValue(b, col.key) || ''}\nClick to change the trip's driver`"
                                                    @click="openDriverPick(b, $event)"
                                                >
                                                    <span class="truncate">{{ bookingCellValue(b, col.key) || '-' }}</span>
                                                    <UIcon name="i-bx-chevron-down" class="size-4 shrink-0 text-(--gm-board-placeholder) opacity-0 group-hover/picker:opacity-100" />
                                                </button>
                                            </div>
                                            <div v-else-if="col.key === 'remarks'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center border-l border-(--gm-board-border) text-[13px]">
                                                <span
                                                    class="w-full truncate px-2 outline-none"
                                                    :contenteditable="canWrite"
                                                    spellcheck="false"
                                                    :title="b.remarks ?? undefined"
                                                    @keydown.enter.prevent="commitRemarks($event, b)"
                                                    @keydown.esc="($event.target as HTMLElement).blur()"
                                                    @blur="revertEdit($event, b.remarks)"
                                                >{{ b.remarks }}</span>
                                            </div>
                                            <div v-else-if="col.key === 'tripNo' && b.van_trip_id" :style="{ width: `${col.width}px` }" class="flex shrink-0 cursor-pointer select-none items-center justify-center border-l border-(--gm-board-border) text-[13px] text-(--gm-action) hover:underline" title="Everyone on this trip" @click="openTrip(b)">
                                                <span class="truncate px-2 font-mono">{{ bookingCellValue(b, col.key) || '-' }}</span>
                                            </div>
                                            <div v-else :style="{ width: `${col.width}px` }" class="flex shrink-0 select-none items-center justify-center border-l border-(--gm-board-border) text-[13px]" :class="['tripNo', 'driverName', 'driverPhone', 'vehicleNumber'].includes(col.key) ? 'text-(--gm-board-text)' : 'text-(--gm-board-text-muted)'" :title="bookingCellValue(b, col.key) || undefined">
                                                <span class="truncate px-2" :class="{ 'font-mono': col.key === 'tripNo' }">{{ bookingCellValue(b, col.key) || '-' }}</span>
                                            </div>
                                        </template>
                                    </div>

                                <div v-if="canWrite" class="flex items-stretch bg-(--gm-board-row)" style="height: 38px">
                                    <div class="sticky left-0 flex items-center bg-(--gm-board-row)" :style="{ paddingLeft: `${CHECKBOX_WIDTH}px` }">
                                        <button type="button" class="px-3 text-[13px] text-(--gm-board-placeholder) hover:text-(--gm-board-text)" @click="addBooking(group.date)">+ Add booking</button>
                                    </div>
                                </div>
                            </div>
                            <!-- Summary, as the trips board: time ranges, status mix, total pax. -->
                            <div class="sticky bottom-0 z-40 flex items-stretch" style="height: 44px">
                                <div :style="{ width: `${CHECKBOX_WIDTH + REF_WIDTH}px` }" class="sticky left-0 z-30 shrink-0 bg-zinc-900" />
                                <div class="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-b-md border-x border-b border-(--gm-board-border-group) bg-(--gm-board-row)">
                                    <template v-for="(col, i) in tripCols" :key="col.key">
                                        <div v-if="col.type === 'time'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center border-l border-(--gm-board-border)">
                                            <span v-if="timeRange(group.items, col.key as 'pickupTime' | 'returnTime')" class="whitespace-nowrap rounded-full bg-(--gm-time-pill) px-3 py-1 text-xs font-medium text-white">{{ timeRange(group.items, col.key as 'pickupTime' | 'returnTime') }}</span>
                                        </div>
                                        <div v-else-if="col.type === 'status'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center px-3">
                                            <div class="flex h-[18px] w-full overflow-hidden rounded-sm" title="Status breakdown">
                                                <div v-for="(seg, s) in statusBreakdown(group.items)" :key="s" :style="{ width: `${seg.percent}%`, backgroundColor: seg.color }" />
                                            </div>
                                        </div>
                                        <div v-else-if="col.key === 'pax'" :style="{ width: `${col.width}px` }" class="flex shrink-0 flex-col items-center justify-center border-l border-(--gm-board-border) leading-tight" title="Total pax">
                                            <span class="text-[13px] font-medium text-white">{{ livePax(group.items) }}</span>
                                            <span class="text-[10px] text-(--gm-board-placeholder)">sum</span>
                                        </div>
                                        <div v-else :style="{ width: `${col.width}px` }" class="shrink-0" :class="{ 'border-l border-(--gm-board-border)': i }" />
                                    </template>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Add a booking -->
        <OpsFormModal v-model:open="addForm.open" :title="`New booking: ${addForm.data.date}`" :saving="addForm.saving" :error="addForm.error" submit-label="Make booking" @submit="saveBooking">
            <OpsFormField label="Pick up point" required full :error="addError('van_route_id')">
                <USelectMenu v-model="addForm.data.van_route_id" :items="routeItems" value-key="value" class="w-full" placeholder="Choose the pickup point" />
            </OpsFormField>
            <OpsFormField label="Pick up" required :error="addError('pickup_time')"><UInput v-model="addForm.data.pickup" type="time" class="w-full" :disabled="!!addTimes" :title="addTimes ? 'The pickup point\'s time' : undefined" /></OpsFormField>
            <OpsFormField label="Return" :error="addError('return_time')"><UInput v-model="addForm.data.back" type="time" class="w-full" :disabled="!!addTimes" :title="addTimes ? 'The pickup point\'s time' : undefined" /></OpsFormField>
            <OpsFormField label="Contact No" full :error="addError('phone')">
                <UInput v-model="addForm.data.phone" type="tel" inputmode="tel" placeholder="012-345 6789" class="w-full" />
            </OpsFormField>
            <div class="space-y-3 sm:col-span-2">
                <div v-for="(p, i) in addForm.data.passengers" :key="i" class="grid grid-cols-1 gap-3 rounded-lg border border-(--ops-border) p-3 sm:grid-cols-[1fr_1fr_auto]">
                    <OpsFormField label="Genting ID / IC No" required :error="addError(`passengers.${i}.id_no`)"><UInput v-model="p.id_no" class="w-full" @update:model-value="paxLookup.typed(p)" @blur="paxLookup.check(p)" /></OpsFormField>
                    <OpsFormField :label="`Passenger ${i + 1} name (as on IC)`" :required="!paxLookup.known(p)" :error="addError(`passengers.${i}.name`)"><UInput v-model="p.name" class="w-full" :disabled="paxLookup.nameDisabled(p)" :loading="paxLookup.status(p) === 'checking'" /><p class="mt-1 text-xs text-gray-500">{{ paxLookup.hint(p) }}</p></OpsFormField>
                    <div class="flex items-end"><UButton v-if="addForm.data.passengers.length > 1" icon="i-bx-trash" color="error" variant="ghost" :aria-label="`Remove passenger ${i + 1}`" @click="addForm.data.passengers.splice(i, 1)" /></div>
                </div>
                <UButton v-if="addForm.data.passengers.length < 10" icon="i-bx-user-plus" label="Add passenger" variant="outline" block @click="addForm.data.passengers.push({ name: '', id_no: '' })" />
                <p v-if="addError('passengers')" class="text-sm text-error">{{ addError('passengers') }}</p>
            </div>
            <OpsFormField label="Remarks" full :error="addError('remarks')"><UInput v-model="addForm.data.remarks" class="w-full" /></OpsFormField>
        </OpsFormModal>

        <!-- Passengers -->
        <UModal v-model:open="paxView.open" :title="`Booking ${paxView.booking?.reference ?? ''}`" :description="paxView.booking ? `${paxView.booking.pickup_point_name ?? ''} · ${paxView.booking.service_date} · ${paxView.booking.pax_count} pax${paxView.booking.trip_no ? ` · trip ${paxView.booking.trip_no}` : ' · waiting for a trip'}` : undefined">
            <template #body>
                <form v-if="paxView.editing" class="space-y-4" @submit.prevent="savePassengers">
                    <UFormField label="Contact No" :error="paxErr('phone')"><UInput v-model="paxView.phone" type="tel" class="w-full" /></UFormField>
                    <div v-for="(p, i) in paxView.passengers" :key="i" class="space-y-3 rounded-lg border border-(--ops-border) p-4">
                        <div class="flex items-center justify-between">
                            <h3 class="text-sm font-semibold">Passenger {{ i + 1 }}</h3>
                            <UButton v-if="paxView.passengers.length > 1" icon="i-bx-trash" color="error" variant="ghost" size="xs" label="Remove" @click="paxView.passengers.splice(i, 1)" />
                        </div>
                        <UFormField label="Genting ID / IC No" required :error="paxErr(`passengers.${i}.id_no`)"><UInput v-model="p.id_no" class="w-full" @update:model-value="paxLookup.typed(p)" @blur="paxLookup.check(p)" /></UFormField>
                        <UFormField label="Name" :description="paxLookup.hint(p)" :required="!paxLookup.known(p)" :error="paxErr(`passengers.${i}.name`)"><UInput v-model="p.name" class="w-full" :disabled="paxLookup.nameDisabled(p)" :loading="paxLookup.status(p) === 'checking'" /></UFormField>
                    </div>
                    <UButton v-if="paxView.passengers.length < 10" icon="i-bx-user-plus" label="Add passenger" variant="outline" block @click="paxView.passengers.push({ name: '', id_no: '' })" />
                    <UAlert v-if="paxView.error" color="error" variant="soft" :title="paxView.error" />
                    <div class="flex justify-end gap-2">
                        <UButton label="Back" color="neutral" variant="ghost" :disabled="paxView.saving" @click="paxView.editing = false" />
                        <UButton type="submit" label="Save passengers" :loading="paxView.saving" />
                    </div>
                </form>
                <div v-else-if="paxView.booking" class="space-y-3">
                    <p class="text-sm">Contact: <span class="font-medium">{{ paxView.booking.guest_phone || '-' }}</span></p>
                    <table class="min-w-full text-sm">
                        <thead class="text-left text-[11px] uppercase tracking-wider text-gray-500">
                            <tr><th class="w-10 px-3 py-1.5">No</th><th class="px-3 py-1.5">Name</th><th class="px-3 py-1.5">Genting ID</th></tr>
                        </thead>
                        <tbody class="divide-y divide-(--ops-border)">
                            <tr v-for="p in paxView.booking.passengers" :key="p.seq">
                                <td class="px-3 py-1.5 text-gray-500">{{ p.seq }}</td>
                                <td class="px-3 py-1.5 font-medium">{{ p.name || '-' }}</td>
                                <td class="px-3 py-1.5">{{ p.id_no || '-' }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <div class="flex justify-end gap-2">
                        <UButton icon="i-bx-printer" label="Receipt" color="neutral" variant="outline" size="sm" @click="openReceipt(paxView.booking)" />
                        <UButton v-if="canWrite && !CLOSED_BOOKING.includes(paxView.booking.status)" icon="i-bx-edit" label="Edit passengers" size="sm" @click="editPassengers" />
                    </div>
                </div>
            </template>
        </UModal>

        <!-- Trip popup: every passenger on the trip, by booking -->
        <UModal v-model:open="tripView.open" :title="`Trip ${tripView.booking?.trip_no ?? ''}`" :description="tripView.booking ? `${tripView.booking.pickup_point_name ?? ''} · ${tripView.booking.service_date} · ${tripLines.length} pax${tripView.booking.drivers.length ? ` · ${tripView.booking.drivers.map((d) => [d.name, d.vehicle_plate].filter(Boolean).join(' ')).join(', ')}` : ''}` : undefined">
            <template #body>
                <div v-if="tripView.booking" class="space-y-3">
                    <table class="min-w-full text-sm">
                        <thead class="text-left text-[11px] uppercase tracking-wider text-gray-500">
                            <tr><th class="w-10 px-3 py-1.5">No</th><th class="px-3 py-1.5">Name</th><th class="px-3 py-1.5">Genting ID</th><th class="px-3 py-1.5">Booking ID</th></tr>
                        </thead>
                        <tbody class="divide-y divide-(--ops-border)">
                            <tr v-for="(p, i) in tripLines" :key="i" :class="{ 'bg-(--ops-nav-hover-bg)': p.booking.uuid === tripView.booking.uuid }">
                                <td class="px-3 py-1.5 text-gray-500">{{ i + 1 }}</td>
                                <td class="px-3 py-1.5 font-medium">{{ p.name || '-' }}</td>
                                <td class="px-3 py-1.5">{{ p.id_no || '-' }}</td>
                                <td class="px-3 py-1.5"><button type="button" class="font-mono text-(--gm-action) hover:underline" @click="openFromTrip(p.booking)">{{ p.booking.reference }}</button></td>
                            </tr>
                            <tr v-if="!tripLines.length"><td colspan="4" class="px-3 py-3 text-center text-gray-500">No passengers on this trip.</td></tr>
                        </tbody>
                    </table>
                    <div class="flex justify-end gap-2">
                        <UButton icon="i-bx-printer" label="Driver's namelist" color="neutral" variant="outline" size="sm" @click="openTripNamelist(tripView.booking.van_trip_id!)" />
                        <UButton icon="i-bx-file" label="Genting Manifest" color="neutral" variant="outline" size="sm" @click="openTripNamelist(tripView.booking.van_trip_id!, 'manifest')" />
                    </div>
                </div>
            </template>
        </UModal>

        <VanAssignModal v-model:open="assign.open" :date="assign.date" :route-id="assign.routeId" :waiting="waitingAll" :preselect="assign.preselect" @saved="reload" />

        <!-- Driver exchange: swap the driver of the booking's trip -->
        <Teleport to="body">
            <template v-if="driverPick.booking">
                <div class="fixed inset-0 z-[100]" @click="driverPick.booking = null" />
                <div class="group fixed z-[101] flex w-[300px] -translate-x-1/2 flex-col gap-2 rounded-lg bg-(--gm-board-popover) p-3 text-[13px] shadow-[0_8px_24px_var(--gm-board-shadow)]" v-popover-fit="{ top: driverPick.y, anchor: driverPick.anchor }" :style="{ left: `${driverPick.x}px`, top: `${driverPick.y}px` }">
                    <p class="font-semibold text-white">Change driver · {{ driverPick.booking.trip_no }}</p>
                    <div class="flex flex-col gap-1 border-b border-(--gm-board-border-strong) pb-2">
                        <span class="text-[11px] text-(--gm-board-text-sub)">{{ driverPick.booking.drivers.length > 1 ? 'Replace (a van replaces everyone):' : 'Replace:' }}</span>
                        <button
                            v-for="d in driverPick.booking.drivers"
                            :key="d.assignment_id"
                            type="button"
                            class="flex items-center gap-2 rounded-sm px-2 py-1 text-left"
                            :class="driverPick.replace === d.assignment_id ? 'bg-(--gm-action) text-white' : 'bg-(--gm-board-chip) text-(--gm-board-text-soft) hover:bg-(--gm-board-chip-hover)'"
                            @click="driverPick.replace = d.assignment_id"
                        >
                            <span class="min-w-0 flex-1 truncate">{{ d.name ?? '?' }} <span class="text-[11px] opacity-80">{{ d.vehicle_plate }} · {{ d.is_van ? 'Van' : 'Limo' }}</span></span>
                        </button>
                    </div>
                    <div class="relative">
                        <UIcon name="i-bx-search" class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-(--gm-board-placeholder)" />
                        <input
                            v-model="driverPick.query"
                            type="text"
                            placeholder="Search driver"
                            class="h-8 w-full rounded border border-(--gm-board-border-strong) bg-(--gm-board-input) pl-8 pr-2 text-[13px] text-(--gm-board-text) placeholder-(--gm-board-placeholder) outline-none focus:border-(--gm-focus)"
                        >
                    </div>
                    <div data-popover-scroll class="flex max-h-64 flex-col gap-1 overflow-y-auto">
                        <AppFetching v-if="drivers.pending.value && !drivers.rows.value.length" />
                        <button
                            v-for="d in driverOptions"
                            v-else
                            :key="d.id"
                            type="button"
                            class="flex flex-col rounded-sm bg-(--gm-board-chip) px-3 py-1.5 text-left text-white hover:bg-(--gm-board-chip-hover) disabled:opacity-40"
                            :disabled="driverPick.saving"
                            @click="exchangeDriver(d.id)"
                        >
                            <span class="truncate font-medium">{{ d.name }}</span>
                            <span v-if="d.sub" class="truncate text-[11px] text-(--gm-board-text-sub)">{{ d.sub }}</span>
                        </button>
                        <p v-if="!drivers.pending.value && !driverOptions.length" class="text-(--gm-board-placeholder)">No driver found.</p>
                    </div>
                </div>
            </template>
        </Teleport>

        <!-- Booking actions: trip, move to a later trip, back to waiting, cancel -->
        <Teleport to="body">
            <template v-if="actions.booking">
                <div class="fixed inset-0 z-[100]" @click="actions.booking = null" />
                <div class="group fixed z-[101] flex w-[300px] -translate-x-1/2 flex-col gap-2 rounded-lg bg-(--gm-board-popover) p-4 text-[13px] shadow-[0_8px_24px_var(--gm-board-shadow)]" v-popover-fit="{ top: actions.y, anchor: actions.anchor }" :style="{ left: `${actions.x}px`, top: `${actions.y}px` }">
                    <p class="font-semibold text-white">{{ actions.booking.reference }} · {{ actions.booking.pax_count }} pax</p>
                    <template v-if="CLOSED_BOOKING.includes(actions.booking.status)">
                        <button type="button" class="rounded-sm bg-(--gm-board-chip) px-3 py-1.5 text-left font-medium text-white hover:bg-(--gm-board-chip-hover)" @click="restoreBooking">Restore booking</button>
                    </template>
                    <template v-else>
                        <button v-if="isWaiting(actions.booking) && canPlan && actions.booking.van_route_id" type="button" class="rounded-sm bg-(--gm-action) px-3 py-1.5 text-left font-medium text-white hover:bg-(--gm-action-hover)" @click="openAssign(actions.booking.service_date, actions.booking.van_route_id, [actions.booking.uuid]); actions.booking = null">
                            New trip with a driver…
                        </button>
                        <p class="text-[11px] text-(--gm-board-text-sub)">{{ actions.booking.van_trip_id ? 'Exchange driver: a later trip at this point' : 'Join a trip at this point' }}</p>
                        <div data-popover-scroll class="flex max-h-48 flex-col gap-1 overflow-y-auto">
                            <button
                                v-for="m in moveTargets"
                                :key="m.trip.id"
                                type="button"
                                class="flex items-center justify-between gap-2 rounded-sm bg-(--gm-board-chip) px-3 py-1.5 text-left text-white hover:bg-(--gm-board-chip-hover) disabled:cursor-not-allowed disabled:opacity-40"
                                :disabled="!m.fits"
                                @click="moveTo(m.trip.id)"
                            >
                                <span class="truncate">{{ m.trip.trip_no }} · {{ pickupTime(m.trip.pickup_at) }} · {{ vanDriversLabel(m.trip) || 'no driver' }}</span>
                                <span class="shrink-0 text-[11px] text-(--gm-board-text-sub)">{{ m.free === null ? '' : `${m.free} free` }}</span>
                            </button>
                            <p v-if="!moveTargets.length" class="text-(--gm-board-placeholder)">No {{ actions.booking.van_trip_id ? 'later ' : '' }}trip at this point.</p>
                        </div>
                        <button v-if="actions.booking.van_trip_id" type="button" class="rounded-sm bg-(--gm-board-chip) px-3 py-1.5 text-left font-medium text-white hover:bg-(--gm-board-chip-hover)" @click="moveTo(null)">Take off trip (back to waiting)</button>
                        <button type="button" class="rounded-sm px-3 py-1.5 text-left font-medium text-red-400 hover:bg-red-500/10" @click="cancelBooking">Cancel booking</button>
                    </template>
                </div>
            </template>
        </Teleport>

        <div v-if="picked.size" class="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-(--gm-board-popover) px-4 py-2 text-sm shadow-[0_8px_24px_var(--gm-board-shadow)]">
            <span>{{ picked.size }} selected</span>
            <UButton v-if="canWrite" label="Delete" icon="i-bx-trash" color="error" size="sm" @click="deletePicked" />
            <UButton label="Clear" color="neutral" variant="ghost" size="sm" @click="picked = new Set()" />
        </div>
        <OpsDeleteModal :action="del" />
    </div>
</template>

<style scoped>
.time-input::-webkit-calendar-picker-indicator {
    filter: invert(1);
    opacity: 0.45;
    cursor: pointer;
}
.time-input::-webkit-calendar-picker-indicator:hover {
    opacity: 1;
}
</style>
