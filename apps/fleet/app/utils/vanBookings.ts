// Van bookings (fleet /van/bookings; user, 9 Dec 2026): a Genting van seat booking gets its booking ID when it is
// made and waits at its pickup point until staff put it on a trip with a driver (/van/trips); only then does it have
// a trip ID, and the board shows the trip's driver, phone and car. GET /fleet/van-bookings (VanBookingController).

import { pickupTime } from './limoBoard'
import { vanStatus, type VanDriver } from './vanBoard'

export interface VanBookingRow {
    uuid: string
    /** The booking ID (L + yymm + count), given when the booking is made. */
    reference: string
    status: string
    source: string
    service_date: string
    pickup_at: string
    return_at: string | null
    /** The route whose pickup point was booked: what the boards group by. */
    van_route_id: number | null
    route_code: string | null
    route_name: string | null
    pickup_point_name: string | null
    guest_name: string | null
    guest_phone: string | null
    pax_count: number
    passengers: { seq: number; name: string; id_no: string | null; phone: string | null }[]
    remarks: string | null
    /** Set once the booking is on a trip (the trip ID comes with the driver). */
    van_trip_id: number | null
    trip_no: string | null
    trip_status: string | null
    trip_pickup_at: string | null
    trip_return_at: string | null
    drivers: VanDriver[]
    driver_name: string | null
    driver_phone: string | null
    vehicle_plate: string | null
}

/** Made on the public agent form (pages/agent-book.vue): the guest is the agent, with a pax count and no passenger list. */
export const isAgentBooking = (b: { remarks: string | null }) => /\(agent booking form\)\s*$/.test(b.remarks ?? '')

type PassengerLine = { seq: number; name: string; id_no: string | null; phone: string | null }
/**
 * One line per passenger. An agent booking has one per pax, the first with the agent and the rest empty for the names;
 * bookings made before passengers were kept show their guest.
 */
export function passengerLines(b: { passengers?: PassengerLine[]; guest_name: string | null; guest_phone: string | null; pax_count: number; remarks: string | null }): PassengerLine[] {
    if (b.passengers?.length) return b.passengers
    const guest = { seq: 1, name: b.guest_name ?? '', id_no: null, phone: b.guest_phone }
    if (!isAgentBooking(b)) return [guest]
    return Array.from({ length: Math.max(1, b.pax_count) }, (_, i) =>
        i === 0 ? { ...guest, name: `${guest.name} (agent, ${b.pax_count} pax)` } : { seq: i + 1, name: '', id_no: null, phone: null })
}

export const CLOSED_BOOKING = ['cancelled', 'cannot_provide']

/** Waiting for a trip: not on one and not cancelled. */
export const isWaiting = (b: VanBookingRow) => !b.van_trip_id && !CLOSED_BOOKING.includes(b.status)

/**
 * The booking board's status chip: Cancelled, Waiting (no trip yet, or on a `planned` trip with no driver yet: user,
 * 10 Dec 2026), else the trip's status. The trip itself keeps its Planned status.
 */
export function bookingStatus(b: VanBookingRow): { label: string; color: string } {
    if (CLOSED_BOOKING.includes(b.status)) return { label: 'Cancelled', color: '#e2445c' }
    if (!b.van_trip_id || b.trip_status === 'planned') return { label: 'Waiting for trip', color: '#797e93' }
    const s = vanStatus(b.trip_status)
    return { label: s?.label ?? 'On trip', color: s?.color ?? '#66ccff' }
}

/** How a pickup point is keyed when grouping: its route, else the point's text. */
export const pointKey = (routeId: number | null | undefined, name: string | null | undefined) => (routeId ? `r${routeId}` : `t${name ?? ''}`)

export type VanBookingColumnKey =
    | 'status' | 'customer' | 'pickupPoint' | 'tripNo' | 'driverPhone' | 'driverName' | 'vehicleNumber'
    | 'pickupTime' | 'returnTime' | 'route' | 'remarks' | 'pax'

/**
 * The bookings board's columns: the van trips board's (utils/vanBoard.ts VAN_COLUMNS) in its order and widths, as the
 * board looked before bookings came first (user, 10 Dec 2026), with the Trip ID by the driver section, which fills
 * once the booking is on a trip.
 */
export const VAN_BOOKING_COLUMNS: { key: VanBookingColumnKey; label: string; width: number; group?: string; type?: 'status' | 'time' }[] = [
    { key: 'status', label: 'Status', width: 220, type: 'status' },
    { key: 'customer', label: 'Customer', width: 220 },
    { key: 'pickupPoint', label: 'Pick Up Point', width: 240 },
    { key: 'tripNo', label: 'Trip ID', width: 140 },
    { key: 'driverPhone', label: 'Driver Phone', width: 160 },
    { key: 'driverName', label: 'Driver Name', width: 200 },
    { key: 'vehicleNumber', label: 'Vehicle Number', width: 160 },
    { key: 'pickupTime', label: 'Pick Up', width: 140, group: 'Time', type: 'time' },
    { key: 'returnTime', label: 'Return', width: 140, group: 'Time', type: 'time' },
    { key: 'route', label: 'Route', width: 160 },
    { key: 'remarks', label: 'Remarks', width: 240 },
    { key: 'pax', label: 'Pax', width: 90 },
]

export function bookingCellValue(b: VanBookingRow, key: VanBookingColumnKey): string {
    switch (key) {
        case 'status': return bookingStatus(b).label
        case 'customer': return b.passengers.length ? b.passengers.map((p) => p.name).join(', ') : `${b.guest_name ?? ''}${isAgentBooking(b) ? ' (agent)' : ''}`
        case 'pax': return String(b.pax_count)
        case 'pickupPoint': return b.pickup_point_name ?? ''
        // On a trip, the trip's times.
        case 'pickupTime': return pickupTime(b.trip_pickup_at ?? b.pickup_at)
        case 'returnTime': { const r = b.trip_return_at ?? b.return_at; return r ? pickupTime(r) : '' }
        case 'tripNo': return b.trip_no ?? ''
        case 'driverName': return b.drivers.map((d) => d.name ?? '?').join(', ')
        case 'driverPhone': return b.driver_phone ?? ''
        case 'vehicleNumber': return b.vehicle_plate ?? ''
        case 'route': return b.route_name ?? ''
        case 'remarks': return b.remarks ?? ''
        default: return ''
    }
}
