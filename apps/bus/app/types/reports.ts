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
    /** How the charge was paid: "Deduction" (operator's credit) or "Terminal" (TNG / card at the terminal); null if unpaid. */
    paid_by?: string | null
    /** Terminal only: the TNG card number, or the bank card's first 6 and last 4 digits. */
    card_no?: string | null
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
    /** Drop-off buses that came in; null for days before the gate recorded them (17 Dec 2026). */
    buses_arrival: number | null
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

// Commission Report (GET bus/reports/commissions): v2 Commissions Report + Commission Report (With Commercial Charge).
export interface CommissionCells {
    bookings: number
    bookings_pax: number
    collections: number
    collections_pax: number
    cancelled: number
    online_pax: number
    online_sales_sen: number
    offline_pax: number
    offline_sales_sen: number
    kiosk_pax: number
    kiosk_sales_sen: number
    sales_sen: number
    cash_sen: number
    card_sen: number
    /** TNG / DuitNow QR and other e-wallets (on the terminal or online) */
    ewallet_sen: number
    /** TTKLIA wallet */
    wallet_sen: number
    online_payment_sen: number
    other_payment_sen: number
    pending_sen: number
    commission_sen: number
    terminal_fee_sen: number
    qr_fee_sen: number
    counter_collection_pax: number
    counter_collection_sen: number
    kiosk_collection_pax: number
    kiosk_collection_sen: number
    online_collection_pax: number
    online_collection_sen: number
    ota_collection_pax: number
    ota_collection_sen: number
    checkin_pax: number
    commercial_charge_sen: number
    trips: number
    platform_charge_sen: number
    platform_charge_paid_sen: number
    platform_charge_unpaid_sen: number
    /** bus entry platform fees: taken from the operator's credit, and paid at the terminal (TNG / card) */
    entry_deduction_count: number
    entry_deduction_sen: number
    entry_terminal_count: number
    entry_terminal_sen: number
    entry_fee_sen: number
    payout_sen: number
    debt_sen: number
}
export interface CommissionOperator extends CommissionCells {
    id: number | null
    name: string
}
export interface CommissionRouteCells {
    online_pax: number
    online_sen: number
    offline_pax: number
    offline_sen: number
    kiosk_pax: number
    kiosk_sen: number
    checkin_pax: number
    checkin_sen: number
    revenue_sen: number
    tickets: number
}
export interface CommissionRoute extends CommissionRouteCells {
    route: string
    /** per pax, terminal fee included; null = check-in rows */
    display_price_sen: number | null
}
export interface CommissionPnlItem {
    item: string
    rate: string
    applies_to: string
    borne_by: string
    amount_sen: number
    count: number
    unit: string
    /** the amount split, e.g. Platform Fees: credit deduction and terminal payment */
    parts?: { label: string; amount_sen: number; count: number }[]
}
export interface CommissionUnpriced {
    order_uuid: string
    created_at: string
    reference: string | null
    ticket_type: string
    company: string | null
    route: string | null
    zone: string | null
    trip_no: string | null
    departure: string
    reason: string
}
export interface CommissionTrip {
    company: string
    trip_no: string | null
    date: string
    time: string
    zone: string | null
    platform_charge_sen: number
    payment_status: string
}
export interface CommissionReport {
    from: string
    to: string
    commercial_charge: boolean
    operators: CommissionOperator[]
    totals: CommissionCells
    routes: CommissionRoute[]
    route_totals: CommissionRouteCells
    pnl: CommissionPnlItem[]
    pnl_total_sen: number
    commercial: {
        enabled: boolean
        mode: 'flat' | 'tiered'
        flat_sen: number
        rate_text: string
        pax: number
        total_sen: number
        unpriced: number
        unpriced_rows: CommissionUnpriced[]
    }
    trips: CommissionTrip[]
    passengers: CommissionPassengers
    channels: CommissionChannel[]
    /** Every successful transaction where it was made (24 Dec 2026). */
    transactions: CommissionTransactions[]
    /** Kiosk sales per kiosk machine and counter sales per counter and staff (19 Dec 2026). */
    kiosks: CommissionKiosk[]
    counters: CommissionCounter[]
    daily: CommissionDay[]
    /** Every amount split into what it is made of (26 Dec 2026). */
    costs: { total: CostCells; sections: CostSection[] }
    entries: { deduction_count: number; deduction_sen: number; terminal_count: number; terminal_sen: number; total_sen: number }
}

/** amount = operator + commission + commercial + terminal fee + QR fee + SST; ttklia = what TTKLIA keeps of it (no SST). */
export interface CostCells {
    pax: number
    amount_sen: number
    operator_sen: number
    commission_sen: number
    commercial_sen: number
    terminal_fee_sen: number
    qr_fee_sen: number
    sst_sen: number
    ttklia_sen: number
}
export interface CostSection {
    key: string
    title: string
    heads: string[]
    /** Money columns after the costs (a counter session's closing form); null where there is none. */
    extra_heads: string[]
    rows: (CostCells & { labels: string[]; extra: (number | null)[] })[]
}

