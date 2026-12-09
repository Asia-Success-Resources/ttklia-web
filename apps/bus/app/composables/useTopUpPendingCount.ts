/**
 * Pending top-up requests, shown as the count beside "Top-up Requests" in the sidebar, as v2's menu count
 * (user, 9 Dec 2026: the page's "N pending" badge moved to the menu). Sets the ops count `bus.top-up-requests`.
 * GET /api/ops/w/{workspace}/top-up-requests?status=pending&limit=1, read from meta.total.
 */
export function useTopUpPendingCount() {
    const { counts } = useOpsCounts()
    const { can } = useMe()
    const api = useApi()
    const { slug } = useWorkspace()

    async function refresh() {
        if (!slug.value || !can('bus.top_up_requests.read')) return
        try {
            const res = await api.get<{ meta?: { total?: number } }>(api.workspacePath(slug.value, '/top-up-requests'), { status: 'pending', limit: 1 })
            counts.value = { ...counts.value, 'bus.top-up-requests': res.meta?.total ?? 0 }
        } catch {
            // Keep the last count; the next refresh tries again.
        }
    }

    return { refresh }
}
