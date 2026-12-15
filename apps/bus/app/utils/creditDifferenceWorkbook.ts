// Credit Difference Daily as an Excel workbook, in the layout of Research/"Daily trip template.xlsx": an "All days"
// sheet (one row per day and company), a "By company" sheet, then one sheet per day with "Report from TTKLIA system",
// the template's Bus Company | Trips pushed | Platform entry | Differences and the credit columns. Headers bold and
// bordered (utils/xlsx).
import type { CreditDifferenceCells, CreditDifferenceReport, CreditDifferenceRow } from '../types/reports'
import type { XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

export const CREDIT_DIFFERENCE_HEADERS = ['Bus Company', 'Trips pushed', 'Platform entry', 'Differences', 'Charged from credit',
    'Credit deducted (RM)', 'Season pass entries', 'Refused entries']

export function creditDifferenceSheets(d: CreditDifferenceReport): XlsxSheet[] {
    const H = (v: string) => ({ v, s: 'header' as const })
    const T = (v: string) => ({ v, s: 'title' as const })
    const I = (v: number) => ({ v, s: 'int' as const })
    const TI = (v: number) => ({ v, s: 'totalInt' as const })
    const cells = (c: CreditDifferenceCells, total = false): XlsxRow => {
        const n = total ? TI : I
        return [n(c.trips), n(c.entries), n(c.differences), n(c.credit_count), { v: c.credit_sen / 100, s: total ? 'totalMoney' : 'money' },
            n(c.season), n(c.errors)]
    }
    const line = (r: CreditDifferenceRow): XlsxRow => [r.company, ...cells(r)]
    const total = (c: CreditDifferenceCells): XlsxRow => [{ v: 'Total', s: 'total' }, ...cells(c, true)]
    const period = `${dmy(d.from)} – ${dmy(d.to)}`
    const widths = [24, 14, 15, 13, 19, 20, 19, 16]
    const note = 'Platform entry = successful entries in the bus entry log; Differences = Trips pushed − Platform entry.'

    const sheets: XlsxSheet[] = [
        {
            name: 'All days',
            widths: [12, ...widths],
            rows: [
                [T(`Credit Difference Daily — ${period}`)], [note], [T('Report from TTKLIA system')],
                [H('Date'), ...CREDIT_DIFFERENCE_HEADERS.map(H)],
                ...d.days.flatMap((day) => day.rows.map((r) => [dmy(day.date), ...line(r)])),
                [{ v: 'Total', s: 'total' }, { v: '', s: 'total' }, ...cells(d.totals, true)],
            ],
        },
        {
            name: 'By company',
            widths,
            rows: [
                [T(`Credit Difference Daily — by company — ${period}`)], [note], [T('Report from TTKLIA system')],
                CREDIT_DIFFERENCE_HEADERS.map(H), ...d.companies.map(line), total(d.totals),
            ],
        },
    ]
    for (const day of d.days) {
        sheets.push({
            name: dmy(day.date).replace(/\//g, '-'),
            widths,
            rows: [
                [T(`Credit Difference Daily — ${dmy(day.date)}`)], [], [T('Report from TTKLIA system')],
                CREDIT_DIFFERENCE_HEADERS.map(H),
                ...(day.rows.length ? day.rows.map(line) : [['No trips or entries.']]),
                total(day.totals),
            ],
        })
    }
    return sheets
}
