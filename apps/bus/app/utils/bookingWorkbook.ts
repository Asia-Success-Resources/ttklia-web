import type { XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

// Bookings Export (user, 16 Dec 2026) and the Booking Report (user, 17 Dec 2026: "add proper booking report in the
// report section", "the one you made for the booking export"): the same figures and the same workbook. Counts are pax,
// not bookings; money figures and the Purchase / Collection sheets hold successful bookings only (paid, partly
// refunded); cancelled, refunded and expired go to Cancelled, unpaid ones to Pending.

export interface BookingRow extends Record<string, unknown> {
    uuid: string
    code: string
    reference: string | null
    zone: string | null
    operator: string | null
    sold_by: string | null
    kiosk: string | null
    channel: string
    departs_at: string | null
    seats: string[]
    total_pax: number
    ticket_types: string[]
    total_sen: number
    is_collection: boolean
    created_at: string
    status: string
    /** A failed kiosk payment that a counter can still take. */
    pending_payment?: boolean
    /** Until when its seats are kept for that. */
    pay_before?: string | null
    /** A cancelled booking's refund (refunds.status); shown in place of Cancelled. */
    refund_status?: string | null
    contact_name?: string | null
    contact_phone_e164?: string | null
    passengers?: { seat_no: string | null; name: string | null; id_no: string | null }[]
}

export const BOOKINGS_MAX = 20000
const SUCCESS = ['paid', 'partially_refunded']
const CANCELLED = ['cancelled', 'refunded', 'expired']

/** Every booking of GET /bus/bookings for the query, page by page (100 a page), up to BOOKINGS_MAX. */
export async function fetchAllBookings(
    api: ReturnType<typeof useApi>, path: string, query: Record<string, unknown>, progress?: (n: number) => void,
): Promise<BookingRow[]> {
    const rows: BookingRow[] = []
    for (let page = 1; ; page++) {
        const res = await api.get<{ data: BookingRow[]; meta?: { last_page: number } }>(path, { ...query, page, limit: 100 })
        rows.push(...(res?.data ?? []))
        progress?.(rows.length)
        if (!res?.meta || page >= res.meta.last_page || rows.length >= BOOKINGS_MAX) break
    }
    return rows
}

export const bookingPax = (list: BookingRow[]) => list.reduce((n, r) => n + r.total_pax, 0)
export const bookingRm = (list: BookingRow[]) => list.reduce((n, r) => n + r.total_sen, 0) / 100

export interface PriceLine { sen: number; pax: number; total: number }
export interface OperatorLine { name: string; purchasePax: number; purchase: number; collectionPax: number; collection: number }

/** The figures of the Summary sheet, for the report page and the workbook alike. */
export function bookingSummary(rows: BookingRow[]) {
    const success = rows.filter((r) => SUCCESS.includes(r.status))
    const cancelled = rows.filter((r) => CANCELLED.includes(r.status))
    const pending = rows.filter((r) => !SUCCESS.includes(r.status) && !CANCELLED.includes(r.status))
    const purchases = success.filter((r) => !r.is_collection)
    const collections = success.filter((r) => r.is_collection)
    const byPrice = (list: BookingRow[]): PriceLine[] => {
        const groups = new Map<number, BookingRow[]>()
        for (const r of list) groups.set(r.total_sen, [...(groups.get(r.total_sen) ?? []), r])
        return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([sen, g]) => ({ sen, pax: bookingPax(g), total: bookingRm(g) }))
    }
    const ops = new Map<string, { p: BookingRow[]; c: BookingRow[] }>()
    for (const r of success) {
        const o = ops.get(r.operator ?? '-') ?? { p: [], c: [] }
        ;(r.is_collection ? o.c : o.p).push(r)
        ops.set(r.operator ?? '-', o)
    }
    const operators: OperatorLine[] = [...ops.entries()]
        .map(([name, o]) => ({ name, purchasePax: bookingPax(o.p), purchase: bookingRm(o.p), collectionPax: bookingPax(o.c), collection: bookingRm(o.c) }))
        .sort((a, b) => (b.purchasePax + b.collectionPax) - (a.purchasePax + a.collectionPax))
    return {
        rows, success, cancelled, pending, purchases, collections,
        statuses: ([['Success', success], ['Cancelled', cancelled], ['Pending', pending]] as const).map(([label, list]) => ({
            label, purchasePax: bookingPax(list.filter((r) => !r.is_collection)), collectionPax: bookingPax(list.filter((r) => r.is_collection)),
            pax: bookingPax(list), amount: bookingRm(list),
        })),
        purchasePrices: byPrice(purchases),
        collectionPrices: byPrice(collections),
        operators,
    }
}

