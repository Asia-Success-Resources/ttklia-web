<script setup lang="ts">
import type { VanColumnKey, VanLeg, VanRow, VanStatus } from '~/utils/vanBoard'

// The van board: the limo board's table design (components/LimoBoard.vue) on `van_trips` (doc 19, "Van trips"),
// with the columns of fleet-management's van trips board (the GGM daily trip sheet). A month list, then one
// coloured date group per service date, each a table with a frozen checkbox and trip number, status chips,
// driver and route pickers, and a summary row with the pickup and return time ranges and the total pax.
//
// GET /ops/w/{workspace}/fleet/van-trips?from&to (one month at a time) and …/months for the month list. Edits save at
// once (PATCH /fleet/van-trips/{id}): Enter in Remarks or Pax, the time pickers, the status chip and the route picker.
// The driver picker assigns the driver with the vehicle they last drove (POST /fleet/assignments). A van driver
// replaces whoever is on the trip; when no van is free, limo drivers are added instead, as many as the pax need at 6 a
// limo, each both ways or one way (the return from Genting may have other limo drivers).
// Trips are made each night from the rosters (doc 19); "+ Add trip" adds one by hand (POST /fleet/van-trips).

const props = withDefaults(
    defineProps<{
        title: string
        /** Show only trips in these statuses. */
        statuses?: VanStatus[]
        /** The "+ Add trip" row. */
        canAdd?: boolean
    }>(),
    { statuses: undefined, canAdd: false },
)

const toast = useToast()
const api = useFleetApi()
const { can } = useMe()
const canWrite = computed(() => can('fleet.van_trips.write'))

const today = todayYmd()
const activeMonth = ref(today.slice(0, 7))
function monthRange(month: string) {
    const [y, m] = month.split('-').map(Number) as [number, number]
    return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) }
}
const list = useApiAll<VanRow>({
    path: '/fleet/van-trips',
    workspaceScoped: true,
    query: () => ({ ...monthRange(activeMonth.value), status: props.statuses?.join(',') }),
    max: 5000,
})
const routes = useApiAll<{ id: number; name: string; code: string; status: string }>({ path: '/fleet/van-routes', workspaceScoped: true })
const drivers = useApiAll<{ id: number; name: string; usual_vehicle: string | null; usual_vehicle_id: number | null; usual_vehicle_type: string | null; day_status: string }>({
    path: '/fleet/drivers/today',
    workspaceScoped: true,
})
const monthCounts = ref<{ month: string; days: number }[]>([])
async function loadMonths() {
    try {
        monthCounts.value = (await api.get<{ data: { month: string; days: number }[] }>('/fleet/van-trips/months')).data
    } catch {
        monthCounts.value = []
    }
}
onMounted(() => {
    list.load()
    loadMonths()
    routes.load()
    drivers.load()
})
watch(activeMonth, () => list.load())

function failed(what: string, e: unknown) {
    toast.add({ title: `${what} not saved`, description: fleetError(e), color: 'error', icon: 'i-bx-alert-circle' })
}
async function patch(row: VanRow, body: Record<string, unknown>, what: string) {
    try {
        await api.patch(`/fleet/van-trips/${row.id}`, body)
        toast.add({ title: `${what} saved`, color: 'success' })
    } catch (e) {
        failed(what, e)
    }
    await list.load()
}

// ---------------------------------------------------------------- months and date groups
const addedMonths = ref<string[]>([])
const addedDates = ref<string[]>([])
const collapsed = ref<Record<string, boolean>>({})
const searchQuery = ref('')

const rowsByDate = computed(() => {
    const byDate: Record<string, VanRow[]> = {}
    for (const row of list.rows.value) {
        if (props.statuses && !props.statuses.includes(row.status)) continue
        ;(byDate[row.service_date] ||= []).push(row)
    }
    for (const rows of Object.values(byDate)) rows.sort((a, b) => a.pickup_at.localeCompare(b.pickup_at))
    return byDate
})

const allDates = computed(() => [...new Set([...Object.keys(rowsByDate.value), ...addedDates.value])].sort())

const months = computed(() => {
    const counts = new Map(monthCounts.value.map((m) => [m.month, m.days]))
    const keys = new Set([today.slice(0, 7), ...addedMonths.value, ...counts.keys()])
    return [...keys].sort().map((month) => ({
        month,
        groups: month === activeMonth.value ? allDates.value.filter((d) => d.startsWith(month)).length : (counts.get(month) ?? 0),
    }))
})

function matches(row: VanRow): boolean {
    const q = searchQuery.value.trim().toLowerCase()
    if (!q) return true
    return [row.trip_no, row.route_name, row.pickup_point_name, row.driver_name, row.driver_phone, row.vehicle_plate, row.remarks, ...(row.customers ?? [])]
        .some((v) => v?.toLowerCase().includes(q))
}

/** Date groups of the open month, newest first, as the limo board. */
const groups = computed(() => {
    const dates = allDates.value.filter((d) => d.startsWith(activeMonth.value))
    return dates
        .map((date, i) => ({
            date,
            title: groupTitle(date),
            color: GROUP_COLOURS[i % GROUP_COLOURS.length]!,
            items: (rowsByDate.value[date] ?? []).filter(matches),
        }))
        .reverse()
})

const monthLabel = computed(() => {
    const [y, m] = activeMonth.value.split('-').map(Number) as [number, number]
    return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
})

