/** One row of the bus entry gate's log (bus_entry_logs, v2's columns and wording; BusEntryLog::present). */
export interface BusEntryRow {
    id: number
    input: string | null
    plate_number: string | null
    company_name: string | null
    trip_time: string | null
    express_type: string | null
    status: string
    message: string
    /** "10.00", as v2 */
    platform_charges: string | null
    payment_status: string | null
    /** YYYY-MM-DD HH:MM:SS, Malaysia time (as v2) */
    created_at: string
}

// Bus Operator Payout Report (GET bus/reports/bo-payout).
export interface PayoutDay {
    date?: string
    trips: number
    entered: number
    fee_sen: number
    tickets: number
    sales_sen: number
    terminal_fee_sen: number
    commission_sen: number
    payout_sen: number
    total_payout_sen: number
    entries: number
}
export interface PayoutTrip {
    date: string
    time: string
    trip_no: string | null
    plate_number: string | null
    status: string
    platform_charges: string
    payment_status: string
    entered: boolean
    entry_at: string | null
    entry_status: string | null
    entry_message: string | null
}
export interface PayoutOperator { id: number; name: string; days: Required<PayoutDay>[]; totals: PayoutDay; trips: PayoutTrip[]; entries: BusEntryRow[] }
export interface PayoutReport { from: string; to: string; company_id: number | null; operators: PayoutOperator[]; grand_totals: PayoutDay; other_entries: BusEntryRow[] }

// Credit Difference Daily (GET bus/reports/credit-difference-daily).
export interface CreditDifferenceCells {
    trips: number
    entries: number
    differences: number
    credit_count: number
    credit_sen: number
    season: number
    errors: number
}
export interface CreditDifferenceRow extends CreditDifferenceCells { company_id: number; company: string }
export interface CreditDifferenceReport {
    from: string
    to: string
    company_id: number | null
    days: { date: string; rows: CreditDifferenceRow[]; totals: CreditDifferenceCells }[]
    companies: CreditDifferenceRow[]
    totals: CreditDifferenceCells
}

// LTH Revenue Report, Lalaport only (GET bus/reports/lth-revenue).
export interface LthRevenueCells {
    buses: number
    pax: number
    entry_fee_sen: number
    passenger_fee_sen: number
    commission_sen: number
}
export interface LthRevenueReport {
    from: string
    to: string
    days: ({ date: string } & LthRevenueCells)[]
    months: ({ month: string; from: string; to: string } & LthRevenueCells)[]
    totals: LthRevenueCells
}
