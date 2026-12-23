// Leaflet with OpenStreetMap tiles needs no API key; it is loaded from the CDN only when a map is opened, like v2
// loaded Google Maps. TODO: move to the npm package once it is added to apps/fleet.
const LEAFLET_VERSION = '1.9.4'
const LEAFLET_CSS = { href: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`, integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=' }
const LEAFLET_JS = { src: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`, integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=' }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Leaflet = any
let loading: Promise<Leaflet> | null = null
export function loadLeaflet(): Promise<Leaflet> {
    const w = window as unknown as { L?: Leaflet }
    if (w.L) return Promise.resolve(w.L)
    loading ??= new Promise((resolve, reject) => {
        const css = document.createElement('link')
        Object.assign(css, { rel: 'stylesheet', href: LEAFLET_CSS.href, integrity: LEAFLET_CSS.integrity, crossOrigin: '' })
        document.head.appendChild(css)
        const js = document.createElement('script')
        Object.assign(js, { src: LEAFLET_JS.src, integrity: LEAFLET_JS.integrity, crossOrigin: '', async: true })
        js.onload = () => resolve(w.L)
        js.onerror = () => {
            loading = null
            reject(new Error('The map could not be loaded.'))
        }
        document.head.appendChild(js)
    })
    return loading
}
