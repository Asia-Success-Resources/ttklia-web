// Which part of a vehicle's footprint is shown (user, 28 Dec 2026: "allow filter in vehicle for between trips and
// online"): everything, the road driven on its trips, the road driven with no trip (online), or one use of the latter.
// Colours (user, 28 Dec 2026): green on a trip, blue going to pick up, light blue on the return, yellow for a workshop, red for misuse. The API
// decides the use (VehicleFootprint::uses).
export type FootprintUse = 'trip' | 'pickup' | 'return' | 'workshop' | 'misuse'
export type FootprintView = 'all' | 'online' | FootprintUse

export const FOOTPRINT_USES: { use: FootprintUse; label: string; color: string; hint?: string }[] = [
    { use: 'trip', label: 'On trip', color: '#00a35c' },
    { use: 'pickup', label: 'Going to pick up', color: '#0073ea' },
    { use: 'return', label: 'Return', color: '#38bdf8', hint: '(back from a trip)' },
    { use: 'workshop', label: 'Workshop', color: '#facc15' },
    { use: 'misuse', label: 'Misuse', color: '#dc2626', hint: '(or its booking has no car on it)' },
]
const COLORS = Object.fromEntries(FOOTPRINT_USES.map((u) => [u.use, u.color])) as Record<FootprintUse, string>
/** A stretch left out is still on the line, unseen: without it the map would join its two ends with a straight road. */
const HIDDEN = 'transparent'

interface Point { at: string; lat: number; lng: number; use: FootprintUse }
interface Period { from: string; until: string }

export const useInView = (use: FootprintUse, view: FootprintView) => view === 'all' || (view === 'online' ? use !== 'trip' : use === view)

/** The line for the map; a point's colour is that of the road leading to it. Only `period` (a picked trip) when given. */
export function footprintPath(points: Point[], view: FootprintView, period: Period | null = null) {
    const [start, end] = period ? [Date.parse(period.from), Date.parse(period.until)] : [-Infinity, Infinity]
    const inside = points.filter((p) => { const at = Date.parse(p.at); return at >= start && at <= end })
    const shown = (p: Point) => useInView(p.use, view)
    // From where the first shown stretch starts to where the last one ends. The first point has no road leading to it.
    const first = inside.findIndex((p, i) => i > 0 && shown(p))
    const last = inside.findLastIndex((p, i) => i > 0 && shown(p))
    if (first < 0) return view === 'all' ? inside.map((p) => ({ lat: p.lat, lng: p.lng, color: COLORS[p.use] })) : []
    return inside.slice(first - 1, last + 1)
        .map((p) => ({ lat: p.lat, lng: p.lng, color: shown(p) ? COLORS[p.use] : HIDDEN }))
}
