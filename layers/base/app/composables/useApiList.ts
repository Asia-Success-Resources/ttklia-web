import type { Page, PageMeta } from '../types/api'

/** Rows per page on every list page (and the API's default `limit`). */
export const PAGE_SIZE = 10

interface ApiListOptions {
    /** Path from doc 04, relative to apiBase. `null` when doc 04 has no endpoint yet. */
    path: string | null
    /** Prefix the path with `/ops/w/{workspace}` (staff endpoints, doc 04). */
    workspaceScoped?: boolean
    /** Prefix the path with `/vendor-portal/o/{outlet}` (vendor app, doc 32). */
    outletScoped?: boolean
    /** `{name}` in a string value is replaced by that route parameter, as in the path. A function is read on every
     *  load, for filters the page changes (e.g. `() => ({ status: status.value })`). */
    query?: Record<string, string | number | boolean | undefined> | (() => Record<string, string | number | boolean | undefined>)
    /** The page's search box: sent as `?q=` and reloads the list (debounced, from page 1) when it changes. */
    search?: Ref<string>
    /** Rows per page when not PAGE_SIZE; the API gives 100 at most. */
    pageSize?: number
}

/** Fills `{name}` with the page's route parameter of that name, e.g. `/admin/vendors/{id}/users`. */
function fill(value: string, params: Record<string, string | string[] | undefined>): string {
    return value.replace(/\{(\w+)\}/g, (_, name: string) => {
        const param = params[name]
        return encodeURIComponent(Array.isArray(param) ? param[0] ?? '' : param ?? '')
    })
}

/**
 * A typed list read for list pages, one numbered page at a time as in ttklia-v2:
 * `GET path?page&limit=10&q` → `{ data, meta }` (doc 04). `load(page)` fetches that page; `load()` goes back to page 1.
 * Shows no rows (never fake records) while the endpoint is a stub or the API is not configured.
 */
export function useApiList<T>(options: ApiListOptions) {
    const rows = ref<T[]>([]) as Ref<T[]>
    const pagination = ref<PageMeta | null>(null)
    const pending = ref(false)
    const error = ref<string | null>(null)
    const { slug } = useWorkspace()
    const route = useRoute()

    /** The endpoint and query as the page asks for them now (route params filled, workspace prefix, search). */
    function request(): { path: string; query: Record<string, unknown> } | null {
        if (!options.path) return null
        const api = useApi()
        const params = route.params as Record<string, string | string[] | undefined>
        let path = fill(options.path, params)
        if (options.workspaceScoped && slug.value) path = api.workspacePath(slug.value, path)
        else if (options.outletScoped && slug.value) path = `/vendor-portal/o/${encodeURIComponent(slug.value)}${path}`
        const query = Object.fromEntries(
            Object.entries((typeof options.query === 'function' ? options.query() : options.query) ?? {}).map(([key, value]) => [key, typeof value === 'string' ? fill(value, params) : value]),
        )
        return { path, query: { ...query, q: options.search?.value.trim() || undefined } }
    }

    async function load(page = 1) {
        const req = request()
        if (!req) return
        pending.value = true
        error.value = null
        try {
            const res = await useApi().get<Page<T>>(req.path, { ...req.query, page, limit: options.pageSize ?? PAGE_SIZE })
            // An endpoint that is still a stub answers `data: null`; treat it as no rows.
            rows.value = Array.isArray(res?.data) ? res.data : []
            pagination.value = res?.meta ?? null
        } catch (e) {
            error.value = e instanceof Error ? e.message : String(e)
        } finally {
            pending.value = false
        }
    }

    /**
     * Every row of the list with the page's current filters and search, 100 a request, `max` at most (the list pages'
     * Excel export; user, 16 Dec 2026). Leaves the shown page alone.
     */
    async function loadAll(max = 20000): Promise<T[]> {
        const req = request()
        if (!req) return []
        const all: T[] = []
        for (let page = 1; ; page++) {
            const res = await useApi().get<Page<T>>(req.path, { ...req.query, page, limit: 100 })
            all.push(...(Array.isArray(res?.data) ? res.data : []))
            if (!res?.meta || page >= res.meta.last_page || all.length >= max) break
        }
        return all.slice(0, max)
    }

    if (options.search) {
        let timer: ReturnType<typeof setTimeout> | undefined
        watch(options.search, () => {
            clearTimeout(timer)
            timer = setTimeout(() => load(1), 300)
        })
        onScopeDispose(() => clearTimeout(timer))
    }

    return { rows, pagination, pending, error, load, loadAll }
}
