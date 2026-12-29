/**
 * Staff apps: every page needs a signed-in user (useAuth, as fleet-management). No token, or one
 * the API rejects, goes to the login: this app's /login, or the single login at NUXT_PUBLIC_AUTH_URL
 * when set (doc 16, "Login"). Then `/me` is loaded for the workspace, and a location the user has no
 * role in shows "not found" (doc 16: "An unknown location shows 'not found', never a default").
 *
 * The workspace is the first part of the path: taxi as a route param (/{location}/…); in an app with
 * `savedLocationType` (bus) as the router's base (bus.ttklia.com/lalaport/…, apps/bus router.options.ts; `/klia` is
 * klia2, utils/locationPath.ts). For bus:
 * - a location the user holds no role in shows "not found";
 * - the one in the address is remembered in a cookie (useSavedLocation), as the last one used;
 * - with none in the address (bus.ttklia.com/, old /bookings links, old `?location=klia2` links): the asked one, else
 *   the remembered one, else the user's only one, else /choose-location; then the same page under that location;
 * - an old address with the slug (/klia2/…) moves to its path name (/klia/…).
 */
export default defineNuxtRouteMiddleware(async (to) => {
    if (import.meta.server) return
    // Bus: Nuxt reads the first address without the router's base (the location, apps/bus router.options.ts), so
    // bus.ttklia.com/lalaport/bookings comes in as /lalaport/bookings and would show as /lalaport/lalaport/bookings.
    // Drop the repeated location.
    const base = useRouter().options.history.base.replace(/^\/+|\/+$/g, '')
    if (base && (to.path === `/${base}` || to.path.startsWith(`/${base}/`))) {
        return navigateTo({ path: to.path.slice(base.length + 1) || '/', query: to.query, hash: to.hash }, { replace: true })
    }
    if (to.path === '/login') return
    // Pages open to everyone (definePageMeta({ public: true })), such as the fleet app's /book form.
    if (to.meta.public === true) return
    // The single login (apps/auth) is where signed-out users are sent: it never asks for a sign-in itself.
    if (useRuntimeConfig().public.app === 'auth') return

    const { me, loaded } = useMe()
    const { token, setToken, getToken, loginLocation } = useAuth()
    const { config } = useOpsShell()
    const savedType = config.savedLocationType ?? null
    const { saved } = useSavedLocation()

    // Bus: the location is the router's base (useWorkspace reads it). Taxi: the route param.
    const location = savedType ? useWorkspace().slug.value : ((to.params as Record<string, string | undefined>).location ?? null)
    // Single-workspace apps (fleet, ride, admin) have no location in the address: /me is asked for their own
    // workspace, so it returns the abilities of roles held there (a Fleet Manager's role is on `fleet`; asked without
    // one, only global roles counted and the menu was empty). Not a location: no "not found" check for it.
    const appWorkspace = savedType ? null : (APP_WORKSPACE[String(useRuntimeConfig().public.app ?? '')] ?? null)

    // Check the token against the API on the first page, after a sign-in, or when the cookie is gone.
    if (!loaded.value || !me.value || !token.value) {
        let valid: string | null
        try {
            valid = await getToken({ workspace: location ?? appWorkspace, redirect: false })
        } catch {
            return abortNavigation(createError({
                statusCode: 503,
                message: 'The system cannot be reached right now. You are still signed in. Try again in a moment.',
                fatal: true,
            }))
        }
        if (!valid) {
            const target = loginLocation(to.fullPath, location)
            return navigateTo(target.url, { external: target.external })
        }
    } else {
        // Already checked this visit: just slide the 24-hour window forward.
        setToken(token.value)
    }

    if (savedType) {
        const mine = (me.value?.workspaces ?? []).filter((w) => w.type === savedType)
        const holds = (slug: string | null | undefined) => !!slug && mine.some((w) => w.slug === slug)
        // The same page under a location: a full load, so the router's base, /me and every list are read for it.
        const under = (slug: string, path: string) => navigateTo(`/${locationPathOf(slug)}${path === '/' ? '/' : path}`, { external: true })

        if (location) {
            if (!holds(location)) return abortNavigation(createError({ statusCode: 404, statusMessage: 'Location not found' }))
            const base = useRouter().options.history.base.replace(/^\/+|\/+$/g, '')
            if (base !== locationPathOf(location)) return navigateTo(`/${locationPathOf(location)}${to.fullPath}`, { external: true, replace: true })
            saved.value = location
            return
        }

        // No location in the address.
        const asked = typeof to.query.location === 'string' && to.query.location !== '' ? to.query.location : null
        if (asked) {
            if (!holds(asked)) return abortNavigation(createError({ statusCode: 404, statusMessage: 'Location not found' }))
            const { location: _dropped, ...query } = to.query
            return under(asked, useRouter().resolve({ path: to.path, query, hash: to.hash }).fullPath)
        }
        const pick = holds(saved.value) ? saved.value! : mine.length === 1 ? mine[0]!.slug : null
        if (pick) return under(pick, to.path === '/choose-location' ? '/' : to.fullPath)
        if (to.path === '/choose-location') return
        return navigateTo({ path: '/choose-location', query: { redirect: to.fullPath } })
    }

    if (location && !me.value?.workspaces.some((w) => w.slug === location)) {
        return abortNavigation(createError({ statusCode: 404, statusMessage: 'Location not found' }))
    }
})
