// Arrival Report (user, 19 Dec 2026) as an Excel workbook, also the PDF's sheets (utils/pdf): "Arrivals" (every bus
// that came in, oldest first), "By operator" and "By day". Headers bold and bordered (utils/xlsx).
import type { XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

export interface Arrival {
    arrived_at: string; plate_number: string | null; company: string | null; express_type: string | null
    entered_by: string; platform: string | null; charge: number; trip_time: string | null
}
export interface ArrivalReport {
    from: string; to: string; company: string | null
    summary: { arrivals: number; repeat_reads: number; refused_unpaid: number; charges: number }
    by_entered: Record<string, number>
    by_company: { company: string; arrivals: number; charges: number }[]
    by_hour: number[]
    by_day: { date: string; arrivals: number; charges: number }[]
    arrivals: Arrival[]
    companies: { id: number; name: string }[]
}

const dmy = (ymd: string) => ymd.slice(0, 10).split('-').reverse().join('/')
export const dmyTime = (v: string) => `${dmy(v)} ${v.slice(11, 16)}`
export const ARRIVAL_NOTE = 'An arrival is an entry the gate let in, or a refused entry paid at the terminal. Repeat reads of the same bus and refusals never paid are not arrivals.'

export function arrivalSheets(d: ArrivalReport): XlsxSheet[] {
    const H = (v: string) => ({ v, s: 'header' as const })
    const T = (v: string) => ({ v, s: 'title' as const })
    const M = (v: number, total = false) => ({ v, s: total ? 'totalMoney' as const : 'money' as const })
    const I = (v: number, total = false) => ({ v, s: total ? 'totalInt' as const : 'int' as const })
    const title = `Arrival Report${d.company ? ` — ${d.company}` : ''} — ${dmy(d.from)} – ${dmy(d.to)}`
    const summary: XlsxRow = [`Arrivals: ${d.summary.arrivals}`, ...Object.entries(d.by_entered).map(([k, n]) => `${k}: ${n}`),
        `Repeat reads: ${d.summary.repeat_reads}`, `Refused, not paid: ${d.summary.refused_unpaid}`]
    const rows: XlsxRow[] = d.arrivals.map((a, i) => [I(i + 1), dmyTime(a.arrived_at), a.plate_number ?? '', a.company ?? '', a.express_type ?? '',
        a.entered_by, a.platform ?? '', a.trip_time ?? '', M(a.charge)])
    return [
        {
            name: 'Arrivals',
            widths: [6, 18, 14, 30, 13, 17, 10, 10, 13],
            rows: [
                [T(title)], [ARRIVAL_NOTE], summary,
                ['#', 'Arrived at', 'Plate Number', 'Bus Operator', 'Express Type', 'Entered by', 'Platform', 'Trip Time', 'Charge (RM)'].map(H),
                ...(rows.length ? rows : [['No arrivals in this period.']]),
                [{ v: 'Total', s: 'total' }, { v: `${d.summary.arrivals} arrivals`, s: 'total' }, '', '', '', '', '', '', M(d.summary.charges, true)],
            ],
        },
        {
            name: 'By operator',
            widths: [32, 12, 14],
            rows: [
                [T(`${title} — by operator`)], [],
                [H('Bus Operator'), H('Arrivals'), H('Charges (RM)')],
                ...d.by_company.map((c) => [c.company, I(c.arrivals), M(c.charges)]),
                [{ v: 'Total', s: 'total' }, I(d.summary.arrivals, true), M(d.summary.charges, true)],
            ],
        },
        {
            name: 'By day',
            widths: [16, 12, 14],
            rows: [
                [T(`${title} — by day`)], [],
                [H('Date'), H('Arrivals'), H('Charges (RM)')],
                ...d.by_day.map((r) => [dmy(r.date), I(r.arrivals), M(r.charges)]),
                [{ v: 'Total', s: 'total' }, I(d.summary.arrivals, true), M(d.summary.charges, true)],
            ],
        },
    ]
}
