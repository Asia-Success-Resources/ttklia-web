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

export const CLOSED_BOOKING = ['cancelled', 'cannot_provide']

/** Waiting for a trip: not on one and not cancelled. */
export const isWaiting = (b: VanBookingRow) => !b.van_trip_id && !CLOSED_BOOKING.includes(b.status)

/** The booking board's status chip: Cancelled, Waiting (no trip yet), else the trip's status. */
export function bookingStatus(b: VanBookingRow): { label: string; color: string } {
    if (CLOSED_BOOKING.includes(b.status)) return { label: 'Cancelled', color: '#e2445c' }
    if (!b.van_trip_id) return { label: 'Waiting for trip', color: '#797e93' }
    const s = vanStatus(b.trip_status)
    return { label: s?.label ?? 'On trip', color: s?.color ?? '#66ccff' }
}

/** How a pickup point is keyed when grouping: its route, else the point's text. */
export const pointKey = (routeId: number | null | undefined, name: string | null | undefined) => (routeId ? `r${routeId}` : `t${name ?? ''}`)

export type VanBookingColumnKey =
    | 'status' | 'customer' | 'pax' | 'phone' | 'pickupPoint' | 'pickupTime' | 'returnTime' | 'tripNo'
    | 'driverName' | 'driverPhone' | 'vehicleNumber' | 'remarks'

/** The bookings board's columns: the booking, then the trip's driver section, filled once it is on a trip. */
export const VAN_BOOKING_COLUMNS: { key: VanBookingColumnKey; label: string; width: number; group?: string }[] = [
    { key: 'status', label: 'Status', width: 180 },
    { key: 'customer', label: 'Customer', width: 220 },
    { key: 'pax', label: 'Pax', width: 70 },
    { key: 'phone', label: 'Contact No', width: 140 },
    { key: 'pickupPoint', label: 'Pick Up Point', width: 220 },
    { key: 'pickupTime', label: 'Pick Up', width: 100, group: 'Time' },
    { key: 'returnTime', label: 'Return', width: 100, group: 'Time' },
    { key: 'tripNo', label: 'Trip ID', width: 140, group: 'Trip' },
    { key: 'driverName', label: 'Driver Name', width: 200, group: 'Trip' },
    { key: 'driverPhone', label: 'Driver Phone', width: 150, group: 'Trip' },
    { key: 'vehicleNumber', label: 'Vehicle Number', width: 150, group: 'Trip' },
    { key: 'remarks', label: 'Remarks', width: 260 },
]

export function bookingCellValue(b: VanBookingRow, key: VanBookingColumnKey): string {
    switch (key) {
        case 'status': return bookingStatus(b).label
        case 'customer': return b.passengers.length ? b.passengers.map((p) => p.name).join(', ') : (b.guest_name ?? '')
        case 'pax': return String(b.pax_count)
        case 'phone': return b.guest_phone ?? ''
        case 'pickupPoint': return b.pickup_point_name ?? ''
        // On a trip, the trip's times.
        case 'pickupTime': return pickupTime(b.trip_pickup_at ?? b.pickup_at)
        case 'returnTime': { const r = b.trip_return_at ?? b.return_at; return r ? pickupTime(r) : '' }
        case 'tripNo': return b.trip_no ?? ''
        case 'driverName': return b.drivers.map((d) => d.name ?? '?').join(', ')
        case 'driverPhone': return b.driver_phone ?? ''
        case 'vehicleNumber': return b.vehicle_plate ?? ''
        case 'remarks': return b.remarks ?? ''
        default: return ''
    }
}
