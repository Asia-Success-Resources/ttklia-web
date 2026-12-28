// Which part of a vehicle's footprint is shown (user, 28 Dec 2026: "allow filter in vehicle for between trips and
// online"): everything, the road driven on its trips, or the road driven with no trip (online, as on Driver footprint).
export type FootprintView = 'all' | 'trip' | 'online'

export const TRIP_COLOR = '#00a35c'
export const ONLINE_COLOR = '#0073ea'
/** A stretch left out is still on the line, unseen: without it the map would join its two ends with a straight road. */
const HIDDEN = 'transparent'

interface Point { at: string; lat: number; lng: number; trip: boolean }
interface Period { from: string; until: string }

/** The line for the map; a point's colour is that of the road leading to it. Only `period` (a picked trip) when given. */
export function footprintPath(points: Point[], view: FootprintView, period: Period | null = null) {
    const [start, end] = period ? [Date.parse(period.from), Date.parse(period.until)] : [-Infinity, Infinity]
    const inside = points.filter((p) => { const at = Date.parse(p.at); return at >= start && at <= end })
    const shown = (p: Point) => view === 'all' || p.trip === (view === 'trip')
    // From where the first shown stretch starts to where the last one ends. The first point has no road leading to it.
    const first = inside.findIndex((p, i) => i > 0 && shown(p))
    const last = inside.findLastIndex((p, i) => i > 0 && shown(p))
    if (first < 0) return view === 'all' ? inside.map((p) => ({ lat: p.lat, lng: p.lng, color: p.trip ? TRIP_COLOR : ONLINE_COLOR })) : []
    return inside.slice(first - 1, last + 1)
        .map((p) => ({ lat: p.lat, lng: p.lng, color: !shown(p) ? HIDDEN : p.trip ? TRIP_COLOR : ONLINE_COLOR }))
}

/** A stop is on a trip when the vehicle came to stand during one. */
export function stopsInView<T extends { from: string }>(stops: T[], trips: Period[], view: FootprintView): T[] {
    if (view === 'all') return stops
    const onTrip = (s: T) => trips.some((t) => Date.parse(s.from) >= Date.parse(t.from) && Date.parse(s.from) <= Date.parse(t.until))
    return stops.filter((s) => onTrip(s) === (view === 'trip'))
}
