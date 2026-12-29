<script setup lang="ts">
import type { LimoColumnKey, LimoRow, LimoStatus, LimoStatusOption } from '~/utils/limoBoard'
import type { PoolDriver } from '~/utils/vanCars'

// The limo board: the same table layout as fleet-management's limousine board, on `fleet_bookings` (doc 19).
// A month list, then one coloured date group per pickup date, each a table with a frozen checkbox and RSVN column,
// status chips, pickers and a summary row. Used by /limo (every booking) and /limo/pending, which
// differ only in which statuses they show. Transferred jobs are a status on /limo (no page of their own).
//
// GET /ops/w/{workspace}/fleet/bookings?service=limo&from&to (one month at a time) and …/months for the month list;
// edits save at once: Enter in a cell (PATCH), the time picker, the status chip (cancel, cannot provide and transfer
// ask first), the zone pickers (from_zone_id, to_zone_id) and the driver picker (the driver, then the car they take: no
// car belongs to a driver; user, 25 Dec 2026; POST /fleet/assignments; the old car comes off). "+ Add trip" opens a short popup for that date
// (RSVN, time, zones, driver, plate, flight, remarks; user, 9 and 23 Dec 2026), saved Confirmed; the RSVN is required.
// The booking number opens the booking (/limo/{uuid}) for everything else.

const props = withDefaults(
    defineProps<{
        title: string
        /** Show only bookings in these statuses (filtered by the API). */
        statuses?: LimoStatus[]
        /** The "+ Add trip" row (only where new bookings are keyed). */
        canAdd?: boolean
    }>(),
    { statuses: undefined, canAdd: false },
)

const toast = useToast()
const api = useFleetApi()
const limoStatuses = useLimoStatuses()
const { can } = useMe()
const canWrite = computed(() => can('fleet.limo.write'))

const today = todayYmd()
const activeMonth = ref(today.slice(0, 7))
const statusQuery = computed(() => props.statuses?.join(','))

function monthRange(month: string) {
    const [y, m] = month.split('-').map(Number) as [number, number]
    return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) }
}
const list = useApiAll<LimoRow>({
    path: '/fleet/bookings',
    workspaceScoped: true,
    query: () => ({ service: 'limo', ...monthRange(activeMonth.value), status: statusQuery.value, sort: 'pickup_asc' }),
    max: 3000,
})
const zones = useApiAll<{ id: number; name: string; code: string }>({ path: '/zones', workspaceScoped: true })
/** The day the driver list is for: a driver's status and car are per day. */
const driverDate = ref(todayYmd())
const drivers = useApiAll<PoolDriver>({
    path: '/fleet/drivers/today',
    workspaceScoped: true,
    query: () => ({ date: driverDate.value }),
})
function loadDrivers(date: string) {
    // Another day's cars must not show while this day's load.
    if (driverDate.value !== date) drivers.rows.value = []
    driverDate.value = date
    return drivers.load()
}
const monthCounts = ref<{ month: string; bookings: number }[]>([])
async function loadMonths() {
    try {
        monthCounts.value = (await api.get<{ data: { month: string; bookings: number }[] }>('/fleet/bookings/months', { service: 'limo', status: statusQuery.value })).data
    } catch {
        monthCounts.value = []
    }
}
onMounted(() => {
    list.load()
    limoStatuses.load().catch((e) => failed('Statuses', e))
    loadMonths()
    zones.load()
    drivers.load()
})
// Date filter (user, 29 Dec 2026), as the van boards: one day only; its month opens with it.
const dateFilter = ref('')
watch(dateFilter, (d) => {
    // Rows ticked on a day no longer shown must not be deleted unseen.
    picked.value = new Set()
    if (d && !d.startsWith(activeMonth.value)) activeMonth.value = d.slice(0, 7)
})
watch(activeMonth, (month) => {
    if (dateFilter.value && !dateFilter.value.startsWith(month)) dateFilter.value = ''
    list.load()
})
const reload = () => Promise.all([list.load(), loadMonths()])

function failed(what: string, e: unknown) {
    toast.add({ title: `${what} not saved`, description: fleetError(e), color: 'error', icon: 'i-bx-alert-circle' })
}
async function patch(row: LimoRow, body: Record<string, unknown>, what: string) {
    try {
        await api.patch(`/fleet/bookings/${row.uuid}`, body)
        toast.add({ title: `${what} saved`, color: 'success' })
        await list.load()
    } catch (e) {
        failed(what, e)
        await list.load()
    }
}

// ---------------------------------------------------------------- months and date groups
/** Months and dates added on the board before any booking sits on them (fleet-management's "+" and "New Date"). */
const addedMonths = ref<string[]>([])
const addedDates = ref<string[]>([])
const collapsed = ref<Record<string, boolean>>({})
const searchQuery = ref('')

const rowsByDate = computed(() => {
    const byDate: Record<string, LimoRow[]> = {}
    for (const row of list.rows.value) (byDate[pickupDate(row.pickup_at)] ||= []).push(row)
    for (const rows of Object.values(byDate)) rows.sort((a, b) => a.pickup_at.localeCompare(b.pickup_at))
    return byDate
})

const allDates = computed(() => [...new Set([...Object.keys(rowsByDate.value), ...addedDates.value])].sort())

/** The month list, each with its number of bookings (user, 29 Dec 2026), not of dates. */
const months = computed(() => {
    const counts = new Map(monthCounts.value.map((m) => [m.month, m.bookings]))
    const keys = new Set([today.slice(0, 7), ...addedMonths.value, ...counts.keys()])
    return [...keys].sort().map((month) => ({
        month,
        // The open month from its own rows, so an edit counts at once; while they load, they may be another month's.
        groups: month === activeMonth.value && !list.pending.value ? list.rows.value.length : (counts.get(month) ?? 0),
    }))
})

function matches(row: LimoRow): boolean {
    const q = searchQuery.value.trim().toLowerCase()
    if (!q) return true
    return [row.client_reference, row.reference, row.guest_name, row.driver_name, row.flight_no, row.vehicle_plate, row.from_text, row.to_text]
        .some((v) => v?.toLowerCase().includes(q))
}

/** Date groups of the open month, newest first, as fleet-management. */
const groups = computed(() => {
    const dates = allDates.value.filter((d) => d.startsWith(activeMonth.value))
    return dates
        .map((date, i) => ({
            date,
            title: groupTitle(date),
            color: GROUP_COLOURS[i % GROUP_COLOURS.length]!,
            items: (rowsByDate.value[date] ?? []).filter(matches),
        }))
        .filter((g) => !dateFilter.value || g.date === dateFilter.value)
        .reverse()
})

