import type { Sen } from '../../../../layers/base/app/types/api'

/** What a counter sells (`locations.counter_kind`, `cash_sessions.kind`, doc 03). */
export type CounterKind = 'booking' | 'product'

/**
 * The open counter cash session (`GET /cash-sessions/current`, doc 04). Keyed by `id`: cash_sessions has no uuid.
 */
export interface SaleSession {
    id: number
    kind: CounterKind
    counter_id: number
    counter_name: string | null
    opened_at: string
    opening_float_sen: Sen
    current_cash_sen: Sen | null
    total_bookings: number | null
    total_collections: number | null
    total_codes: number | null
    total_orders: number | null
    total_cancelled: number | null
    total_sales_sen: Sen | null
    card_sales_sen: Sen | null
    ewallet_sales_sen: Sen | null
}

/** One label and number in the session modals. */
export interface SaleStat {
    label: string
    value: number | null
    money?: boolean
    highlight?: boolean
}

export type PaymentMethod = 'card' | 'wallet' | 'cash'

/** One passenger block in "Passenger Details". */
export interface SalePassenger {
    name: string
    phone: string
    id_no: string
    email: string
}

/** A counter offered on Start Session (`GET /locations?type=counter&counter_kind=…`, doc 04). */
export interface SaleCounter {
    id: number
    code: string
    name: string
    open_session: { user_name: string; opened_at: string } | null
}

export interface ClosingFix {
    at: string
    user_id: number
    name: string | null
    reason: string | null
    changes: Record<string, [Sen | null, Sen]>
}

/** One cash session as GET /cash-sessions/{id} returns it (the Session page and its receipt). */
export interface CashSessionDetail extends SaleSession {
    user_name: string | null
    closed_at: string | null
    expected_sen: Sen | null
    counted_sen: Sen | null
    variance_sen: Sen | null
    /** FORM CLOSING BUS: the system's sales at closing (A), the two slips (B); null before 26 Dec 2026 and on product counters. */
    card_system_sen: Sen | null
    ewallet_system_sen: Sen | null
    card_settled_sen: Sen | null
    ewallet_settled_sen: Sen | null
    closing_note: string | null
    /** Corrections after closing, oldest first: changes is {field: [old, new]} in sen. */
    closing_fixes: ClosingFix[]
    supervisor_name: string | null
}

/** What a booking counter adds to `POST /cash-sessions/{id}/close`. */
export interface SessionSettlement {
    card_settled_sen: Sen
    ewallet_settled_sen: Sen
}
