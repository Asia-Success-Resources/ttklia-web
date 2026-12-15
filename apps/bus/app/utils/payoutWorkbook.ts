// The Bus Operator Payout Report as an Excel workbook (Save as Excel): an "All Bus Operators" sheet whose names link to
// each operator's own sheet, then one sheet per operator with its Trips, Ticket Sales, Summary, Trip List and Bus
// Entries, then the entries no operator was matched to. Headers bold and bordered (utils/xlsx).
import type { BusEntryRow, PayoutReport } from '../types/reports'
import type { XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

export function payoutSheets(d: PayoutReport): XlsxSheet[] {
    const H = (v: string) => ({ v, s: 'header' as const })
    const T = (v: string) => ({ v, s: 'title' as const })
    const I = (v: number) => ({ v, s: 'int' as const })
    const M = (sen: number) => ({ v: sen / 100, s: 'money' as const })
    const TT = (v: string) => ({ v, s: 'total' as const })
    const TI = (v: number) => ({ v, s: 'totalInt' as const })
    const TM = (sen: number) => ({ v: sen / 100, s: 'totalMoney' as const })
    const period = `${dmy(d.from)} – ${dmy(d.to)}`
    const entryRows = (entries: BusEntryRow[]): XlsxRow[] => [
        ['#', 'Input', 'Plate Number', 'Company', 'Status', 'Message', 'Trip Time', 'Express Type', 'Platform Charges', 'Payment Status', 'Created At'].map(H),
        ...entries.map((e, i) => [I(i + 1), e.input, e.plate_number, e.company_name, e.status, e.message, e.trip_time, e.express_type,
            e.platform_charges === null ? null : { v: Number(e.platform_charges), s: 'money' as const }, e.payment_status, e.created_at]),
    ]
    const entryWidths = [6, 12, 14, 22, 10, 60, 11, 13, 16, 15, 20]
    const sheets: XlsxSheet[] = []

    if (!d.company_id && d.operators.length) {
        const g = d.grand_totals
        sheets.push({
            name: 'All Bus Operators',
            widths: [28, 16, 14, 14, 18, 18, 18, 16, 18, 18, 14],
            rows: [
                [T('Bus Operator Payout Report — All Bus Operators')], [period], [],
                ['Bus Operator', 'Number of Trips', 'Trips Entered', 'Tickets Sold', 'Ticket Sales (RM)', 'Terminal Fee (RM)', 'Commission (RM)',
                    'Payout (RM)', 'Platform Fees (RM)', 'Total Payout (RM)', 'Bus Entries'].map(H),
                ...d.operators.map((o, i) => [{ v: o.name, link: i + 1 }, I(o.totals.trips), I(o.totals.entered), I(o.totals.tickets), M(o.totals.sales_sen),
                    M(o.totals.terminal_fee_sen), M(o.totals.commission_sen), M(o.totals.payout_sen), M(o.totals.fee_sen),
                    M(o.totals.total_payout_sen), I(o.totals.entries)]),
                [TT('Total'), TI(g.trips), TI(g.entered), TI(g.tickets), TM(g.sales_sen), TM(g.terminal_fee_sen), TM(g.commission_sen),
                    TM(g.payout_sen), TM(g.fee_sen), TM(g.total_payout_sen), TI(g.entries)],
            ],
        })
    }

    const summary = sheets.length > 0
    for (const o of d.operators) {
        const t = o.totals
        sheets.push({
            name: o.name,
            widths: [12, 16, 14, 18, 18, 18, 60, 16, 16, 20, 60],
            rows: [
                [T(o.name)], [period], summary ? [{ v: '← All Bus Operators', link: 0 }] : [], [],
                [T('Trips')],
                ['Date', 'Number of Trips', 'Trips Entered', 'Fee (RM)'].map(H),
                ...o.days.map((x) => [dmy(x.date), I(x.trips), I(x.entered), M(x.fee_sen)]),
                [TT('Total'), TI(t.trips), TI(t.entered), TM(t.fee_sen)],
                [],
                [T('Ticket Sales')],
                ['Date', 'Number of Tickets Sold', 'Ticket Sales (RM)', 'Terminal Fee (RM)', 'Commission (RM)', 'Payout (RM)'].map(H),
                ...o.days.map((x) => [dmy(x.date), I(x.tickets), M(x.sales_sen), M(x.terminal_fee_sen), M(x.commission_sen), M(x.payout_sen)]),
                [TT('Total'), TI(t.tickets), TM(t.sales_sen), TM(t.terminal_fee_sen), TM(t.commission_sen), TM(t.payout_sen)],
                [],
                [T('Summary')],
                ['Date', 'Payout (RM)', 'Platform Fees (RM)', 'Total Payout (RM)'].map(H),
                ...o.days.map((x) => [dmy(x.date), M(x.payout_sen), M(x.fee_sen), M(x.total_payout_sen)]),
                [TT('Total'), TM(t.payout_sen), TM(t.fee_sen), TM(t.total_payout_sen)],
                ['Total Payout = Payout − Platform Fees'],
                [],
                [T('Trip List')],
                ['#', 'Date', 'Trip Time', 'Trip No', 'Plate Number', 'Trip Status', 'Platform Charges', 'Payment Status', 'Entered', 'Bus Entry', 'Entry Message'].map(H),
                ...o.trips.map((x, i) => [I(i + 1), dmy(x.date), x.time, x.trip_no, x.plate_number, x.status.replace('_', ' '),
                    { v: Number(x.platform_charges), s: 'money' as const }, x.payment_status, x.entered ? 'Yes' : 'No',
                    x.entry_at ?? (x.entered ? 'Paid, no gate read' : 'No entry'), x.entry_message]),
                [],
                [T('Bus Entries')],
                ...entryRows(o.entries),
            ],
        })
    }
    if (d.other_entries.length) {
        sheets.push({ name: 'Entries Without Operator', widths: entryWidths, rows: [[T('Bus Entries Without a Matched Operator')], [period], [], ...entryRows(d.other_entries)] })
    }
    if (!sheets.length) sheets.push({ name: 'Report', rows: [[T('Bus Operator Payout Report')], [period], [], ['No trips, bookings or bus entries found for this period.']] })
    return sheets
}