/** "November 2026": the open month, beside the board title. */
const monthLabel = computed(() => {
    const [y, m] = activeMonth.value.split('-').map(Number) as [number, number]
    return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
})

const monthBounds = computed(() => {
    const { from, to } = monthRange(activeMonth.value)
    return { min: from, max: to }
})

function selectMonth(month: string) {
    activeMonth.value = month
    cancelAddGroup()
}

function addMonth() {
    const latest = months.value.at(-1)!.month
    const [y, m] = latest.split('-').map(Number) as [number, number]
    const next = ymd(new Date(y, m, 1)).slice(0, 7)
    addedMonths.value.push(next)
    activeMonth.value = next
}

/** Day after the newest date on this month's board, kept inside the month. */
function nextGroupDate(): string {
    const { min, max } = monthBounds.value
    const latest = allDates.value.filter((d) => d.startsWith(activeMonth.value)).at(-1)
    if (!latest) return activeMonth.value === today.slice(0, 7) ? today : min
    const [y, m, d] = latest.split('-').map(Number) as [number, number, number]
    const next = ymd(new Date(y, m - 1, d + 1))
    return next > max ? max : next
}

function addDate(date: string) {
    if (!date.startsWith(activeMonth.value)) return
    if (allDates.value.includes(date)) {
        toast.add({ title: 'That date already has a group', color: 'warning', icon: 'i-bx-alert-circle' })
        return
    }
    addedDates.value.push(date)
    if (dateFilter.value !== date) dateFilter.value = ''
}

const isAddingGroup = ref(false)
const newGroupDate = ref('')
const newGroupInput = ref<HTMLInputElement | null>(null)

async function startAddGroup() {
    isAddingGroup.value = true
    newGroupDate.value = nextGroupDate()
    await nextTick()
    newGroupInput.value?.focus()
}
function confirmAddGroup() {
    if (newGroupDate.value) addDate(newGroupDate.value)
    cancelAddGroup()
}
function cancelAddGroup() {
    isAddingGroup.value = false
    newGroupDate.value = ''
}

// ---------------------------------------------------------------- rows
// "+ Add trip": a popup with only what is keyed from the RSVN (user, 9 Dec 2026): RSVN, Pickup and Dropoff Zone,
// Driver and Plate Number (in place of the passenger's name and phone; user, 23 Dec 2026), Flight No, Remarks with the
// requests (chinese speaking driver, …). The booking is Confirmed, client Genting (the client named "Genting", else the
// first with it in its name). A driver picked here is assigned with that vehicle, which sends them the job on WhatsApp:
// so the popup asks the time too (09:00 unless changed). Saved with POST /fleet/bookings (From/To text = the zone names).
// Everything else (return, vehicle class, money) is on the booking page (/limo/{uuid}).
type TripDraft = {
    client_reference: string
    time: string
    from_zone_id: number | undefined
    to_zone_id: number | undefined
    driver_id: number | undefined
    vehicle_id: number | undefined
    flight_no: string
    remarks: string
    requirements: string[]
    /** Waiting Charge ticked in Remarks, with the hours waited (user, 23 Dec 2026). */
    waiting: boolean
    waiting_hours: string
}
const emptyTrip = (): TripDraft => ({
    client_reference: '', time: '09:00', from_zone_id: undefined, to_zone_id: undefined, driver_id: undefined, vehicle_id: undefined,
    flight_no: '', remarks: '', requirements: [], waiting: false, waiting_hours: '1',
})
const { form: addForm, fieldError: addError, show: showAdd, submit: submitAdd } = useFormModal(emptyTrip)
const addTripDate = ref('')
const addZoneItems = computed(() => [{ label: '—', value: undefined }, ...zones.rows.value.map((z) => ({ label: z.name, value: z.id }))])
const { vehicles, items: optionItems } = useFleetOptions()
const addDriverItems = computed(() => [{ label: '—', value: undefined }, ...drivers.rows.value.map((d) => ({ label: d.name, value: d.id }))])
const addVehicleItems = computed(() => [{ label: '—', value: undefined }, ...optionItems.vehicles.value])
/** The car the driver took that day comes with them, if any; else the plate is chosen on its own. */
function pickAddDriver(id: number | undefined) {
    addForm.data.driver_id = id
    addForm.data.vehicle_id = drivers.rows.value.find((d) => d.id === id)?.car_id ?? undefined
}
const addWaitingWrong = computed(() => addForm.data.waiting && !(Number(addForm.data.waiting_hours) > 0 && Number(addForm.data.waiting_hours) <= 24))
const addCarMissing = computed(() => !addForm.data.driver_id !== !addForm.data.vehicle_id)
const clients = useApiAll<{ id: number; name: string }>({ path: '/clients', workspaceScoped: true })
/** Opened from the header's "New booking" (user, 15 Dec 2026, in place of "New Date"): the same popup, with a Date field. */
const addPickDate = ref(false)
async function addTrip(date: string, pickDate = false) {
    addTripDate.value = date
    addPickDate.value = pickDate
    if (!clients.rows.value.length) clients.load().catch(() => {})
    if (!vehicles.rows.value.length) vehicles.load()
    if (date) loadDrivers(date)
    showAdd()
}
// Another date in the popup: another day's cars, so the driver is picked again.
watch(addTripDate, (date, old) => {
    if (!addForm.open || !date || !old) return
    pickAddDriver(undefined)
    loadDrivers(date)
})
async function saveTrip() {
    if (addCarMissing.value || addWaitingWrong.value) return
    let rsvn = ''
    let notAssigned = ''
    const saved = await submitAdd(async (d) => {
        rsvn = d.client_reference.trim()
        if (!clients.rows.value.length) await clients.load().catch(() => {})
        const zoneName = (id: number | undefined) => zones.rows.value.find((z) => z.id === id)?.name ?? ''
        const s = (v: string) => v.trim() || null
        const { uuid } = (await api.post<{ data: { uuid: string } }>('/fleet/bookings', {
            service: 'limo',
            status: 'confirmed',
            client_organisation_id: gentingClientId(clients.rows.value) ?? null,
            client_reference: s(d.client_reference),
            pickup_at: `${addTripDate.value} ${d.time || '09:00'}`,
            from_zone_id: d.from_zone_id ?? null, from_text: zoneName(d.from_zone_id),
            to_zone_id: d.to_zone_id ?? null, to_text: s(zoneName(d.to_zone_id)),
            flight_no: s(d.flight_no)?.toUpperCase() ?? null, remarks: s(d.remarks), requirements: d.requirements,
            // The API works out the amount from the Settings rate per hour.
            ...(d.waiting ? { waiting_minutes: Math.round(Number(d.waiting_hours) * 60) } : {}),
            vehicle_class: 'alphard', vehicles_needed: 1, pax_count: 1,
        })).data
        if (!d.driver_id || !d.vehicle_id) return
        // The booking is saved by now: a refused driver is reported, not a reason to save the booking twice.
        try {
            await api.post('/fleet/assignments', { fleet_booking_uuid: uuid, driver_id: d.driver_id, vehicle_id: d.vehicle_id })
        } catch (e) {
            notAssigned = fleetError(e, 'Pick the driver on the row.')
        }
    })
    if (saved) {
        toast.add({ title: `Booking ${rsvn} added`, color: 'success' })
        if (notAssigned) toast.add({ title: 'Driver not assigned', description: notAssigned, color: 'warning', icon: 'i-bx-alert-circle' })
        if (dateFilter.value !== addTripDate.value) dateFilter.value = ''
        if (!addTripDate.value.startsWith(activeMonth.value)) activeMonth.value = addTripDate.value.slice(0, 7)
        await reload()
    }
}

