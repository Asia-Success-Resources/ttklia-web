// Bus Types (seat layouts) as ttklia-v2's admin/bus/bus-types (user, 10 Dec 2026): the shapes the API answers, and
// the seat grid both the details page and the edit form read. GET/POST/PATCH/DELETE /ops/w/{ws}/seat-layouts,
// POST …/{id}/duplicate.
import type { BusTypeDraft } from '~/components/BusTypeForm.vue'

export interface BusTypeSeat { row: number; column: number; index: number; name: string | null }
export interface BusType {
    id: number
    name: string
    code: string | null
    is_double_deck: boolean
    total_seats: number
    shared: boolean
    version: number
    columns_per_row: number
    seats: BusTypeSeat[]
    seats_upper: BusTypeSeat[]
    used_by: { trips: number; buses: number; routes: number }
}

/** A deck as rows of `cols` cells (null = aisle), each cell placed by its row and column, as v2 drew it. */
export function busTypeRows(seats: BusTypeSeat[], cols: number): (string | null)[][] {
    if (!seats.length) return []
    const rows = Math.max(...seats.map((s) => s.row)) + 1
    const grid: (string | null)[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null))
    for (const s of seats) {
        const row = grid[s.row]
        if (row && s.column < cols) row[s.column] = s.name
    }
    return grid
}

export function busTypeDraft(t?: BusType | null): BusTypeDraft {
    if (!t) return { name: '', code: '', is_double_deck: false, columns_per_row: 5, seats: [], seats_upper: [] }
    const cols = (t.columns_per_row === 4 ? 4 : 5) as 4 | 5
    // A layout drawn wider than 5 (none known) keeps its first five columns in the editor.
    const flat = (seats: BusTypeSeat[]) => busTypeRows(seats, Math.max(cols, t.columns_per_row)).flatMap((r) => r.slice(0, cols).map((n) => n ?? ''))
    return { name: t.name, code: t.code ?? '', is_double_deck: t.is_double_deck, columns_per_row: cols, seats: flat(t.seats), seats_upper: flat(t.seats_upper) }
}

export function useBusTypes() {
    const api = useApi()
    const { slug } = useWorkspace()
    const path = (p = '') => api.workspacePath(slug.value ?? '', `/seat-layouts${p}`)
    const body = (d: BusTypeDraft) => ({ ...d, code: d.code.trim() || null, seats_upper: d.is_double_deck ? d.seats_upper : [] })
    return {
        get: async (id: string | number) => (await api.get<{ data: BusType }>(path(`/${id}`))).data,
        create: async (d: BusTypeDraft) => (await api.post<{ data: BusType }>(path(), body(d))).data,
        update: async (id: string | number, d: BusTypeDraft) => (await api.patch<{ data: BusType }>(path(`/${id}`), body(d))).data,
        duplicate: async (id: string | number) => (await api.post<{ data: BusType }>(path(`/${id}/duplicate`))).data,
        remove: async (id: string | number) => api.del(path(`/${id}`)),
    }
}

/** The API's message for a failed call, and its field errors (422). */
export function busTypeProblem(e: unknown, fallback: string): { message: string; errors: Record<string, string[]> } {
    const p = toProblem(e) as (ReturnType<typeof toProblem> & { errors?: Record<string, string[]> }) | null
    return { message: p?.detail ?? p?.title ?? fallback, errors: p?.errors ?? {} }
}