const dmy = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`
export const bookingRange = (start: string, end: string) => (start === end ? dmy(start) : `${dmy(start)} to ${dmy(end)}`)
export const bookingFileName = (start: string, end: string, ext: string) =>
    (start === end ? `bookings-${start}.${ext}` : `bookings-${start}-to-${end}.${ext}`)

/** Summary, Purchase, Collection, Cancelled (and Pending when there are any) sheets. */
export function bookingSheets(rows: BookingRow[], start: string, end: string): XlsxSheet[] {
    const s = bookingSummary(rows)
    const date = (iso: string | null) => klTime(iso, { day: '2-digit', month: '2-digit', year: 'numeric' })
    const time = (iso: string | null) => klTime(iso, { hour: '2-digit', minute: '2-digit' })
    const soldAt = (iso: string) => klTime(iso, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    const passengers = (r: BookingRow) => (r.passengers ?? []).map((p) => [p.seat_no, p.name, p.id_no].filter(Boolean).join(' ')).join('; ')
    const header = ['Code', 'Reference', 'Zone', 'Operator', 'Sold By', 'Date', 'Time', 'Seat', 'Pax', 'Passenger Type',
        'Purchase Amount (RM)', 'Collection Amount (RM)', 'Ticket Type', 'Contact Name', 'Contact Phone', 'Passengers', 'Sold At', 'Status']
    const widths = [11, 18, 20, 28, 22, 12, 8, 14, 9, 20, 14, 14, 12, 22, 16, 40, 17, 16]
    // The amount sits in Purchase Amount or Collection Amount by the booking's ticket type (user, 16 Dec 2026).
    const line = (r: BookingRow) => [
        r.code, r.reference ?? '', r.zone ?? '', r.operator ?? '', r.sold_by ?? r.kiosk ?? '', date(r.departs_at), time(r.departs_at),
        r.seats.join(', '), { v: r.total_pax, s: 'cellInt' as const }, r.ticket_types.join(', '),
        r.is_collection ? '' : { v: r.total_sen / 100, s: 'cellMoney' as const },
        r.is_collection ? { v: r.total_sen / 100, s: 'cellMoney' as const } : '',
        r.is_collection ? 'Collection' : 'Purchase', r.contact_name ?? '', r.contact_phone_e164 ?? '', passengers(r),
        soldAt(r.created_at), orderStatusLabel(r),
    ]
    // Each list sheet: Excel's filter dropdowns on every column, the header kept in view, and a total row under the
    // rows (SUBTOTAL 109 sums only the rows a filter shows).
    const sheet = (name: string, list: BookingRow[]): XlsxSheet => {
        const last = list.length + 1
        const sum = (col: string, v: number, st: 'totalInt' | 'totalMoney') => ({ v, s: st, f: `SUBTOTAL(109,${col}2:${col}${Math.max(last, 2)})` })
        const totalRow: XlsxRow = [{ v: 'Total', s: 'total' }, '', '', '', '', '', '', '',
            sum('I', bookingPax(list), 'totalInt'), '',
            sum('K', bookingRm(list.filter((r) => !r.is_collection)), 'totalMoney'), sum('L', bookingRm(list.filter((r) => r.is_collection)), 'totalMoney')]
        return {
            name, widths, freezeRows: 1, filter: xlsxFilterRange(header.length, last),
            rows: [header.map((v) => ({ v, s: 'header' as const })), ...list.map(line), [], totalRow],
        }
    }
    const H = (v: string) => ({ v, s: 'header' as const })
    const priceRows = (label: string, lines: PriceLine[], list: BookingRow[]): XlsxRow[] => [
        ...lines.map((p): XlsxRow => [label, { v: p.pax, s: 'cellInt' }, { v: p.sen / 100, s: 'cellMoney' }, { v: p.total, s: 'cellMoney' }]),
        [{ v: `${label} total`, s: 'total' }, { v: bookingPax(list), s: 'totalInt' }, { v: '', s: 'total' }, { v: bookingRm(list), s: 'totalMoney' }],
    ]
    const summary: XlsxSheet = {
        name: 'Summary', widths: [28, 12, 14, 14, 16, 10, 12],
        rows: [
            [{ v: `Bookings, travel date ${bookingRange(start, end)}`, s: 'title' }],
            [],
            ['Status', 'Purchase Pax', 'Collection Pax', 'Pax', 'Amount (RM)'].map(H),
            ...s.statuses.map((st): XlsxRow => [st.label, { v: st.purchasePax, s: 'cellInt' }, { v: st.collectionPax, s: 'cellInt' }, { v: st.pax, s: 'cellInt' }, { v: st.amount, s: 'cellMoney' }]),
            [{ v: 'Total', s: 'total' }, { v: bookingPax(rows.filter((r) => !r.is_collection)), s: 'totalInt' }, { v: bookingPax(rows.filter((r) => r.is_collection)), s: 'totalInt' },
                { v: bookingPax(rows), s: 'totalInt' }, { v: bookingRm(rows), s: 'totalMoney' }],
            [],
            ['Success by Ticket Type', 'Pax', 'Amount (RM)'].map(H),
            ['Purchase', { v: bookingPax(s.purchases), s: 'cellInt' }, { v: bookingRm(s.purchases), s: 'cellMoney' }],
            ['Collection', { v: bookingPax(s.collections), s: 'cellInt' }, { v: bookingRm(s.collections), s: 'cellMoney' }],
            [{ v: 'Total', s: 'total' }, { v: bookingPax(s.success), s: 'totalInt' }, { v: bookingRm(s.success), s: 'totalMoney' }],
            [],
            // How many at each amount, per ticket type (user, 16 Dec 2026: "how much is how much").
            ['Success by Amount', 'Pax', 'Amount (RM)', 'Total (RM)'].map(H),
            ...priceRows('Purchase', s.purchasePrices, s.purchases),
            ...priceRows('Collection', s.collectionPrices, s.collections),
            [],
            ['Success by Operator', 'Purchase Pax', 'Purchase (RM)', 'Collection Pax', 'Collection (RM)', 'Total Pax', 'Total (RM)'].map(H),
            ...s.operators.map((o): XlsxRow => [
                o.name, { v: o.purchasePax, s: 'cellInt' }, { v: o.purchase, s: 'cellMoney' }, { v: o.collectionPax, s: 'cellInt' }, { v: o.collection, s: 'cellMoney' },
                { v: o.purchasePax + o.collectionPax, s: 'cellInt' }, { v: o.purchase + o.collection, s: 'cellMoney' },
            ]),
        ],
    }
    return [summary, sheet('Purchase', s.purchases), sheet('Collection', s.collections), sheet('Cancelled', s.cancelled), ...(s.pending.length ? [sheet('Pending', s.pending)] : [])]
}