/** The booking field each editable column saves to. */
const FIELD: Partial<Record<LimoColumnKey | 'rsvn', string>> = {
    rsvn: 'client_reference', flightNo: 'flight_no', remarks: 'remarks',
}
/** Inline edits save only on Enter; any other way out restores the saved value (as fleet-management). */
function commitEdit(event: Event, row: LimoRow, key: LimoColumnKey | 'rsvn', label: string) {
    const el = event.target as HTMLElement
    const value = el.innerText.trim()
    el.blur()
    const field = FIELD[key]
    if (!field) return
    patch(row, { [field]: value || null }, label)
}
function revertEdit(event: Event, saved: string | null) {
    ;(event.target as HTMLElement).innerText = saved ?? ''
}
function saveTime(row: LimoRow, value: string) {
    if (!value) return
    patch(row, { pickup_at: `${pickupDate(row.pickup_at)} ${value}` }, 'Time')
}

function colorStyle(bg: string) {
    return { backgroundColor: bg, color: statusTextColor(bg) }
}
const CLOSED: LimoStatus[] = ['completed', 'cancelled', 'cannot_provide', 'transferred']
const isClosed = (row: LimoRow) => CLOSED.includes(row.status)

function timeRange(items: LimoRow[]): string {
    const times = items.map((i) => pickupTime(i.pickup_at)).sort()
    if (times.length === 0) return '-'
    return times.length === 1 ? times[0]! : `${times[0]} - ${times.at(-1)}`
}

/** How many of these bookings show each status, most first: beside the date (user, 29 Dec 2026) and in the summary row. */
function statusCounts(items: LimoRow[]) {
    const counts = new Map<string, { key: string; label: string; color: string; count: number }>()
    for (const item of items) {
        const shown = shownStatus(item)
        counts.set(shown.key, { ...shown, count: (counts.get(shown.key)?.count ?? 0) + 1 })
    }
    return [...counts.values()].sort((a, b) => b.count - a.count)
}
function statusBreakdown(items: LimoRow[]) {
    if (items.length === 0) return [{ color: UNSET_STATUS_COLOR, percent: 100 }]
    return statusCounts(items).map(({ color, count }) => ({ color, percent: (count / items.length) * 100 }))
}

// ---------------------------------------------------------------- popovers (status and pickers)
interface Menu { row: LimoRow | null; key: LimoColumnKey | null; x: number; y: number; anchor: number; query: string }
const statusMenu = reactive<Menu>({ row: null, key: null, x: 0, y: 0, anchor: 0, query: '' })
const pickerMenu = reactive<Menu>({ row: null, key: null, x: 0, y: 0, anchor: 0, query: '' })

function place(menu: Menu, row: LimoRow, key: LimoColumnKey, event: MouseEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    Object.assign(menu, { row, key, x: rect.left + rect.width / 2, y: rect.bottom + 8, anchor: rect.top, query: '' })
}
function openStatusMenu(row: LimoRow, event: MouseEvent) {
    pickerMenu.row = null
    if (statusMenu.row === row) statusMenu.row = null
    else {
        place(statusMenu, row, 'status', event)
    }
}
function openPickerMenu(row: LimoRow, key: LimoColumnKey, event: MouseEvent) {
    statusMenu.row = null
    carDriver.value = null
    if (pickerMenu.row === row && pickerMenu.key === key) pickerMenu.row = null
    else {
        place(pickerMenu, row, key, event)
        if (key === 'driverName') {
            loadDrivers(pickupDate(row.pickup_at))
            if (!vehicles.rows.value.length) vehicles.load()
        }
    }
}

const reasonAction = useReasonAction()
/**
 * A colour-only status saves at once (Standby also moves the booking to standby); cancel and cannot provide ask for the
 * reason, a cancellation with a charge and a transfer open the booking; assigned comes from picking a driver.
 */
function setTableStatus(option: LimoStatusOption) {
    const row = statusMenu.row
    statusMenu.row = null
    if (!row || row.limo_status_id === option.id) return
    switch (option.action) {
        case 'transfer':
            navigateTo(`/limo/${row.uuid}?action=transfer`)
            return
        case 'cancel_with_charge':
        case 'cancel_half_charge':
            navigateTo(`/limo/${row.uuid}?action=cancel${option.action === 'cancel_half_charge' ? '&charge=half' : ''}`)
            return
        case 'cancel_no_charge':
        case 'cannot_provide': {
            const cancel = option.action === 'cancel_no_charge'
            reasonAction.ask({
                title: `${option.label}: ${row.client_reference ?? row.reference}`,
                submitLabel: cancel ? 'Cancel booking' : 'Mark cannot provide',
                run: async (reason) => {
                    await api.post(`/fleet/bookings/${row.uuid}/${cancel ? 'cancel' : 'cannot-provide'}`, cancel ? { reason, cancellation: 'no_charge' } : { reason })
                    toast.add({ title: option.label, color: 'success' })
                    await list.load()
                },
            })
            return
        }
        default:
            patch(row, { limo_status_id: option.id }, 'Status')
    }
}
function setTripStatus(status: LimoStatus) {
    const row = statusMenu.row
    statusMenu.row = null
    if (!row || (row.status === status && !row.limo_status_id)) return
    if (status === 'assigned') {
        toast.add({ title: 'Pick a driver to assign the job', color: 'info', icon: 'i-bx-info-circle' })
        return
    }
    patch(row, { status }, 'Status')
}

/**
 * Waiting Charge (WC): hours on the trip, shown in Remarks as on the sheet with the amount, which the API works out from
 * the Settings rate per hour. A closed booking still takes it.
 */
