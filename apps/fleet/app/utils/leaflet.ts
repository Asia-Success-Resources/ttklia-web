// Leaflet with OpenStreetMap tiles needs no API key. Its code and CSS ship with the app (no CDN that a blocker or an
// office network can refuse) and load only when a map is opened.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Leaflet = any
export async function loadLeaflet(): Promise<Leaflet> {
    const [leaflet] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
    return leaflet.default ?? leaflet
}
