import type { Me } from '../types/api'

/**
 * The signed-in user and their abilities in the current workspace (`GET /me?workspace=…`, doc 27).
 * Menus and buttons follow these abilities; the API still checks every call.
 */
export function useMe() {
    const me = useState<Me | null>('ttklia-me', () => null)
    const loaded = useState<boolean>('ttklia-me-loaded', () => false)
    const api = useApi()

    /**
     * Null only when the API refuses the token (401, 403). When it can't be reached or fails, the user already loaded
     * stays; with none yet it throws, so a release or an outage never counts as "signed out" (29 Dec 2026).
     */
    async function load(workspace: string | null): Promise<Me | null> {
        try {
            // ttklia-api wraps every response as { data, message, code_status } (Controller::jsonResp).
            const res = await api.get<{ data: Me | null }>('/me', workspace ? { workspace } : undefined)
            me.value = res?.data ?? null
        } catch (error) {
            const status = (error as { status?: number } | null)?.status
            if (status === 401 || status === 403) me.value = null
            else if (!me.value) throw error
        }
        loaded.value = true
        return me.value
    }

    /** `write` includes `read` (doc 27, "Permissions"). */
    function can(permission: string): boolean {
        const abilities = me.value?.abilities ?? []
        if (abilities.includes(permission)) return true
        if (permission.endsWith('.read')) return abilities.includes(permission.replace(/\.read$/, '.write'))
        return false
    }

    /** True when report `key` (its path, e.g. `bo-payout`) is shared with the user's role here (user, 22 Dec 2026). */
    function reportShared(key: string): boolean {
        const list = me.value?.reports
        return list === null || list === undefined || list.includes(key)
    }

    return { me, loaded, load, can, reportShared }
}
