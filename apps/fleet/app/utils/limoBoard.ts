// Limo board (fleet /limo): the same table layout as fleet-management's limousine bookings board,
// on the v2 data model (`fleet_bookings` and `fleet_assignments`, doc 03 and doc 19).

/** One row of the board: a limo booking with its first assignment's driver and vehicle. */
export interface LimoRow {
    uuid: string
    /** Our booking number. */
    reference: string
    /** Genting's reservation number (RSVN); the board's name column. */
    client_reference: string | null
    status: LimoStatus
    /** Its status from the Limo statuses table (fleet_limo_statuses); null = shown by `status` (shownStatus). */
    limo_status_id: number | null
    limo_status_label: string | null
    limo_status_color: string | null
    /** Waiting Charge: shown in Remarks with the hours, as on the sheet. */
    waiting_minutes: number | null
    /** What the client pays for the wait: the Settings rate per hour, or the amount staff keyed on the booking. */
    waiting_charge_sen: number
    cancellation?: string | null
    /** RFC 3339 UTC (doc 04); shown in Asia/Kuala_Lumpur. */
    pickup_at: string
    from_text: string
    from_zone_name: string | null
    to_text: string | null
    to_zone_name: string | null
    guest_name: string | null
    guest_phone: string | null
    from_zone_id: number | null
    to_zone_id: number | null
    /** The first car on the job (GET /fleet/bookings: first active `fleet_assignments` row). */
    assignment_id: number | null
    driver_id: number | null
    driver_name: string | null
    vehicle_plate: string | null
    flight_no: string | null
    remarks: string | null
    vehicle_class: string
    vehicles_needed: number
    pax_count: number
    total_sen: number
    /** Client changes waiting for staff (`fleet_booking_changes`, status pending). */
    pending_changes: number
}

export type LimoStatus =
    | 'pending_reservation' | 'on_hold' | 'confirmed' | 'assigned' | 'standby'
    | 'in_progress' | 'completed' | 'cancelled' | 'cannot_provide' | 'transferred'

/**
 * Limo statuses are kept by staff on the Limo statuses page (GET /fleet/limo-statuses; user, 3 Dec 2026): a label and
 * a colour, and what picking it does. Colour-only ones keep the booking's status; Standby moves it to standby; the
 * closing ones go through their own actions (reason, charge, who takes the job).
 */
export type LimoStatusAction = 'none' | 'standby' | 'transfer' | 'cannot_provide' | 'cancel_no_charge' | 'cancel_half_charge' | 'cancel_with_charge'
export interface LimoStatusOption {
    id: number
    label: string
    color: string
    action: LimoStatusAction
    sort: number
    /** Bookings using it (the statuses page). */
    bookings?: number
}
export const LIMO_STATUS_ACTIONS: { value: LimoStatusAction; label: string; closing: boolean }[] = [
    { value: 'none', label: 'Colour only', closing: false },
    { value: 'standby', label: 'Standby (moves the booking to standby)', closing: false },
    { value: 'transfer', label: 'Transfer (asks who takes the job)', closing: true },
    { value: 'cannot_provide', label: 'Cannot provide (asks the reason)', closing: true },
    { value: 'cancel_no_charge', label: 'Cancel, no charge', closing: true },
    { value: 'cancel_half_charge', label: 'Cancel, 50% charge', closing: true },
    { value: 'cancel_with_charge', label: 'Cancel, full charge', closing: true },
]

/**
 * The trip's own progress (the workflow reads `status`, so these stay in code), and how a booking with no status
 * colour shows. `offered`: in the status picker.
 */
export const TRIP_STATUSES: { value: LimoStatus; label: string; color: string; offered: boolean }[] = [
    { value: 'confirmed', label: 'Confirmed', color: '#579bfc', offered: true },
    { value: 'assigned', label: 'Assigned', color: '#66ccff', offered: true },
    { value: 'in_progress', label: 'In progress', color: '#0073ea', offered: true },
    { value: 'completed', label: 'Completed', color: '#00c875', offered: true },
    // Older bookings only.
    { value: 'pending_reservation', label: 'Pending RSVN', color: '#4a86e8', offered: false },
    { value: 'on_hold', label: 'On hold', color: '#784bd1', offered: false },
    { value: 'standby', label: 'Standby', color: '#ff9900', offered: false },
    { value: 'cancelled', label: 'Cancelled', color: '#ff0000', offered: false },
    { value: 'cannot_provide', label: 'Cannot provide', color: '#ff00ff', offered: false },
    { value: 'transferred', label: 'Transferred', color: '#93c47d', offered: false },
]
export const OFFERED_TRIP_STATUSES = TRIP_STATUSES.filter((s) => s.offered)

