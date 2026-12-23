/** One position of a vehicle's track (GET /fleet/tracking/{vehicle}). */
export interface TrackPoint {
    at: string
    lat: number
    lng: number
    speed_kmh: number | null
}

/** Moves shorter than this are GPS drift of a parked vehicle, not driving. */
const DRIFT_KM = 0.03
/** A jump faster than this is a wrong GPS fix. */
const MAX_KMH = 200

/** Straight-line kilometres between two positions (haversine). */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const rad = Math.PI / 180
    const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
        + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Kilometres along a track, oldest position first. Positions come about once a minute, so bends make it a little short. */
export function trackKm(points: TrackPoint[]): number {
    let km = 0
    let last = points[0]
    for (const p of points.slice(1)) {
        const step = kmBetween(last!, p)
        const hours = (new Date(p.at).getTime() - new Date(last!.at).getTime()) / 3_600_000
        if (step < DRIFT_KM || hours <= 0 || step / hours > MAX_KMH) continue
        km += step
        last = p
    }
    return km
}