const waitingHours = ref('')
watch(() => statusMenu.row, (row) => {
    waitingHours.value = row?.waiting_minutes ? String(row.waiting_minutes / 60) : ''
})
function saveWaiting(clear = false) {
    const row = statusMenu.row
    if (!row) return
    const hours = clear ? 0 : Number(waitingHours.value)
    if (!clear && (!Number.isFinite(hours) || hours < 0 || hours > 24)) {
        toast.add({ title: 'Waiting charge: enter the hours (0.5, 1, 2…)', color: 'warning' })
        return
    }
    statusMenu.row = null
    patch(row, { waiting_minutes: hours ? Math.round(hours * 60) : null }, 'Waiting charge')
}

/** The driver picked in the menu, whose car is asked next. */
const carDriver = ref<PoolDriver | null>(null)
const pickerNoun = computed(() => (pickerMenu.key !== 'driverName' ? 'zone' : carDriver.value ? 'car' : 'driver'))
const pickerOptions = computed(() => {
    const q = pickerMenu.query.trim().toLowerCase()
    const options: { id: number; name: string; sub: string; own?: boolean; disabled?: boolean }[] = pickerMenu.key === 'driverName' && carDriver.value
        ? carOptions(vehicles.rows.value, carDriver.value).map((c) => ({
            id: c.value, name: c.plate, own: c.own, disabled: c.disabled,
            sub: [c.isVan ? 'Van' : 'Limo', c.disabled ? 'off the road' : c.own ? 'their car that day' : ''].filter(Boolean).join(' · '),
        }))
        : pickerMenu.key === 'driverName'
        ? drivers.rows.value.map((d) => ({ id: d.id, name: d.name, sub: d.day_status === 'available' ? (d.car ?? '') : d.day_status.replace(/_/g, ' ') }))
        : zones.rows.value.map((z) => ({ id: z.id, name: z.name, sub: z.code.toUpperCase() }))
    return q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options
})
async function setPicker(id: number) {
    const row = pickerMenu.row
    const key = pickerMenu.key
    if (!row) return
    if (key === 'driverName' && !carDriver.value) {
        carDriver.value = drivers.rows.value.find((d) => d.id === id) ?? null
        pickerMenu.query = ''
        return
    }
    pickerMenu.row = null
    if (key === 'pickupZone') return patch(row, { from_zone_id: id }, 'Pickup zone')
    if (key === 'dropoffZone') return patch(row, { to_zone_id: id }, 'Dropoff zone')
    // Driver and car; the ones on the job now come off first.
    const driver = carDriver.value
    carDriver.value = null
    if (!driver) return
    try {
        if (row.assignment_id) await api.post(`/fleet/assignments/${row.assignment_id}/release`)
        await api.post('/fleet/assignments', { fleet_booking_uuid: row.uuid, driver_id: driver.id, vehicle_id: id })
        toast.add({ title: `${driver.name} assigned`, color: 'success' })
    } catch (e) {
        failed('Driver', e)
    }
    await list.load()
}

// ---------------------------------------------------------------- select and delete (basic CRUD, 3 Dec 2026)
const picked = ref(new Set<string>())
const pickKey = (row: LimoRow) => String(row.uuid)
const isPicked = (row: LimoRow) => picked.value.has(pickKey(row))
function togglePick(row: LimoRow) {
    const next = new Set(picked.value)
    if (next.has(pickKey(row))) next.delete(pickKey(row))
    else next.add(pickKey(row))
    picked.value = next
}
function toggleGroup(items: LimoRow[]) {
    const next = new Set(picked.value)
    const all = items.length > 0 && items.every(isPicked)
    for (const r of items) {
        if (all) next.delete(pickKey(r))
        else next.add(pickKey(r))
    }
    picked.value = next
}
const canDelete = computed(() => can('fleet.limo.write'))
const del = useDeleteAction()
function deletePicked() {
    const rows = list.rows.value.filter(isPicked)
    if (!rows.length) return
    del.ask({
        title: `Delete ${rows.length} booking${rows.length === 1 ? '' : 's'}`,
        message: 'For duplicates and rows keyed in by mistake. Anything a driver has already done stays (cancel it instead).',
        done: `${rows.length} deleted`,
        run: async () => {
            const failed: string[] = []
            for (const r of rows) {
                try {
                    await api.del(`/fleet/bookings/${r.uuid}`)
                    picked.value.delete(pickKey(r))
                } catch (e) {
                    failed.push(`${r.client_reference ?? r.reference}: ${fleetError(e)}`)
                }
            }
            picked.value = new Set(picked.value)
            await list.load()
            if (failed.length) throw { data: { detail: `Not deleted: ${failed.join(' · ')}` } }
        },
    })
}
</script>


