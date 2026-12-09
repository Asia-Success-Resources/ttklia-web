// Van board (fleet /van/trips): the limo board's table design (components/LimoBoard.vue) with the columns of
// fleet-management's van trips board, which follow the GGM daily trip sheet (doc 19, "Van trips"), on `van_trips`.
// Shared helpers (dates, colours, status text colour) come from utils/limoBoard.ts.

import { pickupTime } from './limoBoard'

/**
 * One row of the board: a van trip with its route and its first assignment's driver and vehicle.
 */
export interface VanRow {
    id: number
    trip_no: string
    /** yyyy-mm-dd: what date groups sort on. */
    service_date: string
    status: VanStatus
    /** RFC 3339 UTC (doc 04); shown in Asia/Kuala_Lumpur. */
    pickup_at: string
    return_at: string | null
    /** `van_routes.name`: the area as staff say it (KEPONG, CHERAS). */
    route_name: string | null
    /** The route's agreed pickup point (`van_routes.pickup_poi_id`). */
    pickup_point_name: string | null
    /** Every car on the trip: one van, or limos when no van is free (each with its leg). */
    drivers?: VanDriver[]
    /** All the trip's drivers, phones and plates, comma separated; the phone comes from the driver record (doc 19). */
    driver_name: string | null
    driver_phone: string | null
    vehicle_plate: string | null
    pax_count: number | null
    remarks: string | null
    van_route_id: number
    driver_id: number | null
    /** Active `fleet_assignments` on the trip, released when another driver is picked. */
    assignment_ids: number[]
    fuel_limit_sen: number | null
    price_sen: number
    /** Bookings through the public form (fleet.ttklia.com/book), one per booking: "Name (Genting card / IC no)". */
    customers?: string[]
    /** Van seat bookings on the trip (Van > Bookings). */
    bookings_count?: number
    /** Passengers the cars take: 14 with a van, 5 per limo; null with no car yet. */
    capacity?: number | null
}

/** Which way a car drives on a van trip: a van is always both; limos may split the way up and the way back. */
export type VanLeg = 'both' | 'outbound' | 'return'
export const VAN_LEGS: { value: VanLeg; label: string; short: string }[] = [
    { value: 'both', label: 'Both ways', short: '' },
    { value: 'outbound', label: 'To Genting', short: 'to GH' },
    { value: 'return', label: 'Return', short: 'return' },
]
/** Passengers one limo takes when a trip goes by limo (no van free; user, 9 Dec 2026: 5 per car). */
export const LIMO_PAX = 5
/** Passengers one van takes (user, 9 Dec 2026). */
export const VAN_PAX = 14

export interface VanDriver {
    assignment_id: number
    driver_id: number | null
    name: string | null
    phone: string | null
    vehicle_plate: string | null
    is_van: boolean
    leg: VanLeg
}

/** The Driver Name cell: each driver, with the leg when a limo drives only one way. */
export function vanDriversLabel(row: VanRow): string {
    if (!row.drivers?.length) return row.driver_name ?? ''
    return row.drivers.map((d) => {
        const short = VAN_LEGS.find((l) => l.value === d.leg)?.short
        return `${d.name ?? '?'}${short ? ` (${short})` : ''}`
    }).join(', ')
}

/** Limos a trip needs on each way at LIMO_PAX passengers each (at least one). */
export function limosNeeded(row: VanRow): number {
    return Math.max(1, Math.ceil((row.pax_count ?? 0) / LIMO_PAX))
}

export type VanStatus = 'planned' | 'assigned' | 'departed' | 'at_destination' | 'returned' | 'completed' | 'cancelled'

/** `van_trips.status`, in the order the picker shows them, in the limo board's palette. */
export const VAN_STATUSES: { value: VanStatus; label: string; color: string }[] = [
    { value: 'planned', label: 'Planned', color: '#fdab3d' },
    { value: 'assigned', label: 'Assigned', color: '#66ccff' },
    { value: 'departed', label: 'Departed', color: '#0073ea' },
    { value: 'at_destination', label: 'At destination', color: '#784bd1' },
    { value: 'returned', label: 'Returned', color: '#579bfc' },
    { value: 'completed', label: 'Completed', color: '#00c875' },
    { value: 'cancelled', label: 'Cancelled', color: '#e2445c' },
]

export function vanStatus(value: string | null | undefined) {
    return VAN_STATUSES.find((s) => s.value === value)
}

export type VanColumnType = 'status' | 'time' | 'picker' | 'readonly' | 'text' | 'number'
export type VanColumnKey =
    | 'status' | 'hpNo' | 'driverName' | 'vehicleNumber' | 'pickupTime' | 'returnTime'
    | 'route' | 'pickupPoint' | 'remarks' | 'pax' | 'customers'

/**
 * The GGM sheet's columns in fleet-management's order and widths, with the limo board's Status first.
 * `group` puts a small heading over the label (Time: Pick Up, Return), as fleet-management's van board.
 */
export const VAN_COLUMNS: { key: VanColumnKey; label: string; width: number; type: VanColumnType; group?: string; info?: boolean }[] = [
    { key: 'status', label: 'Status', width: 220, type: 'status', info: true },
    { key: 'customers', label: 'Customer', width: 220, type: 'readonly' },
    { key: 'pickupPoint', label: 'Pick Up Point', width: 240, type: 'readonly' },
    { key: 'hpNo', label: 'Driver Phone', width: 160, type: 'readonly' },
    { key: 'driverName', label: 'Driver Name', width: 200, type: 'picker' },
    { key: 'vehicleNumber', label: 'Vehicle Number', width: 160, type: 'readonly' },
    { key: 'pickupTime', label: 'Pick Up', width: 140, type: 'time', group: 'Time' },
    { key: 'returnTime', label: 'Return', width: 140, type: 'time', group: 'Time' },
    { key: 'route', label: 'Route', width: 160, type: 'picker' },
    { key: 'remarks', label: 'Remarks', width: 240, type: 'text' },
    { key: 'pax', label: 'Pax', width: 90, type: 'number' },
]
/** The frozen trip number column ("No" on the GGM sheet). */
export const VAN_NAME_WIDTH = 120

/** What each column shows for a row. */
export function vanCellValue(row: VanRow, key: VanColumnKey): string {
    switch (key) {
        case 'hpNo': return row.driver_phone ?? ''
        case 'driverName': return vanDriversLabel(row)
        case 'vehicleNumber': return row.vehicle_plate ?? ''
        case 'pickupTime': return pickupTime(row.pickup_at)
        case 'returnTime': return row.return_at ? pickupTime(row.return_at) : ''
        case 'route': return row.route_name ?? ''
        case 'pickupPoint': return row.pickup_point_name ?? ''
        case 'remarks': return row.remarks ?? ''
        case 'pax': return row.pax_count === null ? '' : String(row.pax_count)
        case 'customers': return vanCustomers(row).map((c) => c.name).join(', ')
        default: return ''
    }
}

/** The online-form bookings on a trip, split from the API's "Name (Genting card / IC no)" (the ID is optional). */
export function vanCustomers(row: VanRow): { name: string; idNo: string }[] {
    return (row.customers ?? []).map((c) => {
        const m = c.match(/^(.*) \(([^()]+)\)$/)
        return m ? { name: m[1]!.trim(), idNo: m[2]!.trim() } : { name: c.trim(), idNo: '' }
    })
}
