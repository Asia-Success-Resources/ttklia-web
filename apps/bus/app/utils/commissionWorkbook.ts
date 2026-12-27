// Commission Report as Excel (ttklia-v2 Commissions Report + Commission Report (With Commercial Charge), merged):
// sheet "Summary" (overview figures), "Sales Report" (per route), "BO Payout" (per operator, the management format),
// "Per Operator" (every figure per operator), "PnL", "Trips" and, when some check-ins had no fare, "Unpriced Check-ins".
// Without the commercial charge its column and PnL line are left out.
import type { CommissionCells, CommissionMoneySplit, CommissionReport, CostCells } from '../types/reports'
import type { XlsxCell, XlsxRow, XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

const H = (v: string): XlsxCell => ({ v, s: 'header' })
const M = (sen: number, total = false): XlsxCell => ({ v: sen / 100, s: total ? 'totalMoney' : 'money' })
const I = (n: number, total = false): XlsxCell => ({ v: n, s: total ? 'totalInt' : 'int' })
const TYPE = { adult: 'Adult', child: 'Child', senior: 'Senior', oku: 'OKU' } as const
const CHAN = { counter: 'Counter', kiosk: 'Kiosk', online: 'Online', ota: 'QR - OTA' } as const
const T = (v: string): XlsxCell => ({ v, s: 'total' })
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

// Renamed Full Complete Report (user, 17 Dec 2026: "Rename the Commission Report to Full Complete Report due to it has complete report of all").
export const commissionTitle = (withCommercial: boolean) => withCommercial ? 'Full Complete Report (With Commercial Charge)' : 'Full Complete Report'

/** Tickets sold here, fare less discount (I + J + K): what commission is charged on. `sales_sen` is everything collected, fees and collections too. */
export const ticketSalesSen = (o: CommissionCells) => o.online_sales_sen + o.offline_sales_sen + o.kiosk_sales_sen

/**
 * From sales to the PnL total (user, 26 Dec 2026: readers ask why the PnL differs from the sales): the operators' money
 * and SST are not TTKLIA's income, and the platform fees come from bus entries, not from tickets.
 */
export const pnlBridge = (d: CommissionReport): { label: string; sen: number; total?: boolean }[] => {
    const c = d.costs.total
    return [
        { label: 'Total Ticket Sales (fare less discount)', sen: ticketSalesSen(d.totals) },
        { label: 'Add: Terminal Fee, QR Fee and SST (tickets sold and collections)', sen: c.amount_sen - ticketSalesSen(d.totals) },
        { label: 'Total Collected (incl. fees and collections)', sen: c.amount_sen, total: true },
        { label: 'Less: Operator Share (paid to the bus operators)', sen: -c.operator_sen },
        { label: 'Less: SST', sen: -c.sst_sen },
        { label: `Kept from tickets (Total Commission${d.commercial_charge ? ' + Commercial Charge' : ''} + Terminal Fee + QR Fee)`, sen: c.ttklia_sen, total: true },
        { label: 'Add: Platform Fees (bus entries, not in Total Collected)', sen: d.totals.entry_fee_sen },
        { label: 'PnL Total', sen: d.pnl_total_sen, total: true },
    ]
}

/** The cost columns of every cost table, on the page and in Excel. The commercial charge shows only when it is on. */
export const costColumns = (withCommercial: boolean): { key: keyof CostCells; label: string; icon: string }[] => [
    { key: 'pax', label: 'Pax', icon: 'i-bx-group' },
    { key: 'amount_sen', label: 'Amount', icon: 'i-bx-dollar-circle' },
    { key: 'operator_sen', label: 'Operator Share', icon: 'i-bx-bus' },
    { key: 'commission_sen', label: 'Commission', icon: 'i-bx-receipt' },
    ...(withCommercial ? [{ key: 'commercial_sen' as const, label: 'Commercial Charge', icon: 'i-bx-briefcase' }] : []),
    { key: 'terminal_fee_sen', label: 'Terminal Fee', icon: 'i-bx-chip' },
    { key: 'qr_fee_sen', label: 'QR Fee', icon: 'i-bx-qr' },
    { key: 'sst_sen', label: 'SST', icon: 'i-bx-file' },
    { key: 'ttklia_sen', label: 'TTKLIA Total', icon: 'i-bx-check-circle' },
]

/** The By Counter rows with how many rows each counter and staff cell spans (user, 27 Dec 2026: merged); 0 = covered by
 * the cell above. The API sends them sorted by counter, then staff. */
export function counterRows(rows: CommissionReport['counters']) {
    const span = (i: number, same: (a: CommissionReport['counters'][number], b: CommissionReport['counters'][number]) => boolean) => {
        if (i > 0 && same(rows[i - 1]!, rows[i]!)) return 0
        let k = 1
        while (i + k < rows.length && same(rows[i]!, rows[i + k]!)) k++
        return k
    }
    return rows.map((row, i) => ({
        ...row,
        counterSpan: span(i, (a, b) => a.counter === b.counter),
        staffSpan: span(i, (a, b) => a.counter === b.counter && a.staff === b.staff),
    }))
}

export function commissionSheets(d: CommissionReport): XlsxSheet[] {
    const cc = d.commercial_charge
    const t = d.totals
    const title: XlsxRow = [{ v: `${commissionTitle(cc)} ${dmy(d.from)} to ${dmy(d.to)}`, s: 'title' }]

    const summary: XlsxRow[] = [title, [], [H('Figure'), H('Value')],
        ['Total Ticket Sales (RM)', M(ticketSalesSen(t))], ['Total Commission (RM)', M(t.commission_sen)],
        ['Total Collected, incl. fees and collections (RM)', M(t.sales_sen)],
        ...costColumns(cc).filter((c) => c.key !== 'pax' && c.key !== 'amount_sen').map((c) => [`  ${c.label} (RM)`, M(d.costs.total[c.key])] as XlsxRow),
        ['Bookings', I(t.bookings)], ['Bookings pax', I(t.bookings_pax)],
        ['Collections (incl. OTA)', I(t.collections)], ['Collections pax', I(t.collections_pax)],
        ['Cancelled bookings', I(t.cancelled)],
        ['Terminal Fees (RM)', M(t.terminal_fee_sen)], ['QR Fees (RM)', M(t.qr_fee_sen)],
        ...(cc ? [['Commercial Charge (RM)', M(t.commercial_charge_sen)]] : []),
        ['Payout (RM)', M(t.payout_sen)], ['Debt by BO (RM)', M(t.debt_sen)],
        ['Cash (RM)', M(t.cash_sen)], ['Card (RM)', M(t.card_sen)], ['e-Wallet (RM)', M(t.ewallet_sen)], ['TTKLIA Wallet (RM)', M(t.wallet_sen)],
        ['Online (RM)', M(t.online_payment_sen)], ['Other (RM)', M(t.other_payment_sen)], ['Pending Payment (RM)', M(t.pending_sen)],
        ['Collections Rev (Counter) (RM)', M(t.counter_collection_sen)], ['Collections Rev (Kiosk) (RM)', M(t.kiosk_collection_sen)],
        ['Collections Rev (Online) (RM)', M(t.online_collection_sen)], ['Collections Rev (QR - OTA) (RM)', M(t.ota_collection_sen)],
        ['Trips', I(t.trips)], ['Platform Charges (RM)', M(t.platform_charge_sen)],
        ['Platform Charges Paid (RM)', M(t.platform_charge_paid_sen)], ['Platform Charges Unpaid (RM)', M(t.platform_charge_unpaid_sen)],
        ['Entry Platform Fees (RM)', M(t.entry_fee_sen)],
        ['Entry Platform Fees - Credit Deduction (RM)', M(t.entry_deduction_sen)], ['Entries paid by credit', I(t.entry_deduction_count)],
        ['Entry Platform Fees - Terminal Payment (RM)', M(t.entry_terminal_sen)], ['Entries paid at terminal', I(t.entry_terminal_count)],
        [], [H('Passengers'), H('Count')],
        ['Total passengers', I(d.passengers.total)], ['Purchase pax', I(d.passengers.purchase)], ['Collection pax', I(d.passengers.collection)],
        ...(['adult', 'child', 'senior', 'oku'] as const).map((k) => [`${TYPE[k]} pax (purchase / collection)`, I(d.passengers.by_type.purchase[k] + d.passengers.by_type.collection[k]),
            `${d.passengers.by_type.purchase[k]} / ${d.passengers.by_type.collection[k]}`]),
        ...(['counter', 'kiosk', 'online', 'ota'] as const).map((k) => [`${CHAN[k]} pax (purchase / collection)`, I(d.passengers.by_channel.purchase[k] + d.passengers.by_channel.collection[k]),
            `${d.passengers.by_channel.purchase[k]} / ${d.passengers.by_channel.collection[k]}`]),
    ] as XlsxRow[]

    const moneyHead = [H('Cash'), H('Card'), H('e-Wallet'), H('TTKLIA Wallet'), H('Online'), H('Other')]
    const moneyCells = (r: CommissionMoneySplit, tot = false) => [M(r.cash_sen, tot), M(r.card_sen, tot), M(r.ewallet_sen, tot), M(r.wallet_sen, tot), M(r.online_sen, tot), M(r.other_sen, tot)]
    const sum = <T extends object>(rows: T[], k: keyof T) => rows.reduce((a, r) => a + Number(r[k] ?? 0), 0)
    const moneyTotal = <T extends CommissionMoneySplit>(rows: T[]): CommissionMoneySplit => ({ cash_sen: sum(rows, 'cash_sen'), card_sen: sum(rows, 'card_sen'),
        ewallet_sen: sum(rows, 'ewallet_sen'), wallet_sen: sum(rows, 'wallet_sen'), online_sen: sum(rows, 'online_sen'), other_sen: sum(rows, 'other_sen') })
    const channels: XlsxRow[] = [title, [], [H('Channel'), H('Type'), H('Orders'), H('Pax'), H('Amount (RM)'), ...moneyHead],
        ...d.channels.map((c) => [CHAN[c.channel], c.kind === 'purchase' ? 'Purchase' : 'Collection', I(c.orders), I(c.pax), M(c.amount_sen), ...moneyCells(c)] as XlsxRow),
        [T('Total'), T(''), I(sum(d.channels, 'orders'), true), I(sum(d.channels, 'pax'), true), M(sum(d.channels, 'amount_sen'), true), ...moneyCells(moneyTotal(d.channels), true)]]
    const transactions: XlsxRow[] = [title, [], [H('Channel'), H('Counter / Kiosk'), H('Sessions'), H('Transactions'), H('Ticket Sales'), H('Collections'), H('Tours / Codes'), H('Amount (RM)')],
        ...d.transactions.map((x) => [CHAN[x.channel], x.place, x.sessions === null ? '' : I(x.sessions), I(x.transactions), I(x.sales), I(x.collections), I(x.others), M(x.amount_sen)] as XlsxRow),
        [T('Total'), T(''), I(sum(d.transactions, 'sessions'), true), I(sum(d.transactions, 'transactions'), true), I(sum(d.transactions, 'sales'), true),
            I(sum(d.transactions, 'collections'), true), I(sum(d.transactions, 'others'), true), M(sum(d.transactions, 'amount_sen'), true)]]
    const kind = (k: string) => (k === 'purchase' ? 'Purchase' : 'Collection')
    const kiosks: XlsxRow[] = [title, [], [H('Kiosk'), H('Type'), H('Orders'), H('Pax'), H('Amount (RM)'), ...moneyHead],
        ...d.kiosks.map((c) => [c.kiosk, kind(c.kind), I(c.orders), I(c.pax), M(c.amount_sen), ...moneyCells(c)] as XlsxRow),
        [T('Total'), T(''), I(sum(d.kiosks, 'orders'), true), I(sum(d.kiosks, 'pax'), true), M(sum(d.kiosks, 'amount_sen'), true), ...moneyCells(moneyTotal(d.kiosks), true)]]
    const byCounter = counterRows(d.counters)
    // Data starts on row 4, under the title, a blank row and the header.
    const counterMerges = byCounter.flatMap((c, i) => [
        ...(c.counterSpan > 1 ? [`A${i + 4}:A${i + 3 + c.counterSpan}`] : []), ...(c.staffSpan > 1 ? [`B${i + 4}:B${i + 3 + c.staffSpan}`] : []),
    ])
    const counters: XlsxRow[] = [title, [], [H('Counter'), H('Staff'), H('Type'), H('Orders'), H('Pax'), H('Amount (RM)'), ...moneyHead],
        ...byCounter.map((c) => [{ v: c.counterSpan ? c.counter : '', s: 'middle' }, { v: c.staffSpan ? c.staff : '', s: 'middle' }, kind(c.kind), I(c.orders), I(c.pax), M(c.amount_sen), ...moneyCells(c)] as XlsxRow),
        [T('Total'), T(''), T(''), I(sum(d.counters, 'orders'), true), I(sum(d.counters, 'pax'), true), M(sum(d.counters, 'amount_sen'), true), ...moneyCells(moneyTotal(d.counters), true)]]
    const daily: XlsxRow[] = [title, [], [H('Date'), H('Purchase Orders'), H('Purchase Pax'), H('Purchase (RM)'), H('Collection Orders'), H('Collection Pax'), H('Collection (RM)'), H('Total (RM)'), ...moneyHead],
        ...d.daily.map((x) => [dmy(x.date), I(x.purchase_orders), I(x.purchase_pax), M(x.purchase_sen), I(x.collection_orders), I(x.collection_pax), M(x.collection_sen), M(x.total_sen), ...moneyCells(x)] as XlsxRow),
        [T('Total'), I(sum(d.daily, 'purchase_orders'), true), I(sum(d.daily, 'purchase_pax'), true), M(sum(d.daily, 'purchase_sen'), true), I(sum(d.daily, 'collection_orders'), true),
            I(sum(d.daily, 'collection_pax'), true), M(sum(d.daily, 'collection_sen'), true), M(sum(d.daily, 'total_sen'), true), ...moneyCells(moneyTotal(d.daily), true)]]
    if (cc) summary.push([], ['Commercial charge rate', d.commercial.rate_text])

    const rt = d.route_totals
    const sales: XlsxRow[] = [title, [],
        [H('Route - Zone - BO'), H('Ticket Display Price'), H('Total Revenue (B + D + F + K)'), H('Total Ticket Issued (A + C + E + L)'),
            H('Online: No. Ticket Issued (A)'), H('Online: Sales Amount (B)'), H('Offline: No. Ticket Sold (C)'), H('Offline: Sales Amount (D)'),
            H('Kiosk: No. Ticket Sold (L)'), H('Kiosk: Sales Amount (K)'), H('No. Check-in (E)'), H('Check-in Amount (F)')],
        ...d.routes.map((r) => [r.route, r.display_price_sen === null ? 'Check-in' : M(r.display_price_sen), M(r.revenue_sen), I(r.tickets),
            I(r.online_pax), M(r.online_sen), I(r.offline_pax), M(r.offline_sen), I(r.kiosk_pax), M(r.kiosk_sen), I(r.checkin_pax), M(r.checkin_sen)]),
        [T('Total'), T(''), M(rt.revenue_sen, true), I(rt.tickets, true), I(rt.online_pax, true), M(rt.online_sen, true),
            I(rt.offline_pax, true), M(rt.offline_sen, true), I(rt.kiosk_pax, true), M(rt.kiosk_sen, true), I(rt.checkin_pax, true), M(rt.checkin_sen, true)],
    ]

    const payoutHead = [H('Bus Operator'), H(cc ? 'Payout (I + J + K − G − H)' : 'Payout (I + J + K − G)'), H('Online: No. Ticket Issued (A)'), H('Online: Sales Amount (I)'),
        H('Offline: No. Ticket Sold (C)'), H('Offline: Sales Amount (J)'), H('Kiosk: No. Ticket Sold'), H('Kiosk: Sales Amount (K)'), H('Total Sales (I + J + K)'),
        H('No. Check-in (E)'), H('Total Commission (G)'), ...(cc ? [H('Commercial Charge (H)')] : []), H('Debt by BO')]
    const payoutRow = (o: CommissionReport['totals'], name: XlsxCell | string, tot = false): XlsxRow => [name, M(o.payout_sen, tot),
        I(o.online_pax, tot), M(o.online_sales_sen, tot), I(o.offline_pax, tot), M(o.offline_sales_sen, tot), I(o.kiosk_pax, tot), M(o.kiosk_sales_sen, tot), M(ticketSalesSen(o), tot),
        I(o.checkin_pax, tot), M(o.commission_sen, tot), ...(cc ? [M(o.commercial_charge_sen, tot)] : []), M(o.debt_sen, tot)]
    const payout: XlsxRow[] = [title, [], payoutHead, ...d.operators.map((o) => payoutRow(o, o.name)), payoutRow(t, T('Total'), true)]

    const opCols: [string, (o: CommissionReport['totals']) => XlsxCell][] = [
        ['Bookings', (o) => I(o.bookings)], ['Bookings Pax', (o) => I(o.bookings_pax)],
        ['Collections', (o) => I(o.collections)], ['Collections Pax', (o) => I(o.collections_pax)], ['Cancelled', (o) => I(o.cancelled)],
        ['Total Ticket Sales', (o) => M(ticketSalesSen(o))], ['Total Collected', (o) => M(o.sales_sen)], ['Cash', (o) => M(o.cash_sen)], ['Card', (o) => M(o.card_sen)], ['e-Wallet', (o) => M(o.ewallet_sen)], ['TTKLIA Wallet', (o) => M(o.wallet_sen)],
        ['Online', (o) => M(o.online_payment_sen)], ['Other', (o) => M(o.other_payment_sen)], ['Pending Revenue', (o) => M(o.pending_sen)],
        ['Total Commission', (o) => M(o.commission_sen)], ...(cc ? [['Commercial Charge', (o: CommissionReport['totals']) => M(o.commercial_charge_sen)] as [string, (o: CommissionReport['totals']) => XlsxCell]] : []),
        ['Collections Rev (Counter)', (o) => M(o.counter_collection_sen)], ['Counter Pax', (o) => I(o.counter_collection_pax)],
        ['Collections Rev (Kiosk)', (o) => M(o.kiosk_collection_sen)], ['Kiosk Pax', (o) => I(o.kiosk_collection_pax)],
        ['Collections Rev (Online)', (o) => M(o.online_collection_sen)], ['Online Pax', (o) => I(o.online_collection_pax)],
        ['Collections Rev (QR - OTA)', (o) => M(o.ota_collection_sen)], ['QR-OTA Pax', (o) => I(o.ota_collection_pax)],
        ['Platform', (o) => M(o.platform_charge_sen)], ['Platform (Paid)', (o) => M(o.platform_charge_paid_sen)],
        ['Platform (Unpaid)', (o) => M(o.platform_charge_unpaid_sen)], ['Trips', (o) => I(o.trips)],
        ['Entry Fees (Credit)', (o) => M(o.entry_deduction_sen)], ['Entries (Credit)', (o) => I(o.entry_deduction_count)],
        ['Entry Fees (Terminal)', (o) => M(o.entry_terminal_sen)], ['Entries (Terminal)', (o) => I(o.entry_terminal_count)],
        ['Terminal Fee', (o) => M(o.terminal_fee_sen)], ['QR Fee', (o) => M(o.qr_fee_sen)],
        ['Payout', (o) => M(o.payout_sen)], ['Debt by BO', (o) => M(o.debt_sen)],
    ]
    const asTotal = (c: XlsxCell): XlsxCell => ({ ...c, s: c.s === 'money' ? 'totalMoney' : 'totalInt' })
    const perOperator: XlsxRow[] = [title, [], [H('Operator'), ...opCols.map(([h]) => H(h))],
        ...d.operators.map((o) => [o.name, ...opCols.map(([, f]) => f(o))]),
        [T('Total'), ...opCols.map(([, f]) => asTotal(f(t)))]]

    const pnl: XlsxRow[] = [title, [], [H('#'), H('Item'), H('Rate'), H('Applies To'), H('Borne By'), H('Amount (RM)'), H('Count')],
        ...d.pnl.flatMap((p, i) => [[I(i + 1), p.item, p.rate, p.applies_to, p.borne_by, M(p.amount_sen), `${p.count.toLocaleString('en-MY')} ${p.unit}`],
            ...(p.parts ?? []).map((x) => ['', `  ${x.label}`, '', '', '', M(x.amount_sen), `${x.count.toLocaleString('en-MY')} ${p.unit}`])] as XlsxRow[]),
        [T('Total'), T(''), T(''), T(''), T(''), M(d.pnl_total_sen, true), T('')],
        [], ['', H('Why the PnL differs from the sales'), H(''), H(''), H(''), H('Amount (RM)')],
        ...pnlBridge(d).map((b) => ['', b.total ? T(b.label) : b.label, '', '', '', M(b.sen, b.total)] as XlsxRow)]

    const trips: XlsxRow[] = [title, [], [H('Operator'), H('Trip No'), H('Date'), H('Time'), H('Zone'), H('Platform Charges'), H('Payment Status')],
        ...d.trips.map((x) => [x.company, x.trip_no, dmy(x.date), x.time, x.zone, M(x.platform_charge_sen), x.payment_status])]

    // One sheet per cost table: "Cost by Channel", "Cost by Counter Session"…
    const costCols = costColumns(cc)
    const costSheets: XlsxSheet[] = d.costs.sections.map((s) => ({
        name: s.title,
        widths: [...s.heads.map((_, i) => (i === 0 ? 24 : 20)), ...costCols.map(() => 15), ...s.extra_heads.map(() => 16)],
        rows: [title, [], [...s.heads.map(H), ...costCols.map((c) => H(c.key === 'pax' ? c.label : `${c.label} (RM)`)), ...s.extra_heads.map((h) => H(`${h} (RM)`))],
            ...s.rows.map((r) => [...r.labels, ...costCols.map((c) => (c.key === 'pax' ? I(r.pax) : M(r[c.key]))), ...r.extra.map((v) => (v === null ? '' : M(v)))] as XlsxRow),
            [...s.heads.map((_, i) => T(i === 0 ? 'Total' : '')), ...costCols.map((c) => (c.key === 'pax' ? I(sum(s.rows, 'pax'), true) : M(sum(s.rows, c.key), true))),
                ...s.extra_heads.map((_, i) => M(s.rows.reduce((a, r) => a + (r.extra[i] ?? 0), 0), true))]],
    }))

    const sheets: XlsxSheet[] = [
        { name: 'Summary', rows: summary, widths: [46, 40] },
        ...costSheets,
        { name: 'Transactions', rows: transactions, widths: [16, 32, 10, 14, 14, 14, 14, 14] },
        { name: 'By Channel', rows: channels, widths: [16, 12, 10, 10, 14, 12, 12, 12, 14, 12, 12] },
        { name: 'By Kiosk', rows: kiosks, widths: [32, 12, 10, 10, 14, 12, 12, 12, 14, 12, 12] },
        { name: 'By Counter', rows: counters, merges: counterMerges, widths: [18, 24, 12, 10, 10, 14, 12, 12, 12, 14, 12, 12] },
        { name: 'By Day', rows: daily, widths: [12, 10, 10, 14, 10, 10, 14, 14, 12, 12, 12, 14, 12, 12] },
        { name: 'Sales Report', rows: sales, widths: [48, ...Array(11).fill(16)] },
        { name: 'BO Payout', rows: payout, widths: [32, ...Array(12).fill(16)] },
        { name: 'Per Operator', rows: perOperator, widths: [32, ...Array(opCols.length).fill(15)] },
        { name: 'PnL', rows: pnl, widths: [5, 20, 60, 36, 10, 16, 14] },
        { name: 'Trips', rows: trips, widths: [32, 14, 12, 8, 28, 16, 14] },
    ]
    if (cc && d.commercial.unpriced_rows.length) {
        sheets.push({ name: 'Unpriced Check-ins', widths: [20, 16, 10, 28, 16, 24, 12, 18, 40], rows: [title, [],
            [H('Created'), H('Reference'), H('Ticket Type'), H('Operator'), H('Route'), H('Zone'), H('Trip No'), H('Departure'), H('Reason')],
            ...d.commercial.unpriced_rows.map((u) => [u.created_at, u.reference, u.ticket_type, u.company, u.route, u.zone, u.trip_no, u.departure, u.reason])] })
    }
    return sheets
}
