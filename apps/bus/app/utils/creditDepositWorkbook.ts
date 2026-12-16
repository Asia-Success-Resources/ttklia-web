// Credit Deposits as an Excel workbook: a "Deposits" sheet (one row per deposit, newest first) and a "By operator"
// sheet (count and amount per operator, split by source). Headers bold and bordered (utils/xlsx).
import type { CreditDepositReport, CreditDepositSource } from '../types/reports'
import type { XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

export const CREDIT_DEPOSIT_HEADERS = ['Date', 'Bus Operator', 'Amount (RM)', 'Category', 'Source', 'Bank reference', 'Request #',
    'Requested by', 'Requested at', 'Approved by', 'Remarks']

export const CREDIT_DEPOSIT_SOURCES: CreditDepositSource[] = ['request', 'v2', 'admin', 'history']

export function creditDepositSheets(d: CreditDepositReport): XlsxSheet[] {
    const H = (v: string) => ({ v, s: 'header' as const })
    const T = (v: string) => ({ v, s: 'title' as const })
    const M = (sen: number, total = false) => ({ v: sen / 100, s: total ? 'totalMoney' as const : 'money' as const })
    const label = Object.fromEntries(d.sources.map((s) => [s.source, s.label])) as Record<CreditDepositSource, string>
    const period = `${dmy(d.from)} – ${dmy(d.to)}`
    const note = 'v2 (before import): requests approved on v2 before 27/11/2026, already inside the opening balance.'

    const deposits: XlsxRow[] = d.rows.map((r) => [r.posted_at, r.company, M(r.amount_sen), r.category, r.source_label, r.bank_reference,
        r.request_id, r.requested_by, r.requested_at, r.approved_by, r.memo])
    const byOperator: XlsxRow[] = d.companies.map((c) => [c.company, { v: c.count, s: 'int' as const }, M(c.amount_sen),
        ...CREDIT_DEPOSIT_SOURCES.map((s) => M(c.by_source[s] ?? 0))])
    const sourceTotals = CREDIT_DEPOSIT_SOURCES.map((s) => M(d.sources.find((x) => x.source === s)?.amount_sen ?? 0, true))

    return [
        {
            name: 'Deposits',
            widths: [21, 24, 13, 18, 18, 20, 12, 20, 21, 16, 36],
            rows: [
                [T(`Credit Deposits — ${period}`)], [note], [T('Report from TTKLIA system')],
                CREDIT_DEPOSIT_HEADERS.map(H),
                ...(deposits.length ? deposits : [['No deposits in this period.']]),
                [{ v: 'Total', s: 'total' }, { v: `${d.totals.count} deposits`, s: 'total' }, M(d.totals.amount_sen, true)],
            ],
        },
        {
            name: 'By operator',
            widths: [24, 10, 14, 16, 16, 16, 18],
            rows: [
                [T(`Credit Deposits — by operator — ${period}`)], [note], [T('Report from TTKLIA system')],
                [H('Bus Operator'), H('Deposits'), H('Amount (RM)'), ...CREDIT_DEPOSIT_SOURCES.map((s) => H(label[s]))],
                ...byOperator,
                [{ v: 'Total', s: 'total' }, { v: d.totals.count, s: 'totalInt' }, M(d.totals.amount_sen, true), ...sourceTotals],
            ],
        },
    ]
}
