/**
 * The current workspace slug.
 * - taxi: the first part of the path, taxi.ttklia.com/{location} (doc 16, "Domains and locations");
 * - bus: the first part of the address, bus.ttklia.com/{location} (the router's base, apps/bus router.options.ts;
 *   `/klia` is klia2, utils/locationPath.ts);
 * - vendor: the outlet code, first part of the path, vendor.ttklia.com/{outlet} (doc 32);
 * - fleet, ride and other single-workspace apps: from `GET /bootstrap`, which answers by host (doc 16);
 * - admin and operator: none (global, or organisation-scoped).
 */
export function useWorkspace() {
    const route = useRoute()
    const { bootstrap } = useBootstrap()
    // Apps whose location is the router's base rather than a route param (bus: `ops.savedLocationType`).
    const baseLocation = !!(useAppConfig() as { ops?: { savedLocationType?: string } }).ops?.savedLocationType
    const base = import.meta.client ? useRouter().options.history.base.replace(/^\/+|\/+$/g, '') : ''
    const slug = computed<string | null>(() => {
        const params = route.params as Record<string, string | string[] | undefined>
        const value = params.location ?? params.outlet
        if (typeof value === 'string' && value !== '') return value
        if (baseLocation) return base ? locationSlugOf(base) : null
        return bootstrap.value?.workspace?.slug ?? null
    })
    return { slug }
}
