/** Body and edge colour of a vehicle seen from above, by its state on the tracking page. */
const PAINT: Record<string, [string, string]> = {
    moving: ['#22a315', '#0b4f05'],
    idle: ['#f59e0b', '#7c4a03'],
    stopped: ['#3b82f6', '#1e3a8a'],
    offline: ['#c4c8cf', '#6b7280'],
}
const GLASS = '#1f2937'
type Shape = 'car' | 'limo' | 'van'
/** Body (the front is up), then its windows: a car, a limousine (long and narrow, three side windows), a van (a box). */
const SHAPE: Record<Shape, [string, string]> = {
    car: [
        'M15 6.5Q20 4.5 25 6.5Q28.5 8 28.5 12V30Q28.5 34.5 25 35.5Q20 37 15 35.5Q11.5 34.5 11.5 30V12Q11.5 8 15 6.5Z',
        'M13.5 16Q20 12.5 26.5 16L25 20.5H15ZM15.3 27H24.7L26 31Q20 33 14 31ZM13 18.5 14 21V26L13 28.5ZM27 18.5 26 21V26L27 28.5Z',
    ],
    limo: [
        'M16 1.5Q20 .5 24 1.5Q26.8 2.5 26.8 6V34Q26.8 37.8 24 38.6Q20 39.6 16 38.6Q13.2 37.8 13.2 34V6Q13.2 2.5 16 1.5Z',
        'M14.8 10Q20 7.5 25.2 10L24 13.5H16ZM16.2 31.5H23.8L25 34.5Q20 36 15 34.5ZM14.4 12.5 15.3 14.5V18.5H14.4ZM14.4 19.7H15.3V24.7H14.4ZM14.4 26H15.3V30L14.4 32ZM25.6 12.5 24.7 14.5V18.5H25.6ZM25.6 19.7H24.7V24.7H25.6ZM25.6 26H24.7V30L25.6 32Z',
    ],
    van: [
        'M13 2.5Q20 1 27 2.5Q30 3.5 30 7V36Q30 38.5 27.5 38.5H12.5Q10 38.5 10 36V7Q10 3.5 13 2.5Z',
        'M12 7.5Q20 4.5 28 7.5L26.5 12H13.5ZM14 35H26V37H14ZM11.4 11 12.4 13.5V32H11.4ZM28.6 11 27.6 13.5V32H28.6Z',
    ],
}

const LIGHTS: Record<Shape, string> = {
    car: 'M13.2 8.6 16.4 7.2 16 9.2 13.4 10.4ZM26.8 8.6 23.6 7.2 24 9.2 26.6 10.4Z',
    limo: 'M14.4 3.8 17 2.6 16.6 4.4 14.4 5.6ZM25.6 3.8 23 2.6 23.4 4.4 25.6 5.6Z',
    van: '',
}

/** Vans as a van; the limo service's vehicles (class Limo, and the MPVs: Alphard, Vellfire) as a limousine; else a car. */
export function vehicleShape(type: string, vehicleClass: string): Shape {
    if (type === 'van') return 'van'
    return type === 'mpv' || vehicleClass === 'limo' ? 'limo' : 'car'
}

/**
 * A vehicle seen from above as SVG text, turned to its direction (`heading` in degrees, north is 0; null: not turned).
 * Built only from the values above and numbers, so it is safe to put into the page as HTML.
 */
export function vehicleSvg(shape: Shape, state: string, heading: number | null, size: number) {
    const [fill, edge] = PAINT[state] ?? PAINT.offline!
    const [body, glass] = SHAPE[shape]
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true" style="transform:rotate(${Number(heading ?? 0)}deg)">`
        + `<path d="${body}" fill="${fill}" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="${body}" fill="${fill}" stroke="${edge}" stroke-width="1.3"/>`
        + `<path d="${glass}" fill="${GLASS}"/><path d="${LIGHTS[shape]}" fill="#fde68a"/></svg>`
}