export type PaxByType = { adult: number; child: number; senior: number; oku: number }
export type PaxByChannel = { counter: number; kiosk: number; online: number; ota: number }
export interface CommissionPassengers {
    total: number
    purchase: number
    collection: number
    by_type: { purchase: PaxByType; collection: PaxByType }
    by_channel: { purchase: PaxByChannel; collection: PaxByChannel }
}
export interface CommissionMoneySplit { cash_sen: number; card_sen: number; ewallet_sen: number; wallet_sen: number; online_sen: number; other_sen: number }
export interface CommissionTransactions {
    channel: 'counter' | 'kiosk' | 'online' | 'ota'
    place: string
    /** Counter sessions; null for every other channel. */
    sessions: number | null
    transactions: number
    sales: number
    collections: number
    others: number
    amount_sen: number
}
export interface CommissionKiosk extends CommissionMoneySplit {
    kiosk: string
    kind: 'purchase' | 'collection'
    orders: number
    pax: number
    amount_sen: number
}
export interface CommissionCounter extends CommissionMoneySplit {
    counter: string
    staff: string
    kind: 'purchase' | 'collection'
    orders: number
    pax: number
    amount_sen: number
}
export interface CommissionChannel extends CommissionMoneySplit {
    channel: 'counter' | 'kiosk' | 'online' | 'ota'
    kind: 'purchase' | 'collection'
    orders: number
    pax: number
    amount_sen: number
}
export interface CommissionDay extends CommissionMoneySplit {
    date: string
    purchase_orders: number
    purchase_pax: number
    purchase_sen: number
    collection_orders: number
    collection_pax: number
    collection_sen: number
    total_sen: number
}

/** GET /bus/reports/entry-ranking: operators ranked by how many times their buses came in at the entry gate. */
/** Density Report (GET /bus/reports/density): paid bookings made per hour and channel, Malaysia time. */
export type DensityChannel = 'kiosk' | 'counter' | 'online' | 'ota'
export type DensityHour = { hour: number; total: number } & Record<DensityChannel, number>
export interface DensityReport {
    from: string
    to: string
    total: number
    channels: Record<DensityChannel, number>
    max: number
    max_date: string | null
    max_hour: number | null
    average: number
    /** All days together, per hour */
    hours: DensityHour[]
    days: { date: string; hours: DensityHour[] }[]
}

export interface EntryRankingRow {
    rank?: number
    id: number | null
    name: string
    came_in: number
    refused: number
    reads: number
    buses: number
    trips: number
    last_entry_at: string | null
    share_percent?: number
}
export interface EntryRankingReport {
    from: string
    to: string
    operators: EntryRankingRow[]
    unmatched: EntryRankingRow | null
    totals: { came_in: number; refused: number; reads: number; trips: number }
}

/** One payment of the Bus Entry Payments report (GET /bus/reports/entry-payments). Times are Malaysia time. */
export interface EntryPaymentRow {
    paid_at: string
    card_no: string | null
    method: string | null
    operator: string | null
    plate_number: string | null
    amount: number
    charge: number
    surcharge: number
    /** The amount due when the terminal took another amount, else null. */
    due: number | null
    reference: string | null
    approval_code: string | null
    gate: string | null
    entry_at: string | null
}

/** One card tried at the terminal, paid or refused, with the last plate scanned before it. */
export interface EntryCardAttemptRow {
    attempted_at: string
    card_no: string
    method: string | null
    result: 'Paid' | 'Refused'
    message: string | null
    operator: string | null
    plate_number: string | null
    amount: number | null
    reference: string
    entry_at: string | null
}

export interface EntryPaymentReport {
    from: string
    to: string
    payments: EntryPaymentRow[]
    attempts: EntryCardAttemptRow[]
    totals: { count: number; amount: number; by_method: { method: string; count: number; amount: number }[] }
}

/** Credit Deposits (GET /bus/reports/credit-deposits). */
export type CreditDepositSource = 'request' | 'v2' | 'admin' | 'history'

export interface CreditDepositRow {
    key: string
    source: CreditDepositSource
    source_label: string
    /** DD/MM/YYYY HH:mm, Malaysia. */
    posted_at: string | null
    date: string | null
    company_id: number
    company: string
    amount_sen: number
    category: string | null
    bank_reference: string | null
    request_id: number | null
    requested_by: string | null
    requested_at: string | null
    approved_by: string | null
    memo: string | null
}

export interface CreditDepositReport {
    from: string
    to: string
    company_id: number | null
    source: CreditDepositSource | null
    rows: CreditDepositRow[]
    companies: { company_id: number; company: string; count: number; amount_sen: number; by_source: Record<CreditDepositSource, number> }[]
    sources: { source: CreditDepositSource; label: string; count: number; amount_sen: number }[]
    totals: { count: number; amount_sen: number }
}

// Payment Advice (GET bus/reports/payment-advice): each ticket sold for an operator, per month of sale.
export interface PaymentAdviceTotals { tickets: number; fare_sen: number; commission_sen: number; platform_sen: number; net_sen: number }
export interface PaymentAdviceRow {
    sold_date: string
    /** Booking code and seat, e.g. "2AA1198A-4B" */
    ticket: string
    departure_date: string
    departure_time: string
    fare_sen: number
    commission_sen: number
    platform_sen: number
    net_sen: number
    /** The day's net, on the day's last ticket only */
    day_net_sen: number | null
}
/** `month`: YYYY-MM */
export interface PaymentAdviceMonth { month: string; rows: PaymentAdviceRow[]; totals: PaymentAdviceTotals }
export interface PaymentAdviceOperator { id: number; name: string; months: PaymentAdviceMonth[]; totals: PaymentAdviceTotals }
export interface PaymentAdviceReport { from: string; to: string; company_id: number | null; operators: PaymentAdviceOperator[]; grand_totals: PaymentAdviceTotals }
