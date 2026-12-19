// Incident Report (user, 19 Dec 2026) as an Excel workbook, also the PDF's sheets (utils/pdf): "Incidents" (every
// report in the period, oldest first) and "Summary" (counts per category, status and operator).
import type { XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

export interface IncidentRow {
    uuid: string; reference: string; occurred_at: string; plate_no: string; company: string | null; category: string
    location: string | null; driver_name: string | null; description: string; status: string; action_taken: string | null
    reported_to: string | null; police_report_no: string | null; reporter_name: string | null; reported_by: string | null; media_count: number
}
export interface IncidentReport {
    from: string; to: string; company: string | null; total: number
    by_category: Record<string, number>; by_status: Record<string, number>
    by_company: { company: string; incidents: number }[]
    incidents: IncidentRow[]
    companies: { id: number; name: string }[]
    categories: { value: string; label: string }[]
}

const dmy = (ymd: string) => ymd.slice(0, 10).split('-').reverse().join('/')
export const dmyTime = (v: string) => `${dmy(v)} ${v.slice(11, 16)}`

export function incidentSheets(d: IncidentReport): XlsxSheet[] {
    const H = (v: string) => ({ v, s: 'header' as const })
    const T = (v: string) => ({ v, s: 'title' as const })
    const I = (v: number, total = false) => ({ v, s: total ? 'totalInt' as const : 'int' as const })
    const title = `Incident Report${d.company ? ` — ${d.company}` : ''} — ${dmy(d.from)} – ${dmy(d.to)}`
    const rows: XlsxRow[] = d.incidents.map((r) => [r.reference, dmyTime(r.occurred_at), r.plate_no, r.company ?? '', r.category,
        r.location ?? '', r.description, r.status, r.action_taken ?? '', r.reported_to ?? '', r.police_report_no ?? '',
        r.reporter_name ?? r.reported_by ?? '', I(r.media_count)])
    const counts = (label: string, m: Record<string, number>): XlsxRow[] =>
        [[H(label), H('Incidents')], ...Object.entries(m).map(([k, n]) => [k, I(n)]), [{ v: 'Total', s: 'total' }, I(d.total, true)], []]
    return [
        {
            name: 'Incidents',
            widths: [16, 17, 12, 26, 28, 18, 50, 13, 30, 18, 16, 20, 8],
            rows: [
                [T(title)], [`Total incidents: ${d.total}`],
                ['Reference', 'Date & Time', 'Plate', 'Bus Operator', 'Type', 'Location', 'Details', 'Status', 'Action Taken',
                    'Reported To', 'Police Report No', 'Reported By', 'Files'].map(H),
                ...(rows.length ? rows : [['No incidents in this period.']]),
            ],
        },
        {
            name: 'Summary',
            widths: [36, 12],
            rows: [
                [T(`${title} — summary`)], [],
                ...counts('Type', d.by_category),
                ...counts('Status', d.by_status),
                ...counts('Bus Operator', Object.fromEntries(d.by_company.map((c) => [c.company, c.incidents]))),
            ],
        },
    ]
}
