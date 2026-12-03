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
    /** The daily trip sheet colour; null = shown by `status` (boardStatus). */
    sheet_status: SheetStatus | null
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

/** The daily trip sheet's colour legend (DAILY TRIP SYSTEM, A1:A11 of each day; user, 3 Dec 2026). */
export type SheetStatus =
    | 'pending_rsvn' | 'rsvn_urgent' | 'booking_ram' | 'key_in_idb' | 'standby' | 'transfer'
    | 'cannot_provide' | 'waiting_charge' | 'cancel_no_charge' | 'cancel_with_charge' | 'cancel_charge'

/** What a row shows: a sheet colour, or (no sheet colour) the trip's own progress. */
export type BoardStatus = SheetStatus | 'confirmed' | 'assigned' | 'in_progress' | 'completed' | 'on_hold'

/**
 * The status picker: the sheet's labels with the sheet's own colours, then the trip's progress. `status` is the
 * booking status each one sets (null = a colour only, the status stays). The closing ones (transfer, cannot
 * provide, cancellations) go through their own actions (reason, charge, who takes the job).
 */
export const LIMO_STATUSES: { value: BoardStatus; label: string; color: string; sheet: boolean; offered?: boolean }[] = [
    { value: 'pending_rsvn', label: 'Pending RSVN', color: '#4a86e8', sheet: true },
    { value: 'rsvn_urgent', label: 'RSVN Required Urgent!!', color: '#6aa84f', sheet: true },
    { value: 'key_in_idb', label: 'Sudah Key In IDB', color: '#e13d81', sheet: true },
    { value: 'booking_ram', label: 'Booking RAM', color: '#9900ff', sheet: true },
    { value: 'standby', label: 'Standby', color: '#ff9900', sheet: true },
    { value: 'confirmed', label: 'Confirmed', color: '#579bfc', sheet: false },
    { value: 'assigned', label: 'Assigned', color: '#66ccff', sheet: false },
    { value: 'in_progress', label: 'In progress', color: '#0073ea', sheet: false },
    { value: 'completed', label: 'Completed', color: '#00c875', sheet: false },
    { value: 'waiting_charge', label: 'Waiting Charge', color: '#ffff00', sheet: true },
    { value: 'transfer', label: 'Transfer', color: '#93c47d', sheet: true },
    { value: 'cannot_provide', label: 'Cannot Provide', color: '#ff00ff', sheet: true },
    { value: 'cancel_no_charge', label: 'Cancelation No Charge', color: '#ff0000', sheet: true },
    { value: 'cancel_with_charge', label: 'Cancelation With Charge (full)', color: '#00ff00', sheet: true },
    // Cancel Charge = 50% of the trip; With Charge = the full trip (user, 3 Dec 2026).
    { value: 'cancel_charge', label: 'Cancel Charge (50%)', color: '#00ffff', sheet: true },
    // Older bookings only; not offered.
    { value: 'on_hold', label: 'On hold', color: '#784bd1', sheet: false, offered: false },
]
export const OFFERED_STATUSES = LIMO_STATUSES.filter((s) => s.offered !== false)

/** The status a booking shows: its sheet colour, else one matching its status. */
export function boardStatus(row: { status: LimoStatus; sheet_status?: SheetStatus | null; cancellation?: string | null }): BoardStatus {
    if (row.sheet_status) return row.sheet_status
    switch (row.status) {
        case 'pending_reservation': return 'pending_rsvn'
        case 'transferred': return 'transfer'
        case 'cancelled': return row.cancellation === 'with_charge' ? 'cancel_with_charge' : row.cancellation === 'half_charge' ? 'cancel_charge' : 'cancel_no_charge'
        default: return row.status
    }
}
export const UNSET_STATUS_COLOR = '#797e93'

export function limoStatus(value: string | null | undefined) {
    return LIMO_STATUSES.find((s) => s.value === value)
}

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
