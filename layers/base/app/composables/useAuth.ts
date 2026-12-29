/** Name of the cookie that holds the Sanctum token; useApi reads it to send `Authorization: Bearer …`. */
export const AUTH_TOKEN_COOKIE = 'auth_token'

/** The workspace of an app that has only one (its slug in `workspaces`), for the single login's address. */
/** The workspace of each single-workspace app (no location in its address). */
export const APP_WORKSPACE: Record<string, string> = { admin: 'global', fleet: 'fleet', ride: 'ride' }

/**
 * The page to go back to after the single login (user, 18 Dec 2026: "Hide the return section. Don't show on the route"):
 * kept in a short-lived cookie on the shared domain instead of `?return=` in the login address.
 */
export const LOGIN_RETURN_COOKIE = 'login_return'

function cookieDomainPart(): string {
    const domain = useRuntimeConfig().public.authCookieDomain
    return domain ? `; domain=${domain}` : ''
}

/** Keep (or with null, forget) the page to go back to after sign-in, for 15 minutes. */
export function setLoginReturn(address: string | null) {
    if (!import.meta.client) return
    document.cookie = address
        ? `${LOGIN_RETURN_COOKIE}=${encodeURIComponent(address)}; Max-Age=900; path=/; SameSite=Lax${cookieDomainPart()}`
        : `${LOGIN_RETURN_COOKIE}=; Max-Age=0; path=/; SameSite=Lax${cookieDomainPart()}`
}

/** The page kept by setLoginReturn, or null. */
export function loginReturn(): string | null {
    if (!import.meta.client) return null
    const hit = document.cookie.split('; ').find((c) => c.startsWith(`${LOGIN_RETURN_COOKIE}=`))
    if (!hit) return null
    try {
        return decodeURIComponent(hit.slice(LOGIN_RETURN_COOKIE.length + 1)) || null
    } catch {
        return null
    }
}

/** Strictly 24 hours (in seconds), as fleet-management. */
const ONE_DAY = 60 * 60 * 24

/**
 * The one token every composable reads and writes. Separate `useCookie` calls each keep their own
 * ref and do not see each other's writes, so useApi (set up before sign-in) would keep sending no
 * token. The value lives in shared state; writes go through to the cookie.
 */
let hostCookieCleared = false

export function useAuthToken() {
    const domain = useRuntimeConfig().public.authCookieDomain || undefined
    // A token saved before the cookie was shared sits on this host only and would be read ahead of the shared
    // one: drop it once (a cookie set without a domain is removed only by a write without a domain).
    if (domain && import.meta.client && !hostCookieCleared) {
        hostCookieCleared = true
        document.cookie = `${AUTH_TOKEN_COOKIE}=; Max-Age=0; path=/; SameSite=Lax`
    }
    // With a domain (NUXT_PUBLIC_AUTH_COOKIE_DOMAIN) every staff app on it shares the sign-in and the sign-out.
    const cookie = useCookie<string | null>(AUTH_TOKEN_COOKIE, { maxAge: ONE_DAY, sameSite: 'lax', path: '/', domain })
    const state = useState<string | null>('ttklia-auth-token', () => cookie.value ?? null)
    return computed<string | null>({
        get: () => state.value,
        set: (value) => {
            state.value = value
            cookie.value = value
        },
    })
}

/**
 * Sign-in token, ported from fleet-management's composables/useAuth.ts: a Sanctum token in a
 * 24-hour cookie, checked against the API and renewed on every check, so an active user stays
 * signed in and an idle one is sent to the login after a day.
 * Checked with `GET /me` (fleet-management used `GET /user`), which also loads the user and
 * their abilities for the workspace (useMe).
 */
export function useAuth() {
    const runtime = useRuntimeConfig().public
    const { me, load } = useMe()

    const token = useAuthToken()

    /** Re-assigning the value with maxAge set resets the cookie's 24-hour timer. */
    function extendTokenLease(value: string) {
        token.value = value
    }

    function setToken(value: string) {
        extendTokenLease(value)
    }

    /**
     * Where signed-out users go: the single login when NUXT_PUBLIC_AUTH_URL is set (apps/auth, user 16 Dec 2026):
     * auth.ttklia.com/login?_subdomain={app's host label: bus, fleet, taxi, teeko, …}&location={location: lalaport,
     * klia2, …}. The page to come back to goes in the login_return cookie, not the address (user, 18 Dec 2026). The
     * location only for apps with several (bus, taxi): the one the user was in (the bus address, the taxi path), else
     * the bus app's remembered one. Without NUXT_PUBLIC_AUTH_URL: this app's /login.
     */
    function loginLocation(returnTo?: string, workspace?: string | null) {
        const app = String(runtime.app ?? '')
        // The single login itself (sign out on its chooser): stay on the page, which shows the form again.
        if (app === 'auth') return { url: returnTo || '/login', external: false }
        if (runtime.authUrl) {
            const query = new URLSearchParams({ _subdomain: appSubdomain(app) })
            const location = APP_WORKSPACE[app] ? null : (workspace ?? useSavedLocation().saved.value ?? null)
            if (location) query.set('location', location)
            // The full address, with the bus location in front of the page (the router's base).
            if (import.meta.client) setLoginReturn(returnTo ? window.location.origin + useRouter().resolve(returnTo).href : null)
            const base = String(runtime.authUrl).replace(/\/+$/, '')
            return { url: `${base}/login?${query.toString()}`, external: true }
        }
        return { url: returnTo && returnTo !== '/' ? `/login?return=${encodeURIComponent(returnTo)}` : '/login', external: false }
    }

    /** Forget the token and the user, then go to the login. */
    async function logout(returnTo?: string) {
        token.value = null
        me.value = null
        const target = loginLocation(returnTo)
        await navigateTo(target.url, { external: target.external })
    }

    /**
     * The token if it is still valid, else null. With `redirect` (the default, as fleet-management)
     * a missing or rejected token also logs out and goes to the login. Throws when the API can't be reached and nobody
     * is loaded yet: the token is kept, since nothing says it is bad.
     */
    async function getToken(options: { workspace?: string | null; redirect?: boolean } = {}): Promise<string | null> {
        const { workspace = null, redirect = true } = options
        // The cookie expired or was never set.
        if (!token.value) {
            if (redirect) await logout()
            return null
        }
        // Ask the API whether the token is still good (401 from Sanctum when not).
        const user = await load(workspace)
        if (!user) {
            token.value = null
            if (redirect) await logout()
            return null
        }
        // Token is solid: slide the 24-hour window forward from now.
        extendTokenLease(token.value)
        return token.value
    }

    return { token, setToken, getToken, logout, loginLocation }
}
