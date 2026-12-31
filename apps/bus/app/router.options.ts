import type { RouterConfig } from '@nuxt/schema'
import { createWebHistory } from 'vue-router'

// bus.ttklia.com/{location}/… (user, 16 Dec 2026: bus.ttklia.com/lalaport, bus.ttklia.com/klia; layers/base
// utils/locationPath.ts). The location is the router's base, so every page and link stays written without it
// ('/bookings') and opens at the location in the address bar. The first part of the path is the location unless it
// is one of the app's own pages; with none (bus.ttklia.com/, old /bookings links) the ops-auth middleware picks the
// location and reloads the page under it.

// The first part of every page's path, from the page files (this app's and the ops-shell layer's).
const pageFiles = Object.keys(import.meta.glob(['./pages/**/*.vue', '../../../layers/ops-shell/app/pages/**/*.vue']))
const PAGES = new Set(pageFiles.map((file) => file.split('/pages/')[1]!.split('/')[0]!.replace(/\.vue$/, '')))

// display.ttklia.com/{terminal} (user, 31 Dec 2026): the PIDS board alone, on its own host. The same page as
// bus.ttklia.com/pids/{code}, at the top of the address; no staff page opens there.
const onDisplayHost = () => import.meta.client && window.location.hostname.startsWith('display.')

/** `/lalaport` when the address starts with a location, else ''. */
export function busLocationBase(pathname: string): string {
    const first = pathname.split('/').filter(Boolean)[0]
    if (!first || PAGES.has(first) || first.startsWith('_') || !/^[a-z0-9-]+$/i.test(first)) return ''
    return `/${first}`
}

export default <RouterConfig>{
    history: (base) => (import.meta.client ? createWebHistory(`${(base ?? '/').replace(/\/+$/, '')}${onDisplayHost() ? '' : busLocationBase(window.location.pathname)}`) : undefined),
    routes: (routes) => {
        if (!onDisplayHost()) return routes
        const board = routes.find((r) => r.path.startsWith('/pids/'))
        return board ? [{ ...board, path: '/:code?' }] : routes
    },
}