/** What a row shows: its status colour, else its trip status. `key` tells two apart (s12 = table status 12). */
export function shownStatus(row: { status: string; limo_status_id?: number | null; limo_status_label?: string | null; limo_status_color?: string | null }) {
    if (row.limo_status_id && row.limo_status_label) {
        return { key: `s${row.limo_status_id}`, label: row.limo_status_label, color: row.limo_status_color ?? UNSET_STATUS_COLOR }
    }
    const trip = TRIP_STATUSES.find((t) => t.value === row.status)
    return { key: row.status, label: trip?.label ?? row.status.replace(/_/g, ' '), color: trip?.color ?? UNSET_STATUS_COLOR }
}
export type ShownStatus = ReturnType<typeof shownStatus>

/** "WC 2 h" / "WC 30 min", as the sheet notes it in Remarks. */
export function waitingText(minutes: number | null | undefined): string | null {
    if (!minutes) return null
    return minutes % 60 === 0 ? `WC ${minutes / 60} h` : minutes > 60 ? `WC ${Math.floor(minutes / 60)} h ${minutes % 60} min` : `WC ${minutes} min`
}
/** "WC 2 h · RM 160.00": the wait with its charge, when there is one. */
export function waitingRemark(minutes: number | null | undefined, chargeSen: number | null | undefined): string | null {
    const text = waitingText(minutes)
    return text && chargeSen ? `${text} · RM ${(chargeSen / 100).toFixed(2)}` : text
}
export const WAITING_COLOR = '#ffff00'

export const UNSET_STATUS_COLOR = '#797e93'

/** Black or white text, whichever has the higher WCAG contrast against the fill (as fleet-management). */
export function statusTextColor(bg: string): string {
    const hex = bg.replace('#', '')
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
    const channels = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    if (channels.some(Number.isNaN)) return '#ffffff'
    const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
    return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff'
}

export type LimoColumnType = 'status' | 'time' | 'picker' | 'readonly' | 'text'
export type LimoColumnKey =
    | 'status' | 'time' | 'pickupZone' | 'dropoffZone' | 'passengerName' | 'passengerPhone'
    | 'driverName' | 'vehicleNumber' | 'flightNo' | 'remarks'

/** fleet-management's columns and widths, in the same order. */
export const LIMO_COLUMNS: { key: LimoColumnKey; label: string; width: number; type: LimoColumnType; info?: boolean }[] = [
    { key: 'status', label: 'Status', width: 220, type: 'status', info: true },
    { key: 'time', label: 'Time', width: 150, type: 'time' },
    { key: 'pickupZone', label: 'Pickup Zone', width: 200, type: 'picker' },
    { key: 'dropoffZone', label: 'Dropoff Zone', width: 200, type: 'picker' },
    { key: 'passengerName', label: 'Passenger Name', width: 200, type: 'text' },
    { key: 'passengerPhone', label: 'Passenger Phone No', width: 200, type: 'readonly' },
    { key: 'driverName', label: 'Driver Name', width: 180, type: 'picker' },
    { key: 'vehicleNumber', label: 'Vehicle Number', width: 160, type: 'readonly' },
    { key: 'flightNo', label: 'Flight No', width: 130, type: 'text' },
    { key: 'remarks', label: 'Remarks', width: 240, type: 'text' },
]
export const NAME_WIDTH = 290
export const CHECKBOX_WIDTH = 40

/** What each column shows for a row. */
export function cellValue(row: LimoRow, key: LimoColumnKey): string {
    switch (key) {
        case 'time': return pickupTime(row.pickup_at)
        case 'pickupZone': return row.from_zone_name ?? row.from_text ?? ''
        case 'dropoffZone': return row.to_zone_name ?? row.to_text ?? ''
        case 'passengerName': return row.guest_name ?? ''
        case 'passengerPhone': return row.guest_phone ?? ''
        case 'driverName': return row.driver_name ?? ''
        case 'vehicleNumber': return row.vehicle_plate ?? ''
        case 'flightNo': return row.flight_no ?? ''
        case 'remarks': return row.remarks ?? ''
        default: return ''
    }
}

/** Group colours, in fleet-management's order. */
export const GROUP_COLOURS = ['#ff642e', '#579bfc', '#00c875', '#784bd1', '#fdab3d', '#e2445c', '#66ccff', '#037f4c']

const TIME_ZONE = 'Asia/Kuala_Lumpur' // doc 04: times are UTC, clients show Kuala Lumpur time

/** yyyy-mm-dd of a pickup in Kuala Lumpur time: what date groups sort on. */
export function pickupDate(iso: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

export function pickupTime(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}

/** "Wednesday, 23 Sep 2026", as fleet-management's group titles. */
export function groupTitle(ymd: string): string {
    const [y, m, d] = ymd.split('-').map(Number) as [number, number, number]
    return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d))
}

export function todayYmd(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export function ymd(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