const monthBounds = computed(() => {
    const [y, m] = activeMonth.value.split('-').map(Number) as [number, number]
    return { min: ymd(new Date(y, m - 1, 1)), max: ymd(new Date(y, m, 0)) }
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
// "+ Add trip": a popup with the route and times, for a trip the rosters did not make.
const { form: addForm, fieldError: addError, show: showAdd, submit: submitAdd } = useFormModal(() => ({
    date: '', van_route_id: undefined as number | undefined, pickup: '06:00', back: '', remarks: '',
    // Optional first booking, with the public form's fields: one contact number and its passengers.
    phone: '', passengers: [] as { name: string; id_no: string }[],
}))
const addTripPax = () => addForm.data.passengers.length < 10 && addForm.data.passengers.push({ name: '', id_no: '' })
const removeTripPax = (i: number) => addForm.data.passengers.splice(i, 1)
const routeItems = computed(() => routes.rows.value.filter((r) => r.status === 'active').map((r) => ({ label: `${r.name} (${r.code})`, value: r.id })))
function addTrip(date: string) {
    showAdd({ date })
}
async function saveTrip() {
    const saved = await submitAdd((d) => api.post('/fleet/van-trips', {
        van_route_id: d.van_route_id,
        pickup_at: `${d.date} ${d.pickup}`,
        return_at: d.back ? `${d.date} ${d.back}` : null,
        remarks: d.remarks || null,
        ...(d.passengers.length ? { phone: d.phone, passengers: d.passengers.map((p) => ({ name: p.name, id_no: p.id_no })) } : {}),
    }))
    if (saved) {
        toast.add({ title: addForm.data.passengers.length ? 'Trip and passengers added' : 'Trip added', color: 'success' })
        await Promise.all([list.load(), loadMonths()])
    }
}

/** Inline edits save only on Enter; any other way out restores the saved value (as the limo board). */
function commitEdit(event: Event, row: VanRow, key: VanColumnKey, label: string) {
    const el = event.target as HTMLElement
    const value = el.innerText.trim()
    if (key === 'pax' && value !== '' && !/^\d+$/.test(value)) {
        toast.add({ title: 'Pax must be a whole number', color: 'warning', icon: 'i-bx-alert-circle' })
        el.blur()
        return
    }
    el.blur()
    if (key === 'pax') patch(row, { pax_count: value === '' ? null : Number(value) }, label)
    else if (key === 'remarks') patch(row, { remarks: value || null }, label)
}
function saveTime(row: VanRow, key: VanColumnKey, value: string) {
    if (!value) return
    patch(row, { [key === 'returnTime' ? 'return_at' : 'pickup_at']: `${row.service_date} ${value}` }, key === 'returnTime' ? 'Return time' : 'Pick up time')
}
function revertEdit(event: Event, saved: string | null) {
    ;(event.target as HTMLElement).innerText = saved ?? ''
}

function statusStyle(value: string | null | undefined) {
    const bg = vanStatus(value)?.color ?? UNSET_STATUS_COLOR
    return { backgroundColor: bg, color: statusTextColor(bg) }
}

function timeRange(items: VanRow[], key: 'pickupTime' | 'returnTime'): string {
    const times = items.map((i) => vanCellValue(i, key)).filter(Boolean).sort()
    if (times.length === 0) return ''
    return times.length === 1 ? times[0]! : `${times[0]} - ${times.at(-1)}`
}

function totalPax(items: VanRow[]): number {
    return items.reduce((sum, i) => sum + (i.pax_count ?? 0), 0)
}

function statusBreakdown(items: VanRow[]) {
    if (items.length === 0) return [{ color: UNSET_STATUS_COLOR, percent: 100 }]
    const counts = new Map<VanStatus, number>()
    for (const item of items) counts.set(item.status, (counts.get(item.status) ?? 0) + 1)
    const rank = (s: VanStatus) => VAN_STATUSES.findIndex((o) => o.value === s)
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0]))
        .map(([status, count]) => ({ color: vanStatus(status)?.color ?? UNSET_STATUS_COLOR, percent: (count / items.length) * 100 }))
}

// ---------------------------------------------------------------- popovers (status and pickers)
interface Menu { row: VanRow | null; key: VanColumnKey | null; x: number; y: number; anchor: number; query: string }
const statusMenu = reactive<Menu>({ row: null, key: null, x: 0, y: 0, anchor: 0, query: '' })
const pickerMenu = reactive<Menu>({ row: null, key: null, x: 0, y: 0, anchor: 0, query: '' })