<template>
    <div class="isolate flex h-[calc(100dvh-6rem)] min-h-0 overflow-hidden rounded-md bg-zinc-900 font-sans text-(--gm-board-text) md:h-[calc(100dvh-7rem)]">
        <LimoMonthPanel :months="months" :active="activeMonth" @select="selectMonth" @add="addMonth" />

        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
            <!-- Header -->
            <div class="shrink-0 border-b border-(--gm-board-border-strong) px-5 pb-0 pt-4">
                <div class="flex items-center gap-1 pb-3">
                    <h1 class="text-[26px] font-bold leading-tight text-white">{{ props.title }}</h1>
                    <span class="ml-2 self-end pb-1 text-[15px] text-(--gm-board-placeholder)">{{ monthLabel }}</span>
                </div>

                <div class="flex flex-wrap items-center gap-1.5 py-2.5">
                    <button
                        v-if="props.canAdd && canWrite"
                        type="button"
                        class="mr-2 flex h-8 items-center gap-1.5 rounded bg-(--gm-action) px-3.5 text-sm font-medium text-white transition hover:bg-(--gm-action-hover)"
                        @click="addTrip(dateFilter || (today.startsWith(activeMonth) ? today : nextGroupDate()), true)"
                    >
                        <UIcon name="i-bx-plus" class="size-4" />
                        New booking
                    </button>

                    <NuxtLink
                        v-if="props.canAdd && canWrite"
                        to="/limo/import"
                        class="mr-2 flex h-8 items-center gap-1.5 rounded border border-(--gm-action) px-3 text-sm font-medium text-white transition hover:bg-(--gm-action)"
                        title="Import the limo daily trip sheet or the v1 export (.xlsx)"
                    >
                        <UIcon name="i-bx-arrow-in-down-square-half" class="size-4" />
                        Import
                    </NuxtLink>

                    <div class="flex items-center gap-1">
                        <div class="w-36" role="group" aria-label="Show one date" title="Show one date"><AppDateInput v-model="dateFilter" /></div>
                        <button v-if="dateFilter" type="button" class="flex size-8 items-center justify-center rounded text-(--gm-board-placeholder) hover:bg-(--gm-board-chip) hover:text-white" aria-label="Clear date filter" @click="dateFilter = ''">
                            <UIcon name="i-bx-x" class="size-4" />
                        </button>
                    </div>

                    <div class="relative">
                        <UIcon name="i-bx-search" class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-(--gm-board-placeholder)" />
                        <input
                            v-model="searchQuery"
                            type="text"
                            placeholder="Search"
                            aria-label="Search bookings"
                            class="h-8 w-40 rounded border-none bg-transparent pl-8 pr-2 text-sm text-(--gm-board-text) placeholder-(--gm-board-placeholder) transition focus:outline-none focus:ring-2 focus:ring-(--gm-focus)"
                        >
                    </div>

                    <!-- TODO: Person, Filter, Sort, Hide and Group by, as fleet-management's toolbar (not built there either). -->
                    <button v-for="tool in [['i-bx-user', 'Person'], ['i-bx-filter', 'Filter'], ['i-bx-arrow-up-down', 'Sort'], ['i-bx-eye-slash', 'Hide'], ['i-bx-grid-column-left', 'Group by']]" :key="tool[1]" type="button" class="flex h-8 items-center gap-1.5 rounded px-2.5 text-sm text-(--gm-board-text-soft) hover:bg-(--gm-board-row-hover)">
                        <UIcon :name="tool[0]!" class="size-4" />
                        {{ tool[1] }}
                    </button>
                    <button type="button" class="flex size-8 items-center justify-center rounded text-(--gm-board-text-soft) hover:bg-(--gm-board-row-hover)" aria-label="More">
                        <UIcon name="i-bx-dots-horizontal-rounded" class="size-4" />
                    </button>
                </div>
            </div>

            <!-- Date groups -->
            <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
                <AppFetching v-if="list.pending.value && !groups.length" />
                <p v-else-if="groups.length === 0" class="py-2 text-sm text-(--gm-board-placeholder)">{{ dateFilter ? 'No bookings on this date.' : 'No bookings this month.' }}</p>

                <div v-for="group in groups" :key="group.date" class="mb-2">
                    <div class="flex flex-wrap items-center gap-y-1 py-1" style="min-height: 40px">
                        <div class="sticky left-0 z-20 flex items-center gap-1.5 bg-zinc-900 pr-4">
                            <button type="button" class="flex size-5 items-center justify-center" :style="{ color: group.color }" :aria-label="`Fold ${group.title}`" @click="collapsed[group.date] = !collapsed[group.date]">
                                <UIcon name="i-bxf-chevron-down" class="size-5 transition-transform" :class="{ '-rotate-90': collapsed[group.date] }" />
                            </button>
                            <span class="text-[15px] font-bold" :style="{ color: group.color }">{{ group.title }}</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span v-for="s in statusCounts(group.items)" :key="s.key" class="rounded px-2 py-0.5 text-[12px] font-medium" :style="colorStyle(s.color)">{{ s.label }} <b>{{ s.count }}</b></span>
                        </div>
                    </div>

                    <div v-show="!collapsed[group.date]" class="scrollbar-hidden w-full min-w-0 max-h-[70vh] overflow-auto">
                        <div style="width: max-content; min-width: 100%">
                            <!-- Header, rows and the add row in one bordered card; overflow-clip keeps the frozen columns working. -->
                            <div class="overflow-clip rounded-t-md rounded-bl-md border border-(--gm-board-border-strong) [overflow-clip-margin:0px]">
                                <!-- Column header: sticky inside the group's scroll box (max-h 70vh, as fleet-management), so it stays
                                     on top while the date's rows scroll under it, until the last row has gone by. The card's
                                     overflow-clip is not a scroll container, so it does not stop the sticking. -->
                                <div class="sticky top-0 z-40 flex items-stretch bg-(--gm-board-header) text-[13px] text-(--gm-board-text-soft) shadow-[0_1px_0_var(--gm-board-border-strong)]" style="height: 42px">
                                    <div :style="{ width: `${CHECKBOX_WIDTH}px` }" class="sticky left-0 z-30 flex shrink-0 items-center justify-center overflow-hidden rounded-tl-md bg-(--gm-board-header)">
                                        <div class="absolute bottom-0 left-0 top-0 w-1.5" :style="{ backgroundColor: group.color }" />
                                        <input type="checkbox" class="size-4 rounded border border-(--gm-board-checkbox) bg-transparent accent-(--gm-focus)" aria-label="Select all" :checked="group.items.length > 0 && group.items.every(isPicked)" @change="toggleGroup(group.items)">
                                    </div>
                                    <div :style="{ width: `${NAME_WIDTH}px`, left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 items-center justify-center border-l border-(--gm-board-border-strong) bg-(--gm-board-header)">
                                        <span class="font-medium">Reservation Number (RSVN)</span>
                                    </div>
                                    <div
                                        v-for="col in LIMO_COLUMNS"
                                        :key="col.key"
                                        :style="{ width: `${col.width}px` }"
                                        class="flex shrink-0 items-center justify-center gap-1.5 border-l border-(--gm-board-border-strong)"
                                    >
                                        <span class="font-medium">{{ col.label }}</span>
                                        <UIcon v-if="col.info" name="i-bx-info-circle" class="size-3.5 text-(--gm-board-placeholder)" />
                                    </div>
                                </div>

                                <!-- Rows -->
                                <div
                                    v-for="row in group.items"
                                    :key="row.uuid"
                                    class="group/row flex items-stretch border-b border-(--gm-board-border) bg-(--gm-board-row) transition-colors hover:bg-(--gm-board-row-hover)"
                                    style="height: 38px"
                                >
                                    <div :style="{ width: `${CHECKBOX_WIDTH}px` }" class="sticky left-0 z-30 flex shrink-0 items-center justify-center bg-(--gm-board-row) group-hover/row:bg-(--gm-board-row-hover)">
                                        <div class="absolute bottom-0 left-0 top-0 w-1.5" :style="{ backgroundColor: group.color }" />
                                        <input type="checkbox" class="size-4 rounded border border-(--gm-board-checkbox) bg-transparent accent-(--gm-focus) opacity-70 group-hover/row:opacity-100" :aria-label="`Select ${row.client_reference ?? row.reference}`" :checked="isPicked(row)" @change="togglePick(row)">
                                    </div>
                                    <div :style="{ width: `${NAME_WIDTH}px`, left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 items-center border-l border-(--gm-board-border) bg-(--gm-board-row) pr-2 group-hover/row:bg-(--gm-board-row-hover)">
                                        <span
                                            class="flex-1 truncate pl-3 text-[13px] outline-none"
                                            spellcheck="false"
                                            :contenteditable="canWrite"
                                            @keydown.enter.prevent="commitEdit($event, row, 'rsvn', 'RSVN')"
                                            @keydown.esc="($event.target as HTMLElement).blur()"
                                            @blur="revertEdit($event, row.client_reference ?? row.reference)"
                                        >{{ row.client_reference ?? row.reference }}</span>
                                        <NuxtLink
                                            v-if="row.pending_changes"
                                            :to="`/limo/changes?booking=${row.uuid}`"
                                            class="mr-1 shrink-0 rounded-full bg-(--gm-status-workshop) px-2 py-0.5 text-[11px] font-semibold text-black"
                                            :title="`${row.pending_changes} client change(s) waiting`"
                                        >{{ row.pending_changes }} {{ row.pending_changes === 1 ? 'change' : 'changes' }}</NuxtLink>
                                        <NuxtLink :to="`/limo/${row.uuid}`" class="flex size-6 shrink-0 items-center justify-center text-(--gm-board-placeholder) opacity-0 transition hover:text-white group-hover/row:opacity-100" :title="`Open booking ${row.reference}`">
                                            <UIcon name="i-bx-arrow-out-up-right-square" class="size-[18px]" />
                                        </NuxtLink>
                                    </div>

                                    <template v-for="col in LIMO_COLUMNS" :key="col.key">
                                        <!-- Status chip -->
                                        <div v-if="col.type === 'status'" :style="{ width: `${col.width}px` }" class="shrink-0 border-l border-(--gm-board-border)">
                                            <button
                                                type="button"
                                                class="flex size-full items-center justify-center px-2 text-center text-[13px] font-medium"
                                                :class="{ 'outline-2 -outline-offset-2 outline-(--gm-action) outline': statusMenu.row === row }"
                                                :style="colorStyle(shownStatus(row).color)"
                                                title="Change status"
                                                :disabled="!canWrite"
                                                @click="openStatusMenu(row, $event)"
                                            >
                                                {{ shownStatus(row).label }}
                                            </button>
                                        </div>

                                        <!-- Searchable picker (zones, driver) -->
                                        <div v-else-if="col.type === 'picker'" :style="{ width: `${col.width}px` }" class="shrink-0 border-l border-(--gm-board-border)">
                                            <button
                                                type="button"
                                                class="group/picker flex size-full items-center justify-center gap-1 px-2 text-[13px] hover:bg-(--gm-board-cell-hover)"
                                                :class="{ 'outline-2 -outline-offset-2 outline-(--gm-action) outline': pickerMenu.row === row && pickerMenu.key === col.key }"
                                                :disabled="!canWrite"
                                                @click="openPickerMenu(row, col.key, $event)"
                                            >
                                                <span class="truncate" :class="cellValue(row, col.key) ? 'text-(--gm-board-text)' : 'text-(--gm-board-placeholder)'">
                                                    {{ cellValue(row, col.key) || `Select ${col.key === 'driverName' ? 'driver' : 'zone'}` }}
                                                </span>
                                                <UIcon name="i-bx-chevron-down" class="size-4 text-(--gm-board-placeholder) opacity-0 group-hover/picker:opacity-100" />
                                            </button>
                                        </div>

                                        <!-- Read-only, from a linked record -->
                                        <div v-else-if="col.type === 'readonly'" :style="{ width: `${col.width}px` }" class="flex shrink-0 cursor-not-allowed select-none items-center justify-center border-l border-(--gm-board-border) text-[13px] text-(--gm-board-text-muted)" title="Filled automatically">
                                            <span class="truncate px-2">{{ cellValue(row, col.key) || '-' }}</span>
                                        </div>

                                        <!-- Time -->
                                        <div v-else-if="col.type === 'time'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center border-l border-(--gm-board-border) text-[13px]">
                                            <input
                                                type="time"
                                                :value="cellValue(row, 'time')"
                                                class="time-input w-full rounded bg-transparent px-2 text-center text-[13px] outline-none focus:ring-2 focus:ring-(--gm-focus)"
                                                :aria-label="`Pickup time for ${row.client_reference ?? row.reference}`"
                                                :disabled="!canWrite"
                                                @change="saveTime(row, ($event.target as HTMLInputElement).value)"
                                            >
                                        </div>

                                        <!-- Remarks: yellow with the hours when there is a waiting charge, as on the sheet -->
                                        <div
                                            v-else-if="col.key === 'remarks'"
                                            :style="{ width: `${col.width}px`, ...(row.waiting_minutes ? colorStyle(WAITING_COLOR) : {}) }"
                                            class="flex shrink-0 items-center justify-center gap-1 border-l border-(--gm-board-border) px-1 text-[13px]"
                                        >
                                            <button
                                                v-if="row.waiting_minutes"
                                                type="button"
                                                class="shrink-0 rounded-sm bg-black/15 px-1.5 py-0.5 text-[12px] font-semibold"
                                                title="Waiting charge: change it from the status"
                                                :disabled="!canWrite"
                                                @click="openStatusMenu(row, $event)"
                                            >{{ waitingRemark(row.waiting_minutes, row.waiting_charge_sen) }}</button>
                                            <span
                                                class="min-w-0 flex-1 truncate px-1 text-center outline-none"
                                                :contenteditable="canWrite"
                                                spellcheck="false"
                                                @keydown.enter.prevent="commitEdit($event, row, col.key, col.label)"
                                                @keydown.esc="($event.target as HTMLElement).blur()"
                                                @blur="revertEdit($event, cellValue(row, col.key))"
                                            >{{ cellValue(row, col.key) }}</span>
                                        </div>

                                        <!-- Editable text -->
                                        <div v-else :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center border-l border-(--gm-board-border) text-[13px]">
                                            <span
                                                class="w-full truncate px-2 text-center outline-none"
                                                :contenteditable="canWrite"
                                                spellcheck="false"
                                                @keydown.enter.prevent="commitEdit($event, row, col.key, col.label)"
                                                @keydown.esc="($event.target as HTMLElement).blur()"
                                                @blur="revertEdit($event, cellValue(row, col.key))"
                                            >{{ cellValue(row, col.key) }}</span>
                                        </div>
                                    </template>
                                </div>

                                <!-- Add row (name frozen) -->
                                <!-- Add row: sticky just above the sticky summary (44 px), so a record can be added without scrolling to the end. -->
                                <div v-if="props.canAdd && canWrite" class="group/add sticky z-[35] flex items-stretch bg-(--gm-board-row) shadow-[0_-1px_0_var(--gm-board-border-strong)]" style="height: 40px; bottom: 44px">
                                    <div :style="{ width: `${CHECKBOX_WIDTH}px` }" class="sticky left-0 z-30 shrink-0 overflow-hidden rounded-bl-md bg-(--gm-board-row)">
                                        <div class="absolute bottom-0 left-0 top-0 w-1.5 opacity-40 transition group-hover/add:opacity-100" :style="{ backgroundColor: group.color }" />
                                    </div>
