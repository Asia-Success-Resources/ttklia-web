// The Live page (GET /ops/w/{workspace}/ride/live, RideLiveController): drivers with their last position and status,
// and the orders under way, from the old Teeko system (source teeko_v2) and v3.

export type LiveSource = 'teeko_v2' | 'v3'
export type DriverStatus = 'online' | 'busy' | 'offline'
export type OrderPhase = 'searching' | 'pending' | 'accepted' | 'to_pickup' | 'arrived' | 'on_trip'

export interface LiveDriver {
    key: string
    source: LiveSource
    legacy_id: number | null
    driver_id: number | null
    name: string
    driver_no: string | null
    phone: string | null
    plate_no: string | null
    status: DriverStatus
    status_at: string | null
    lat: number
    lng: number
    heading: number | null
    speed_kmh: number | null
    located_at: string | null
    order_key: string | null
}

export interface LiveOrder {
    key: string
    source: LiveSource
    reference: string
    request_uuid: string | null
    service: string
    phase: OrderPhase
    status: string
    status_label: string
    rider_name: string | null
    rider_phone: string | null
    pickup: string | null
    pickup_lat: number | null
    pickup_lng: number | null
    dropoff: string | null
    dropoff_lat: number | null
    dropoff_lng: number | null
    fare_sen: number | null
    payment_method: string | null
    driver_key: string | null
    driver_name: string | null
    plate_no: string | null
    requested_at: string | null
    accepted_at: string | null
    arrived_at: string | null
    picked_up_at: string | null
}

export interface LiveData {
    generated_at: string
    legacy: { ok: boolean; error: string | null }
    drivers: LiveDriver[]
    orders: LiveOrder[]
}

export const DRIVER_STATUS: Record<DriverStatus, { label: string; color: string; badge: 'success' | 'warning' | 'neutral' }> = {
    online: { label: 'Online', color: '#16a34a', badge: 'success' },
    busy: { label: 'Busy', color: '#f59e0b', badge: 'warning' },
    offline: { label: 'Offline', color: '#9ca3af', badge: 'neutral' },
}

/** Order phases in the order a ride goes through them, with a badge colour. */
export const ORDER_PHASES: Record<OrderPhase, { label: string; badge: 'info' | 'neutral' | 'primary' | 'warning' | 'success' }> = {
    searching: { label: 'Finding driver', badge: 'info' },
    pending: { label: 'Pending', badge: 'neutral' },
    accepted: { label: 'Accepted', badge: 'primary' },
    to_pickup: { label: 'To pickup', badge: 'warning' },
    arrived: { label: 'Arrived', badge: 'warning' },
    on_trip: { label: 'On trip', badge: 'success' },
}

export const SOURCE_LABEL: Record<LiveSource, string> = { teeko_v2: 'Old Teeko', v3: 'v3' }