function place(menu: Menu, row: VanRow, key: VanColumnKey, event: MouseEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    Object.assign(menu, { row, key, x: rect.left + rect.width / 2, y: rect.bottom + 8, anchor: rect.top, query: '' })
}
// Customer details: the trip's van seat bookings (fleet_bookings van_seat on this van_trip_id), read from the
// van seats list (GET /fleet/bookings?van_trip_id=, permission fleet.van_seats.read).
interface CustomerBooking {
    uuid: string
    reference: string
    guest_name: string | null
    guest_phone: string | null
    remarks: string | null
    from_text: string | null
    pickup_at: string
    return_at: string | null
    status: string
    created_at: string
    van_trip_id: number | null
    passengers?: { seq: number; name: string; id_no: string | null; phone: string | null }[]
}
const pickupView = ref<VanRow | null>(null)
const customers = reactive({ open: false, loading: false, error: '', trip: null as VanRow | null, rows: [] as CustomerBooking[] })
const myt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'
const idNo = (remarks: string | null) => remarks?.match(/Genting Card \/ IC No:\s*([^()]+?)\s*(\(|$)/)?.[1] ?? '-'
/** One line per passenger (bookings made before passengers were kept show their guest). */
const passengerCount = computed(() => customerRows.value.length)
const customerRows = computed(() =>
    customers.rows.flatMap((b) =>
        (b.passengers?.length ? b.passengers : [{ seq: 1, name: b.guest_name ?? '', id_no: idNo(b.remarks), phone: b.guest_phone }]).map((p) => ({ ...p, b })),
    ),
)

async function openCustomers(row: VanRow) {
    Object.assign(customers, { open: true, trip: row })
    paxForm.open = false
    await loadCustomers()
}
async function loadCustomers() {
    const row = customers.trip
    if (!row) return
    Object.assign(customers, { loading: true, error: '', rows: [] })
    try {
        const res = await api.get<{ data: CustomerBooking[] }>('/fleet/bookings', {
            service: 'van_seat', van_trip_id: row.id, sort: 'pickup_asc', limit: 100,
        })
        customers.rows = res.data.filter((b) => !['cancelled', 'cannot_provide'].includes(b.status))
    } catch (e) {
        customers.error = fleetError(e, 'Unable to load the customers')
    } finally {
        customers.loading = false
    }
}

// Add or edit a booking's passengers from the popup, with the public form's fields (pages/book.vue): one contact
// number and 1 to 10 passengers (name on the IC, Genting card or IC number). POST /fleet/van-trips/{id}/bookings,
// PUT /fleet/bookings/{uuid}/passengers; the trip's pax follows. Permission: fleet.van_trips.write
type PaxEntry = { name: string; id_no: string }
// A saved Genting card fills the passenger's name (fleet passengers).
const paxLookup = usePassengerLookup()
const paxForm = reactive({ open: false, saving: false, uuid: null as string | null, reference: '', phone: '', passengers: [] as PaxEntry[], errors: {} as Record<string, string[]>, error: '' })
const paxErr = (key: string) => paxForm.errors[key]?.[0]
function openPaxForm(b?: CustomerBooking) {
    const list = b?.passengers?.length
        ? b.passengers.map((p) => ({ name: p.name ?? '', id_no: p.id_no ?? '' }))
        : b ? [{ name: b.guest_name ?? '', id_no: idNo(b.remarks) === '-' ? '' : idNo(b.remarks) }] : [{ name: '', id_no: '' }]
    Object.assign(paxForm, { open: true, saving: false, uuid: b?.uuid ?? null, reference: b?.reference ?? '', phone: b?.guest_phone ?? b?.passengers?.[0]?.phone ?? '', passengers: list, errors: {}, error: '' })
}
const addPax = () => paxForm.passengers.length < 10 && paxForm.passengers.push({ name: '', id_no: '' })
const removePax = (i: number) => paxForm.passengers.length > 1 && paxForm.passengers.splice(i, 1)
async function savePax() {
    if (!customers.trip) return
    Object.assign(paxForm, { saving: true, errors: {}, error: '' })
    const body = { phone: paxForm.phone, passengers: paxForm.passengers.map((p) => ({ name: p.name, id_no: p.id_no })) }
    try {
        if (paxForm.uuid) await api.put(`/fleet/bookings/${paxForm.uuid}/passengers`, body)
        else await api.post(`/fleet/van-trips/${customers.trip.id}/bookings`, body)
        toast.add({ title: paxForm.uuid ? 'Passengers updated' : 'Booking added', color: 'success' })
        paxForm.open = false
        await Promise.all([loadCustomers(), list.load()])
    } catch (e) {
        paxForm.errors = (e as { data?: { errors?: Record<string, string[]> } })?.data?.errors ?? {}
        paxForm.error = Object.keys(paxForm.errors).length ? '' : fleetError(e)
    } finally {
        paxForm.saving = false
    }
}

function openStatusMenu(row: VanRow, event: MouseEvent) {
    pickerMenu.row = null
    if (statusMenu.row === row) statusMenu.row = null
    else place(statusMenu, row, 'status', event)
}
function openPickerMenu(row: VanRow, key: VanColumnKey, event: MouseEvent) {
    statusMenu.row = null
    limoLeg.value = 'both'
    if (pickerMenu.row === row && pickerMenu.key === key) pickerMenu.row = null
    else place(pickerMenu, row, key, event)
}
function setStatus(status: VanStatus) {
    const row = statusMenu.row
    statusMenu.row = null
    if (!row || row.status === status) return
    if (status === 'assigned') {
        toast.add({ title: 'Pick a driver to assign the trip', color: 'info', icon: 'i-bx-info-circle' })
        return
    }
    if (status === 'cancelled' && !confirm(`Cancel trip ${row.trip_no}? Its driver is taken off.`)) return
    patch(row, { status }, 'Status')
}

const pickerNoun = computed(() => (pickerMenu.key === 'driverName' ? 'driver' : 'route'))
const pickerOptions = computed(() => {
    const q = pickerMenu.query.trim().toLowerCase()
    const options = pickerMenu.key === 'driverName'
        ? drivers.rows.value.map((d) => ({
            id: d.id,
            name: d.name,
            sub: d.day_status === 'available' ? [d.usual_vehicle, d.usual_vehicle_type ? (d.usual_vehicle_type === 'van' ? 'Van' : 'Limo') : ''].filter(Boolean).join(' · ') : d.day_status.replace(/_/g, ' '),
        }))
        : routes.rows.value.map((r) => ({ id: r.id, name: r.name, sub: r.code.toUpperCase() }))
    return q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options
})
async function setPicker(id: number) {
    const row = pickerMenu.row
    const key = pickerMenu.key
    pickerMenu.row = null
    if (!row) return
    if (key === 'route') return patch(row, { van_route_id: id }, 'Route')
    // Driver: their usual vehicle goes with them. A van replaces everyone on the trip; a limo (no van free) is added
    // on the chosen leg, and a van on the trip comes off first.
    const driver = drivers.rows.value.find((d) => d.id === id)
    if (!driver?.usual_vehicle_id) {
        toast.add({ title: 'No usual vehicle for this driver', color: 'warning', icon: 'i-bx-alert-circle' })
        return
    }
    const isVan = driver.usual_vehicle_type === 'van'
    const current = row.drivers ?? []
    const off = isVan ? current : current.filter((d) => d.is_van)
    if (off.length && !confirm(`Take ${off.map((d) => d.name ?? '?').join(', ')} off ${row.trip_no}?`)) return
    try {
        for (const d of off) await api.post(`/fleet/assignments/${d.assignment_id}/release`)
        await api.post('/fleet/assignments', {
            van_trip_id: row.id, driver_id: driver.id, vehicle_id: driver.usual_vehicle_id, ...(isVan ? {} : { leg: limoLeg.value }),
        })
        toast.add({ title: `${driver.name} assigned`, color: 'success' })
    } catch (e) {
        failed('Driver', e)
    }
    await list.load()
}

/** The leg a limo driver picked next is added on (a van always drives both ways). */
const limoLeg = ref<VanLeg>('both')
async function removeDriver(row: VanRow, assignmentId: number, name: string | null) {
    if (!confirm(`Take ${name ?? 'this driver'} off ${row.trip_no}?`)) return
    pickerMenu.row = null
    try {
        await api.post(`/fleet/assignments/${assignmentId}/release`)
        toast.add({ title: `${name ?? 'Driver'} taken off`, color: 'success' })
    } catch (e) {
        failed('Driver', e)
    }
    await list.load()
}
/** "Limos: 1 of 2 to Genting, 2 of 2 back" for the picker, when the trip goes by limo. */
function limoCover(row: VanRow): string {
    const limos = (row.drivers ?? []).filter((d) => !d.is_van)
    if (!limos.length) return ''
    const need = limosNeeded(row)
    const on = (way: VanLeg) => limos.filter((d) => d.leg === 'both' || d.leg === way).length
    return `Limos for ${row.pax_count ?? 0} pax (${LIMO_PAX} each): ${on('outbound')}/${need} to Genting, ${on('return')}/${need} return`
}

// ---------------------------------------------------------------- select and delete (basic CRUD, 3 Dec 2026)
const picked = ref(new Set<string>())
const pickKey = (row: VanRow) => String(row.id)
const isPicked = (row: VanRow) => picked.value.has(pickKey(row))
function togglePick(row: VanRow) {
    const next = new Set(picked.value)
    if (next.has(pickKey(row))) next.delete(pickKey(row))
    else next.add(pickKey(row))
    picked.value = next
}
function toggleGroup(items: VanRow[]) {
    const next = new Set(picked.value)
    const all = items.length > 0 && items.every(isPicked)
    for (const r of items) {
        if (all) next.delete(pickKey(r))
        else next.add(pickKey(r))
    }
    picked.value = next
}
const canDelete = computed(() => canWrite.value)
const del = useDeleteAction()
function deletePicked() {
    const rows = list.rows.value.filter(isPicked)
    if (!rows.length) return
    del.ask({
        title: `Delete ${rows.length} trip${rows.length === 1 ? '' : 's'}`,
        message: 'For duplicates and rows keyed in by mistake. Anything a driver has already done stays (cancel it instead).',
        done: `${rows.length} deleted`,
        run: async () => {
            const failed: string[] = []
            for (const r of rows) {
                try {
                    await api.del(`/fleet/van-trips/${r.id}`)
                    picked.value.delete(pickKey(r))
                } catch (e) {
                    failed.push(`${r.trip_no}: ${fleetError(e)}`)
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
                    <div class="mr-2 flex items-center">
                        <button
                            type="button"
                            class="flex h-8 items-center rounded-l bg-(--gm-action) px-3.5 text-sm font-medium text-white transition hover:bg-(--gm-action-hover)"
                            @click="addDate(nextGroupDate())"
                        >
                            New Date
                        </button>
                        <button
                            type="button"
                            class="flex size-8 items-center justify-center rounded-r border-l border-white/20 bg-(--gm-action) text-white hover:bg-(--gm-action-hover)"
                            title="Pick a date"
                            aria-label="Pick a date"
                            @click="startAddGroup"
                        >
                            <UIcon name="i-bx-chevron-down" class="size-5" />
                        </button>
                    </div>

                    <NuxtLink
                        v-if="props.canAdd && canWrite"
                        to="/van/import"
                        class="mr-2 flex h-8 items-center gap-1.5 rounded border border-(--gm-action) px-3 text-sm font-medium text-white transition hover:bg-(--gm-action)"
                        title="Import the GGM daily trip sheet (.xlsx)"
                    >
                        <UIcon name="i-bx-arrow-in-down-square-half" class="size-4" />
                        Import
                    </NuxtLink>

                    <div class="relative">
                        <UIcon name="i-bx-search" class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-(--gm-board-placeholder)" />
                        <input
                            v-model="searchQuery"
                            type="text"
                            placeholder="Search"
                            aria-label="Search trips"
                            class="h-8 w-40 rounded border-none bg-transparent pl-8 pr-2 text-sm text-(--gm-board-text) placeholder-(--gm-board-placeholder) transition focus:outline-none focus:ring-2 focus:ring-(--gm-focus)"
                        >
                    </div>

                    <!-- TODO: Person, Filter, Sort, Hide and Group by, as the limo board's toolbar (not built there either). -->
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
                <p v-if="groups.length === 0" class="py-2 text-sm text-(--gm-board-placeholder)">No trips this month.</p>

                <div v-for="group in groups" :key="group.date" class="mb-2">
                    <div class="flex items-center" style="height: 40px">
                        <div class="sticky left-0 z-20 flex items-center gap-1.5 bg-zinc-900 pr-4">
                            <button type="button" class="flex size-5 items-center justify-center" :style="{ color: group.color }" :aria-label="`Fold ${group.title}`" @click="collapsed[group.date] = !collapsed[group.date]">
                                <UIcon name="i-bxf-chevron-down" class="size-5 transition-transform" :class="{ '-rotate-90': collapsed[group.date] }" />
                            </button>
                            <span class="text-[15px] font-bold" :style="{ color: group.color }">{{ group.title }}</span>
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
                                    <div :style="{ width: `${VAN_NAME_WIDTH}px`, left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 items-center justify-center border-l border-(--gm-board-border-strong) bg-(--gm-board-header)">
                                        <span class="font-medium">Trip No</span>
                                    </div>
                                    <div
                                        v-for="col in VAN_COLUMNS"
                                        :key="col.key"
                                        :style="{ width: `${col.width}px` }"
                                        class="flex shrink-0 flex-col items-center justify-center border-l border-(--gm-board-border-strong) leading-tight"
                                    >
                                        <span v-if="col.group" class="text-[10px] uppercase tracking-wide text-(--gm-board-placeholder)">{{ col.group }}</span>
                                        <span class="flex items-center gap-1.5 font-medium">
                                            {{ col.label }}
                                            <UIcon v-if="col.info" name="i-bx-info-circle" class="size-3.5 text-(--gm-board-placeholder)" />
                                        </span>
                                    </div>
                                </div>

                                <!-- Rows -->
                                <div
                                    v-for="row in group.items"
                                    :key="row.id"
                                    class="group/row flex items-stretch border-b border-(--gm-board-border) bg-(--gm-board-row) transition-colors hover:bg-(--gm-board-row-hover)"
                                    style="height: 38px"
                                >
                                    <div :style="{ width: `${CHECKBOX_WIDTH}px` }" class="sticky left-0 z-30 flex shrink-0 items-center justify-center bg-(--gm-board-row) group-hover/row:bg-(--gm-board-row-hover)">
                                        <div class="absolute bottom-0 left-0 top-0 w-1.5" :style="{ backgroundColor: group.color }" />
                                        <input type="checkbox" class="size-4 rounded border border-(--gm-board-checkbox) bg-transparent accent-(--gm-focus) opacity-70 group-hover/row:opacity-100" :aria-label="`Select ${row.trip_no}`" :checked="isPicked(row)" @change="togglePick(row)">
                                    </div>
                                    <div :style="{ width: `${VAN_NAME_WIDTH}px`, left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 select-none items-center justify-center border-l border-(--gm-board-border) bg-(--gm-board-row) text-[13px] group-hover/row:bg-(--gm-board-row-hover)">
                                        <span class="truncate px-2">{{ row.trip_no }}</span>
                                    </div>

                                    <template v-for="col in VAN_COLUMNS" :key="col.key">
                                        <!-- Status chip -->
                                        <div v-if="col.type === 'status'" :style="{ width: `${col.width}px` }" class="shrink-0 border-l border-(--gm-board-border)">
                                            <button
                                                type="button"
                                                class="flex size-full items-center justify-center px-2 text-center text-[13px] font-medium"
                                                :class="{ 'outline-2 -outline-offset-2 outline-(--gm-action) outline': statusMenu.row === row }"
                                                :style="statusStyle(row.status)"
                                                title="Change status"
                                                :disabled="!canWrite"
                                                @click="openStatusMenu(row, $event)"
                                            >
                                                {{ vanStatus(row.status)?.label ?? row.status }}
                                            </button>
                                        </div>

                                        <!-- Searchable picker (driver, route) -->
                                        <div v-else-if="col.type === 'picker'" :style="{ width: `${col.width}px` }" class="shrink-0 border-l border-(--gm-board-border)">
                                            <button
                                                type="button"
                                                class="group/picker flex size-full items-center justify-center gap-1 px-2 text-[13px] hover:bg-(--gm-board-cell-hover)"
                                                :class="{ 'outline-2 -outline-offset-2 outline-(--gm-action) outline': pickerMenu.row === row && pickerMenu.key === col.key }"
                                                :disabled="!canWrite"
                                                :title="vanCellValue(row, col.key) || undefined"
                                                @click="openPickerMenu(row, col.key, $event)"
                                            >
                                                <span class="truncate" :class="vanCellValue(row, col.key) ? 'text-(--gm-board-text)' : 'text-(--gm-board-placeholder)'">
                                                    {{ vanCellValue(row, col.key) || `Select ${col.key === 'driverName' ? 'driver' : 'route'}` }}
                                                </span>
                                                <UIcon name="i-bx-chevron-down" class="size-4 text-(--gm-board-placeholder) opacity-0 group-hover/picker:opacity-100" />
                                            </button>
                                        </div>

                                        <!-- Read-only, from a linked record -->
                                        <div
                                            v-else-if="col.type === 'readonly' && col.key === 'customers' && row.customers?.length"
                                            :style="{ width: `${col.width}px` }"
                                            class="flex shrink-0 cursor-pointer select-none items-center justify-center border-l border-(--gm-board-border) text-[13px] text-(--gm-action) hover:underline"
                                            :title="`${row.customers.join('\n')}\n\nClick for the details`"
                                            @click="openCustomers(row)"
                                        >
                                            <span class="truncate px-2">{{ vanCellValue(row, col.key) || '-' }}</span>
                                        </div>
                                        <!-- No bookings yet: staff can open the popup to add one -->
                                        <div
                                            v-else-if="col.type === 'readonly' && col.key === 'customers' && canWrite && row.status !== 'cancelled'"
                                            :style="{ width: `${col.width}px` }"
                                            class="group/cust flex shrink-0 cursor-pointer select-none items-center justify-center border-l border-(--gm-board-border) text-[13px] text-(--gm-board-text-muted) hover:text-(--gm-action)"
                                            title="Add passengers"
                                            @click="openCustomers(row)"
                                        >
                                            <span class="hidden items-center gap-1 group-hover/cust:flex"><UIcon name="i-bx-user-plus" /> Add</span>
                                            <span class="group-hover/cust:hidden">-</span>
                                        </div>
                                        <div
                                            v-else-if="col.type === 'readonly' && col.key === 'pickupPoint' && row.pickup_point_name"
                                            :style="{ width: `${col.width}px` }"
                                            class="flex shrink-0 cursor-pointer select-none items-center justify-center border-l border-(--gm-board-border) text-[13px] text-(--gm-board-text-muted) hover:text-(--gm-board-text)"
                                            :title="row.pickup_point_name"
                                            @click="pickupView = row"
                                        >
                                            <span class="truncate px-2">{{ row.pickup_point_name }}</span>
                                        </div>
                                        <div v-else-if="col.type === 'readonly'" :style="{ width: `${col.width}px` }" class="flex shrink-0 cursor-not-allowed select-none items-center justify-center border-l border-(--gm-board-border) text-[13px] text-(--gm-board-text-muted)" :title="vanCellValue(row, col.key) || 'Filled automatically'">
                                            <span class="truncate px-2">{{ vanCellValue(row, col.key) || '-' }}</span>
                                        </div>

                                        <!-- Pick up / return time -->
                                        <div v-else-if="col.type === 'time'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center border-l border-(--gm-board-border) text-[13px]">
                                            <input
                                                type="time"
                                                :value="vanCellValue(row, col.key)"
                                                class="time-input w-full rounded bg-transparent px-2 text-center text-[13px] outline-none focus:ring-2 focus:ring-(--gm-focus)"
                                                :aria-label="`${col.label} time for ${row.trip_no}`"
                                                :disabled="!canWrite"
                                                @change="saveTime(row, col.key, ($event.target as HTMLInputElement).value)"
                                            >
                                        </div>

                                        <!-- Editable text or number -->
                                        <div v-else :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center border-l border-(--gm-board-border) text-[13px]">
                                            <span
                                                class="w-full truncate px-2 text-center outline-none"
                                                :inputmode="col.type === 'number' ? 'numeric' : undefined"
                                                :contenteditable="canWrite"
                                                spellcheck="false"
                                                @keydown.enter.prevent="commitEdit($event, row, col.key, col.label)"
                                                @keydown.esc="($event.target as HTMLElement).blur()"
                                                @blur="revertEdit($event, vanCellValue(row, col.key))"
                                            >{{ vanCellValue(row, col.key) }}</span>
                                        </div>
                                    </template>
                                </div>

                                <!-- Add row (frozen) -->
                                <!-- Add row: sticky just above the sticky summary (44 px), so a record can be added without scrolling to the end. -->
                                <div v-if="props.canAdd && canWrite" class="group/add sticky z-[35] flex items-stretch bg-(--gm-board-row) shadow-[0_-1px_0_var(--gm-board-border-strong)]" style="height: 40px; bottom: 44px">
                                    <div :style="{ width: `${CHECKBOX_WIDTH}px` }" class="sticky left-0 z-30 shrink-0 overflow-hidden rounded-bl-md bg-(--gm-board-row)">
                                        <div class="absolute bottom-0 left-0 top-0 w-1.5 opacity-40 transition group-hover/add:opacity-100" :style="{ backgroundColor: group.color }" />
                                    </div>
                                    <div :style="{ left: `${CHECKBOX_WIDTH}px` }" class="sticky z-30 flex shrink-0 items-center bg-(--gm-board-row)">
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
                                <div :style="{ width: `${CHECKBOX_WIDTH + VAN_NAME_WIDTH}px` }" class="sticky left-0 z-30 shrink-0 bg-zinc-900" />
                                <div class="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-b-md border-x border-b border-(--gm-board-border-group) bg-(--gm-board-row)">
                                    <template v-for="(col, i) in VAN_COLUMNS" :key="col.key">
                                        <div v-if="col.type === 'time'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center justify-center" :class="{ 'border-l border-(--gm-board-border)': i }">
                                            <span v-if="timeRange(group.items, col.key as 'pickupTime' | 'returnTime')" class="whitespace-nowrap rounded-full bg-(--gm-time-pill) px-3 py-1 text-xs font-medium text-white">{{ timeRange(group.items, col.key as 'pickupTime' | 'returnTime') }}</span>
                                        </div>
                                        <div v-else-if="col.type === 'status'" :style="{ width: `${col.width}px` }" class="flex shrink-0 items-center px-3" :class="{ 'border-l border-(--gm-board-border)': i }">
                                            <div class="flex h-[18px] w-full overflow-hidden rounded-sm" title="Status breakdown">
                                                <div v-for="(seg, s) in statusBreakdown(group.items)" :key="s" :style="{ width: `${seg.percent}%`, backgroundColor: seg.color }" />
                                            </div>
                                        </div>
                                        <div v-else-if="col.key === 'pax'" :style="{ width: `${col.width}px` }" class="flex shrink-0 flex-col items-center justify-center border-l border-(--gm-board-border) leading-tight" title="Total pax">
                                            <span class="text-[13px] font-medium text-white">{{ totalPax(group.items) }}</span>
                                            <span class="text-[10px] text-(--gm-board-placeholder)">sum</span>
                                        </div>
                                        <div v-else :style="{ width: `${col.width}px` }" class="shrink-0" :class="{ 'border-l border-(--gm-board-border)': i }" />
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

        <!-- Status and picker popovers: teleported, so the groups' scroll containers do not clip them -->
        <OpsFormModal v-model:open="addForm.open" :title="`Add trip: ${addForm.data.date}`" :saving="addForm.saving" :error="addForm.error" submit-label="Add Trip" @submit="saveTrip">
            <OpsFormField label="Route" required full :error="addError('van_route_id')">
                <USelectMenu v-model="addForm.data.van_route_id" :items="routeItems" value-key="value" class="w-full" />
            </OpsFormField>
            <OpsFormField label="Pick up" required :error="addError('pickup_at')"><UInput v-model="addForm.data.pickup" type="time" class="w-full" /></OpsFormField>
            <OpsFormField label="Return" :error="addError('return_at')"><UInput v-model="addForm.data.back" type="time" class="w-full" /></OpsFormField>
            <OpsFormField label="Remarks" full :error="addError('remarks')"><UInput v-model="addForm.data.remarks" class="w-full" /></OpsFormField>

            <!-- Customers: optional, the public booking form's fields -->
            <div class="space-y-3 border-t border-(--ops-border) pt-4 sm:col-span-2">
                <div class="flex items-center justify-between">
                    <p class="text-xs font-semibold uppercase tracking-wide text-gray-500">Customers</p>
                    <span class="text-xs text-gray-500">{{ addForm.data.passengers.length ? `${addForm.data.passengers.length} passenger${addForm.data.passengers.length === 1 ? '' : 's'}` : 'Optional' }}</span>
                </div>
                <template v-if="addForm.data.passengers.length">
                    <OpsFormField label="Contact No" required full :error="addError('phone')">
                        <UInput v-model="addForm.data.phone" type="tel" inputmode="tel" placeholder="012-345 6789" class="w-full" />
                    </OpsFormField>
                    <div v-for="(p, i) in addForm.data.passengers" :key="i" class="grid grid-cols-1 gap-3 rounded-lg border border-(--ops-border) p-3 sm:grid-cols-[1fr_1fr_auto]">
                        <OpsFormField label="Genting Card No / IC No" required :error="addError(`passengers.${i}.id_no`)"><UInput v-model="p.id_no" class="w-full" @blur="paxLookup.fill(p)" /></OpsFormField>
                        <OpsFormField :label="`Passenger ${i + 1} name (as on IC)`" :required="!paxLookup.known(p)" :error="addError(`passengers.${i}.name`)"><UInput v-model="p.name" class="w-full" /></OpsFormField>
                        <div class="flex items-end"><UButton icon="i-bx-trash" color="error" variant="ghost" :aria-label="`Remove passenger ${i + 1}`" @click="removeTripPax(i)" /></div>
                    </div>
                </template>
                <UButton v-if="addForm.data.passengers.length < 10" icon="i-bx-user-plus" :label="addForm.data.passengers.length ? 'Add passenger' : 'Add customers'" variant="outline" block @click="addTripPax" />
            </div>
        </OpsFormModal>

        <UModal :open="!!pickupView" title="Pick Up Point" :description="pickupView ? `${pickupView.trip_no} · ${pickupView.route_name ?? ''}` : undefined" :ui="{ content: 'max-w-md' }" @update:open="(o) => { if (!o) pickupView = null }">
            <template #body>
                <p class="text-sm">{{ pickupView?.pickup_point_name }}</p>
            </template>
        </UModal>

        <UModal v-model:open="customers.open" :title="`Passengers: ${customers.trip?.trip_no ?? ''}`" :description="customers.trip ? `${customers.trip.route_name ?? ''} · ${customers.trip.service_date} · ${passengerCount} passenger${passengerCount === 1 ? '' : 's'}` : undefined">
            <template #body>
                <!-- Add or edit: the public booking form's fields -->
                <form v-if="paxForm.open" class="space-y-4" @submit.prevent="savePax">
                    <p class="text-sm font-semibold">{{ paxForm.uuid ? `Edit passengers · ${paxForm.reference}` : 'New booking on this trip' }}</p>
                    <UFormField label="Contact No" description="One number for this booking" required :error="paxErr('phone')">
                        <UInput v-model="paxForm.phone" type="tel" inputmode="tel" placeholder="012-345 6789" class="w-full" />
                    </UFormField>
                    <div v-for="(p, i) in paxForm.passengers" :key="i" class="space-y-3 rounded-lg border border-(--ops-border) p-4">
                        <div class="flex items-center justify-between">
                            <h3 class="text-sm font-semibold">Passenger {{ i + 1 }}</h3>
                            <UButton v-if="paxForm.passengers.length > 1" icon="i-bx-trash" color="error" variant="ghost" size="xs" label="Remove" @click="removePax(i)" />
                        </div>
                        <UFormField label="Genting Card No / IC No" description="A saved card fills the name" required :error="paxErr(`passengers.${i}.id_no`)">
                            <UInput v-model="p.id_no" class="w-full" @blur="paxLookup.fill(p)" />
                        </UFormField>
                        <UFormField label="Name" description="The name on the IC" :required="!paxLookup.known(p)" :error="paxErr(`passengers.${i}.name`)">
                            <UInput v-model="p.name" class="w-full" />
                        </UFormField>
                    </div>
                    <UButton v-if="paxForm.passengers.length < 10" icon="i-bx-user-plus" label="Add passenger" variant="outline" block @click="addPax" />
                    <p v-if="paxErr('passengers')" class="text-sm text-error">{{ paxErr('passengers') }}</p>
                    <UAlert v-if="paxForm.error" color="error" variant="soft" :title="paxForm.error" />
                    <div class="flex justify-end gap-2">
                        <UButton label="Back" color="neutral" variant="ghost" :disabled="paxForm.saving" @click="paxForm.open = false" />
                        <UButton type="submit" :label="paxForm.uuid ? 'Save passengers' : 'Add booking'" :loading="paxForm.saving" />
                    </div>
                </form>
                <div v-else-if="customers.loading" class="py-6 text-center text-sm text-gray-500">Loading…</div>
                <UAlert v-else-if="customers.error" color="error" variant="soft" :title="customers.error" />
                <div v-else-if="customerRows.length === 0" class="space-y-3 py-6 text-center text-sm text-gray-500">
                    <p>No bookings on this trip yet.</p>
                    <UButton v-if="canWrite && customers.trip?.status !== 'cancelled'" icon="i-bx-user-plus" label="Add booking" @click="openPaxForm()" />
                </div>
                <div v-else class="space-y-4">
                    <div v-if="canWrite && customers.trip?.status !== 'cancelled'" class="flex justify-end">
                        <UButton icon="i-bx-user-plus" label="Add booking" size="sm" @click="openPaxForm()" />
                    </div>
                    <div v-for="b in customers.rows" :key="b.reference">
                        <div class="mb-1 flex items-center justify-between gap-2">
                            <p class="text-sm font-semibold">{{ b.guest_name || '-' }} <span class="font-normal text-gray-500">· {{ b.reference }} · {{ b.guest_phone || '-' }} · {{ (b.passengers?.length || 1) }} passenger{{ (b.passengers?.length || 1) === 1 ? '' : 's' }}</span></p>
                            <UButton v-if="canWrite" icon="i-bx-edit" label="Edit" size="xs" color="neutral" variant="ghost" @click="openPaxForm(b)" />
                        </div>
                        <table class="min-w-full text-sm">
                            <thead class="text-left text-[11px] uppercase tracking-wider text-gray-500">
                                <tr><th class="w-10 px-3 py-1.5">No</th><th class="px-3 py-1.5">Name</th><th class="px-3 py-1.5">Genting Card / IC</th></tr>
                            </thead>
                            <tbody class="divide-y divide-(--ops-border)">
                                <tr v-for="p in customerRows.filter((r) => r.b.reference === b.reference)" :key="`${b.reference}-${p.seq}`">
                                    <td class="px-3 py-1.5 text-gray-500">{{ p.seq }}</td>
                                    <td class="px-3 py-1.5 font-medium">{{ p.name || '-' }}</td>
                                    <td class="px-3 py-1.5">{{ p.id_no || '-' }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </template>
        </UModal>

        <Teleport to="body">
            <template v-if="statusMenu.row">
                <div class="fixed inset-0 z-[100]" @click="statusMenu.row = null" />
                <div class="group fixed z-[101] flex w-[260px] -translate-x-1/2 flex-col gap-2 rounded-lg bg-(--gm-board-popover) p-5 shadow-[0_8px_24px_var(--gm-board-shadow)]" v-popover-fit="{ top: statusMenu.y, anchor: statusMenu.anchor }" :style="{ left: `${statusMenu.x}px`, top: `${statusMenu.y}px` }">
                    <div class="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-(--gm-board-popover) group-data-[above]:top-auto group-data-[above]:-bottom-1.5" />
                    <button
                        v-for="option in VAN_STATUSES"
                        :key="option.value"
                        type="button"
                        class="relative min-h-8 rounded-sm px-3 py-1 text-[14px] font-medium transition hover:brightness-110"
                        :style="statusStyle(option.value)"
                        @click="setStatus(option.value)"
                    >
                        {{ option.label }}
                    </button>
                </div>
            </template>

            <template v-if="pickerMenu.row">
                <div class="fixed inset-0 z-[100]" @click="pickerMenu.row = null" />
                <div class="group fixed z-[101] flex w-[280px] -translate-x-1/2 flex-col gap-2 rounded-lg bg-(--gm-board-popover) p-3 shadow-[0_8px_24px_var(--gm-board-shadow)]" v-popover-fit="{ top: pickerMenu.y, anchor: pickerMenu.anchor }" :style="{ left: `${pickerMenu.x}px`, top: `${pickerMenu.y}px` }">
                    <div class="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-(--gm-board-popover) group-data-[above]:top-auto group-data-[above]:-bottom-1.5" />
                    <template v-if="pickerMenu.key === 'driverName'">
                        <!-- On the trip now: one van, or limos with their legs -->
                        <div v-if="pickerMenu.row.drivers?.length" class="flex flex-col gap-1 border-b border-(--gm-board-border-strong) pb-2">
                            <div v-for="d in pickerMenu.row.drivers" :key="d.assignment_id" class="flex items-center gap-2 text-[13px]">
                                <span class="min-w-0 flex-1 truncate">{{ d.name ?? '?' }} <span class="text-[11px] text-(--gm-board-text-sub)">{{ d.vehicle_plate }} · {{ d.is_van ? 'Van' : 'Limo' }}{{ d.is_van ? '' : ` · ${VAN_LEGS.find((l) => l.value === d.leg)?.label}` }}</span></span>
                                <button type="button" class="flex size-6 shrink-0 items-center justify-center rounded text-(--gm-board-placeholder) hover:bg-(--gm-board-chip) hover:text-white" :aria-label="`Take ${d.name} off`" @click="removeDriver(pickerMenu.row, d.assignment_id, d.name)">
                                    <UIcon name="i-bx-x" class="size-4" />
                                </button>
                            </div>
                            <p v-if="limoCover(pickerMenu.row)" class="text-[11px] text-(--gm-board-text-sub)">{{ limoCover(pickerMenu.row) }}</p>
                        </div>
                        <div class="flex flex-col gap-1">
                            <span class="text-[11px] text-(--gm-board-text-sub)">A van replaces the drivers above. Limos ({{ LIMO_PAX }} pax each) are added on:</span>
                            <div class="flex gap-1">
                                <button
                                    v-for="l in VAN_LEGS"
                                    :key="l.value"
                                    type="button"
                                    class="h-7 flex-1 rounded-sm text-[12px] font-medium transition"
                                    :class="limoLeg === l.value ? 'bg-(--gm-action) text-white' : 'bg-(--gm-board-chip) text-(--gm-board-text-soft) hover:bg-(--gm-board-chip-hover)'"
                                    @click="limoLeg = l.value"
                                >
                                    {{ l.label }}
                                </button>
                            </div>
                        </div>
                    </template>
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
                            class="flex min-h-8 items-center justify-between gap-2 rounded-sm bg-(--gm-board-chip) px-3 py-1 text-[14px] font-medium text-white transition hover:bg-(--gm-board-chip-hover)"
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
/* Dark-friendly native time picker, as the limo board: the clock button is black by default. */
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
