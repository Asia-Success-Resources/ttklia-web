/**
 * Pending bus registration requests, shown as the count beside "Bus Registration" in the sidebar, as v2's menu count
 * (user, 11 Dec 2026: Bus Registration as v2's bus-requests). Sets the ops count `bus.buses.registrations`.
 * GET /api/ops/w/{workspace}/bus-registrations?status=pending&limit=1, read from meta.total.
 */
export function useRegistrationPendingCount() {
    const { counts } = useOpsCounts()
    const { can } = useMe()
    const api = useApi()
    const { slug } = useWorkspace()

    async function refresh() {
        if (!slug.value || !can('bus.buses_registrations.read')) return
        try {
            const res = await api.get<{ meta?: { total?: number } }>(api.workspacePath(slug.value, '/bus-registrations'), { status: 'pending', limit: 1 })
            counts.value = { ...counts.value, 'bus.buses.registrations': res.meta?.total ?? 0 }
        } catch {
            // Keep the last count; the next refresh tries again.
        }
    }

    return { refresh }
}