<div :style="{ width: `${NAME_WIDTH}px`, left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 items-center bg-(--gm-board-row)">
                                        <button type="button" class="whitespace-nowrap px-3 text-[13px] text-(--gm-board-placeholder) hover:text-(--gm-board-text)" @click="addTrip(group.date)">
                                            + Add trip
                                        </button>
                                    </div>
                                    <div class="flex-1" />
                                </div>
                            </div>

                            <!-- Summary: attached under the table, spanning to the end. Sticky at the bottom of the group's scroll
                                 box (as the header is at the top), so it stays in view while the rows scroll above it. -->
                            <div class="sticky bottom-0 z-40 flex items-stretch" style="height: 44px">
                                <div :style="{ width: `${CHECKBOX_WIDTH + NAME_WIDTH}px` }" class="sticky left-0 z-30 shrink-0 bg-zinc-900" />
                                <div class="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-b-md border-x border-b border-(--gm-board-border-group) bg-(--gm-board-row)">
                                    <template v-for="col in LIMO_COLUMNS" :key="col.key">
                                        <div v-if="col.type === 'time'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center">
                                            <span v-if="group.items.length" class="whitespace-nowrap rounded-full bg-(--gm-time-pill) px-3 py-1 text-xs font-medium text-white">{{ timeRange(group.items) }}</span>
                                        </div>
                                        <div v-else-if="col.type === 'status'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center border-l border-(--gm-board-border) px-3">
                                            <div class="flex h-[18px] w-full overflow-hidden rounded-sm" title="Status breakdown">
                                                <div v-for="(seg, i) in statusBreakdown(group.items)" :key="i" :style="{ width: `${seg.percent}%`, backgroundColor: seg.color }" />
                                            </div>
                                        </div>
                                        <div v-else :style="{ width: `${col.width}px` }" class="shrink-0 border-l border-(--gm-board-border)" />
                                    </template>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Add a date group -->
                <div class="mt-3">
                    <button v-if="!isAddingGroup" type="button" class="flex h-8 items-center gap-1.5 px-1.5 text-sm font-medium text-(--gm-text-soft) hover:text-(--gm-action)" @click="startAddGroup">
                        <span class="text-base leading-none">+</span> Add new date
                    </button>
                    <div v-else class="flex items-center gap-2">
                        <input
                            ref="newGroupInput"
                            v-model="newGroupDate"
                            type="date"
                            :min="monthBounds.min"
                            :max="monthBounds.max"
                            class="h-8 rounded border border-(--gm-action) bg-zinc-800 px-3 text-sm text-zinc-100 focus:outline-none"
                            @keyup.enter="confirmAddGroup"
                            @keyup.esc="cancelAddGroup"
                        >
                        <button type="button" class="h-8 rounded bg-(--gm-action) px-3 text-sm font-medium text-white transition hover:bg-(--gm-action-hover)" @click="confirmAddGroup">Create</button>
                        <button type="button" class="h-8 px-3 text-sm text-(--gm-text-soft) hover:text-zinc-200" @click="cancelAddGroup">Cancel</button>
                    </div>
                </div>
            </div>
        </div>

        <OpsReasonModal :action="reasonAction" />

        <OpsFormModal v-model:open="addForm.open" :title="addPickDate ? 'Add trip' : `Add trip: ${addTripDate}`" wide :saving="addForm.saving" :error="addForm.error" submit-label="Add Trip" @submit="saveTrip">
            <OpsFormField v-if="addPickDate" label="Date" required full :error="addError('pickup_at')"><UInput v-model="addTripDate" type="date" required class="w-full" /></OpsFormField>
            <OpsFormField label="RSVN" required full :error="addError('client_reference')"><UInput v-model="addForm.data.client_reference" class="w-full" /></OpsFormField>
            <OpsFormField label="Pickup Zone" :error="addError('from_zone_id') ?? addError('from_text')">
                <USelectMenu v-model="addForm.data.from_zone_id" :items="addZoneItems" value-key="value" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Dropoff Zone" :error="addError('to_zone_id')">
                <USelectMenu v-model="addForm.data.to_zone_id" :items="addZoneItems" value-key="value" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Driver Name" :error="addCarMissing && !addForm.data.driver_id ? 'Choose the driver' : undefined">
                <USelectMenu :model-value="addForm.data.driver_id" :items="addDriverItems" value-key="value" :loading="drivers.pending.value" class="w-full" @update:model-value="pickAddDriver" />
            </OpsFormField>
            <OpsFormField label="Plate Number" :error="addCarMissing && !addForm.data.vehicle_id ? 'Choose the vehicle' : undefined">
                <USelectMenu v-model="addForm.data.vehicle_id" :items="addVehicleItems" value-key="value" :loading="vehicles.pending.value" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Time" :error="addPickDate ? undefined : addError('pickup_at')"><UInput v-model="addForm.data.time" type="time" class="w-full" /></OpsFormField>
            <OpsFormField label="Flight No" :error="addError('flight_no')"><UInput v-model="addForm.data.flight_no" class="w-full uppercase" /></OpsFormField>
            <OpsFormField label="Remarks" full :error="addError('remarks') ?? addError('requirements') ?? addError('waiting_minutes') ?? (addWaitingWrong ? 'Waiting: more than 0 and up to 24 hours' : undefined)">
                <div class="space-y-2">
                    <div class="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
                        <UCheckboxGroup v-model="addForm.data.requirements" :items="REQUIREMENTS" orientation="horizontal" />
                        <UCheckbox v-model="addForm.data.waiting" label="Waiting charge" />
                        <span v-if="addForm.data.waiting" class="flex items-center gap-2">
                            <UInput v-model="addForm.data.waiting_hours" type="number" min="0.25" max="24" step="any" aria-label="Hours waited" class="w-20" />
                            hours
                        </span>
                    </div>
                    <UTextarea v-model="addForm.data.remarks" :rows="2" class="w-full" />
                </div>
            </OpsFormField>
        </OpsFormModal>

        <!-- Status and picker popovers: teleported, so the groups' scroll containers do not clip them -->
        <Teleport to="body">
            <template v-if="statusMenu.row">
                <div class="fixed inset-0 z-[100]" @click="statusMenu.row = null" />
                <div class="group fixed z-[101] flex w-[260px] -translate-x-1/2 flex-col rounded-lg bg-(--gm-board-popover) shadow-[0_8px_24px_var(--gm-board-shadow)]" v-popover-fit="{ top: statusMenu.y, anchor: statusMenu.anchor }" :style="{ left: `${statusMenu.x}px`, top: `${statusMenu.y}px` }">
                    <div class="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-(--gm-board-popover) group-data-[above]:top-auto group-data-[above]:-bottom-1.5" />
                    <!-- Scrolls when the list fits neither below nor above the cell (v-popover-fit) -->
                    <div data-popover-scroll class="relative flex flex-col gap-2 overflow-y-auto overscroll-contain p-5">
                        <template v-if="!isClosed(statusMenu.row)">
                            <button
                                v-for="option in limoStatuses.statuses.value"
                                :key="option.id"
                                type="button"
                                class="relative min-h-8 rounded-sm px-3 py-1 text-[14px] font-medium transition hover:brightness-110"
                                :style="colorStyle(option.color)"
                                @click="setTableStatus(option)"
                            >
                                {{ option.label }}
                            </button>
                            <p class="mt-1 text-[11px] font-semibold uppercase tracking-wide text-(--gm-board-placeholder)">Trip</p>
                            <button
                                v-for="option in OFFERED_TRIP_STATUSES"
                                :key="option.value"
                                type="button"
                                class="relative min-h-8 rounded-sm px-3 py-1 text-[14px] font-medium transition hover:brightness-110"
                                :style="colorStyle(option.color)"
                                @click="setTripStatus(option.value)"
                            >
                                {{ option.label }}
                            </button>
                        </template>
                        <p v-else class="text-[13px] text-(--gm-board-text-muted)">
                            This booking is {{ shownStatus(statusMenu.row).label.toLowerCase() }}. Only the waiting charge can change.
                        </p>

                        <!-- Waiting Charge: not a status. On the sheet it marks Remarks, with the hours. -->
                        <div class="mt-1 border-t border-(--gm-board-border) pt-3">
                            <p class="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-(--gm-board-placeholder)">Waiting charge (WC)</p>
                            <form class="flex items-center gap-1.5" @submit.prevent="saveWaiting()">
                                <input
                                    v-model="waitingHours"
                                    type="number"
                                    min="0"
                                    max="24"
                                    step="0.5"
                                    placeholder="Hours"
                                    aria-label="Waiting hours"
                                    class="w-20 rounded-sm bg-(--gm-board-row) px-2 py-1 text-[13px] outline-none focus:ring-2 focus:ring-(--gm-focus)"
                                >
                                <span class="text-[12px] text-(--gm-board-text-muted)">h</span>
                                <button type="submit" class="ml-auto rounded-sm px-2 py-1 text-[13px] font-medium text-black" :style="{ backgroundColor: WAITING_COLOR }">Save</button>
                                <button v-if="statusMenu.row.waiting_minutes" type="button" class="rounded-sm px-2 py-1 text-[13px] text-(--gm-board-text-muted) hover:text-white" @click="saveWaiting(true)">Clear</button>
                            </form>
                            <p class="mt-1.5 text-[12px] text-(--gm-board-text-muted)">Charged at the rate per hour in Settings. Change the amount on the booking.</p>
                        </div>
                    </div>
                </div>
            </template>

            <template v-if="pickerMenu.row">
                <div class="fixed inset-0 z-[100]" @click="pickerMenu.row = null" />
                <div class="group fixed z-[101] flex w-[280px] -translate-x-1/2 flex-col gap-2 rounded-lg bg-(--gm-board-popover) p-3 shadow-[0_8px_24px_var(--gm-board-shadow)]" v-popover-fit="{ top: pickerMenu.y, anchor: pickerMenu.anchor }" :style="{ left: `${pickerMenu.x}px`, top: `${pickerMenu.y}px` }">
                    <div class="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-(--gm-board-popover) group-data-[above]:top-auto group-data-[above]:-bottom-1.5" />
                    <!-- Second step: the car the picked driver takes -->
                    <button v-if="carDriver" type="button" class="flex items-center gap-1 text-left text-[13px] font-medium text-(--gm-board-text)" @click="carDriver = null; pickerMenu.query = ''">
                        <UIcon name="i-bx-chevron-left" class="size-4 shrink-0" aria-label="Back to drivers" />
                        <span class="truncate">Car for {{ carDriver.name }}</span>
                    </button>
                    <div class="relative">
                        <UIcon name="i-bx-search" class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-(--gm-board-placeholder)" />
                        <input
                            v-model="pickerMenu.query"
                            type="text"
                            :placeholder="`Search ${pickerNoun}`"
                            class="h-8 w-full rounded border border-(--gm-board-border-strong) bg-(--gm-board-input) pl-8 pr-2 text-[13px] text-(--gm-board-text) placeholder-(--gm-board-placeholder) outline-none focus:border-(--gm-focus)"
                        >
                    </div>
                    <div data-popover-scroll class="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
                        <button
                            v-for="option in pickerOptions"
                            :key="option.id"
                            type="button"
                            class="flex min-h-8 items-center justify-between gap-2 rounded-sm px-3 py-1 text-[14px] font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                            :class="option.own ? 'bg-(--gm-action)' : 'bg-(--gm-board-chip) hover:bg-(--gm-board-chip-hover)'"
                            :disabled="option.disabled"
                            @click="setPicker(option.id)"
                        >
                            <span class="truncate">{{ option.name }}</span>
                            <span class="shrink-0 text-[11px] text-(--gm-board-text-sub)">{{ option.sub }}</span>
                        </button>
                        <div v-if="pickerOptions.length === 0" class="py-2 text-center text-[13px] text-(--gm-board-placeholder)">No {{ pickerNoun }}s found</div>
                    </div>
                </div>
            </template>
        </Teleport>
        <!-- Selected rows -->
        <div v-if="picked.size" class="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-(--gm-board-popover) px-4 py-2 text-sm shadow-[0_8px_24px_var(--gm-board-shadow)]">
            <span>{{ picked.size }} selected</span>
            <UButton v-if="canDelete" label="Delete" icon="i-bx-trash" color="error" size="sm" @click="deletePicked" />
            <UButton label="Clear" color="neutral" variant="ghost" size="sm" @click="picked = new Set()" />
        </div>
        <OpsDeleteModal :action="del" />
    </div>
</template>

<style scoped>
/* Dark-friendly native time picker, as fleet-management: the clock button is black by default. */
.time-input::-webkit-calendar-picker-indicator {
    filter: invert(1);
    opacity: 0.45;
    cursor: pointer;
}
.time-input::-webkit-calendar-picker-indicator:hover {
    opacity: 1;
}
.time-input::-webkit-inner-spin-button {
    display: none;
}
</style>
