// LTH Revenue Report as the partner's sheet, as ttklia-v2 wrote it (Bus ReportController@chaiReport): sheet
// "LTH Revenue" (v2 named it CHAI), grouped headers on row 3 and column headers on row 4 from column B, one row per day with the month label
// merged down its days, and a TOTAL row after each month (SUM formulas; Actual Profit = (H+I+J+K) − (L+M), Sharing
// Ratio = 5% of it). Passenger (Arrival), Bus (Arrival) before 17 Dec 2026, Others Income, Manpower and Others are left blank for the partner.
import type { LthRevenueCells, LthRevenueReport } from '../types/reports'
import type { XlsxCell, XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'
import { xlsxDate } from '../../../../layers/bus-common/app/utils/xlsx'

export const LTH_REVENUE_HEADERS = ['Month', 'Date', 'Bus \n(Departure)', 'Bus \n(Arrival)', 'Passenger (Departure)', 'Passenger (Arrival)',
    'Bus Entry Fee\n(Terminal Fee)', 'Passenger Fee \n(Platform Fee)', 'Ticket Commission\n(Bus ticket purchase in LTH)', 'Others Income',
    'Manpower', 'Others \n(Internet, Merchant discount rate etc)', 'Actual Profit \n(A - B)', 'Sharing Ratio \n(5%)']

/** A (income) − B (opex) from the system's columns only; the sheet keeps it as a formula. */
export const lthRevenueProfitSen = (c: LthRevenueCells) => c.entry_fee_sen + c.passenger_fee_sen + c.commission_sen

export function lthRevenueSheets(d: LthRevenueReport): XlsxSheet[] {
    const H = (v: string): XlsxCell => ({ v, s: 'headerCenter' })
    const blank: XlsxCell = { v: '', s: 'cell' }
    const rows: XlsxRow[] = [[], [],
        ['', H(''), H(''), H('Number of Buses'), H(''), H('Number of Passenger'), H(''), H('LTH Income Collection (A)'), H(''), H(''), H(''),
            H('ASR - OPEX (B)'), H(''), H('Profit'), H('')],
        ['', ...LTH_REVENUE_HEADERS.map(H)],
    ]
    const merges = ['D3:E3', 'F3:G3', 'H3:K3', 'L3:M3', 'N3:O3']

    for (const m of d.months) {
        const days = d.days.filter((x) => x.date >= m.from && x.date <= m.to)
        const first = rows.length + 1
        days.forEach((x, i) => {
            rows.push(['', i === 0 ? { v: xlsxDate(`${m.month}-01`), s: 'month' } : blank, { v: xlsxDate(x.date), s: 'date' },
                { v: x.buses, s: 'cellInt' }, x.buses_arrival === null ? blank : { v: x.buses_arrival, s: 'cellInt' }, { v: x.pax, s: 'cellInt' }, blank,
                { v: x.entry_fee_sen / 100, s: 'cellMoney' }, { v: x.passenger_fee_sen / 100, s: 'cellMoney' },
                { v: x.commission_sen / 100, s: 'cellMoney' }, blank, blank, blank, blank, blank])
        })
        const last = rows.length
        if (last > first) merges.push(`B${first}:B${last}`)
        const r = last + 1
        const sum = (col: string, v: number, money = false): XlsxCell => ({ v, f: `SUM(${col}${first}:${col}${last})`, s: money ? 'totalMoney' : 'totalInt' })
        const profit = lthRevenueProfitSen(m) / 100
        rows.push(['', { v: 'TOTAL', s: 'total' }, { v: '', s: 'total' },
            sum('D', m.buses), sum('E', m.buses_arrival ?? 0), sum('F', m.pax), sum('G', 0),
            sum('H', m.entry_fee_sen / 100, true), sum('I', m.passenger_fee_sen / 100, true), sum('J', m.commission_sen / 100, true),
            sum('K', 0, true), sum('L', 0, true), sum('M', 0, true),
            { v: profit, f: `(H${r}+I${r}+J${r}+K${r})-(L${r}+M${r})`, s: 'totalMoney' },
            { v: Math.round(profit * 5) / 100, f: `N${r}*5%`, s: 'totalMoney' }])
    }

    return [{ name: 'LTH Revenue', rows, merges, widths: [4, 12, 12, ...Array(12).fill(18)], heights: { 4: 45 } }]
}
