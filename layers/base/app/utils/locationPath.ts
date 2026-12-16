/**
 * Apps with more than one location keep it as the first part of the path (user, 16 Dec 2026):
 * bus.ttklia.com/lalaport for Lalaport, bus.ttklia.com/klia for KLIA2. The path name is the workspace slug, except
 * where this list gives another one.
 */
const PATH_OF: Record<string, string> = { klia2: 'klia' }

/** The path name of a location: `klia2` → `klia`, `lalaport` → `lalaport`. */
export function locationPathOf(slug: string): string {
    return PATH_OF[slug] ?? slug
}

/** The workspace slug of a path name: `klia` → `klia2`. Old addresses with the slug itself (`/klia2`) still work. */
export function locationSlugOf(path: string): string {
    return Object.keys(PATH_OF).find((slug) => PATH_OF[slug] === path) ?? path
}
