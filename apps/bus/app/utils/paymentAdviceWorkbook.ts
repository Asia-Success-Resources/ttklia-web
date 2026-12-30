// Payment Advice as one sheet for one operator, in the layout of the operators' reconciliation sheet (LALAPORT.pdf):
// a row per ticket, a total per month, a grand total. "Bank in" is blank to fill in: the system records no payment to
// an operator. In Excel, Net amount, Different and the totals are formulas, so they follow what is typed.
import type { PaymentAdviceOperator, PaymentAdviceTotals } from '../types/reports'
import { xlsxDate, type XlsxCell, type XlsxRow, type XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

export const PAYMENT_ADVICE_PAYER = 'ASIA SUCCESS RESOURCES SDN BHD'
export const PAYMENT_ADVICE_NOTES = [
    'Date is the day the ticket was sold. Ticket is the booking code and seat.',
    'Commission is the amount recorded with each ticket.',
    'Platform charges: once per bus trip, on the last ticket sold for it, only where the trip charge is not recorded as paid.',
    'Bank in is blank to fill in: payments to operators are not recorded in the system.',
]
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
/** 2026-05 → Sales-MAY'26 */
export const salesMonth = (ym: string) => `Sales-${MONTHS[+ym.slice(5, 7) - 1]}'${ym.slice(2, 4)}`
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

/** `print`: for the PDF, which has no formulas: the day's net on its last ticket, and Different left blank. */
export function paymentAdviceSheets(op: PaymentAdviceOperator, from: string, to: string, print = false): XlsxSheet[] {
    const M = (sen: number, f?: string): XlsxCell => ({ v: sen / 100, s: 'money', f })
    const D = (ymd: string): XlsxCell => ({ v: xlsxDate(ymd), s: 'date' })
    const total = (label: string, t: PaymentAdviceTotals, row: number, formula: (col: string) => string): XlsxRow => {
        const T = (sen: number, f: string): XlsxCell => ({ v: sen / 100, s: 'totalMoney', f })
        const blank: XlsxCell = { v: null, s: 'total' }
        return [blank, blank, blank, blank, { v: label, s: 'total' }, T(t.fare_sen, formula('F')), T(t.commission_sen, formula('G')),
            T(t.platform_sen, formula('H')), T(t.net_sen, formula('I')),
            // A month's bank in is typed; the grand total adds the months up.
            label === 'TOTAL' || print ? { v: null, s: 'totalMoney' } : T(0, formula('J')),
            print ? { v: null, s: 'totalMoney' } : T(t.net_sen, `I${row}-J${row}`)]
    }

    const rows: XlsxRow[] = [
        [{ v: op.name.toUpperCase(), s: 'title' }],
        [{ v: PAYMENT_ADVICE_PAYER, s: 'title' }],
        [`Payment Advice, tickets sold ${dmy(from)} to ${dmy(to)}`],
        ['Date', 'Description', 'Ticket', 'Departure Date', 'Dept Time', 'Ticket fare (RM)', 'Commission (RM)', 'Platform charges (RM)',
            'Net amount (RM)', `Bank in to ${op.name} (RM)`, 'Different (RM)'].map((v) => ({ v, s: 'header' as const })),
    ]
    const totalRows: number[] = []
    for (const m of op.months) {
        const first = rows.length + 1
        m.rows.forEach((r, i) => {
            const k = rows.length + 1
            rows.push([D(r.sold_date), i ? null : salesMonth(m.month), r.ticket, D(r.departure_date), r.departure_time,
                M(r.fare_sen), M(r.commission_sen), M(r.platform_sen),
                print ? (r.day_net_sen === null ? null : M(r.day_net_sen)) : M(r.net_sen, `F${k}-G${k}-H${k}`), null, null])
        })
        const last = rows.length
        totalRows.push(last + 1)
        rows.push(total('TOTAL', m.totals, last + 1, (c) => `SUM(${c}${first}:${c}${last})`))
    }
    rows.push(total('GRAND TOTAL', op.totals, rows.length + 1, (c) => totalRows.map((r) => c + r).join('+')))
    rows.push([], ...PAYMENT_ADVICE_NOTES.map((v) => [v]))
    if (print) rows.push(['Net amount on a day\'s last ticket is that day\'s net.'])
    return [{ name: 'Payment Advice', widths: [12, 16, 17, 14, 14, 13, 13, 13, 13, 17, 13], rows }]
}
