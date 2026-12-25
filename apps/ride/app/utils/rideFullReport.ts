// Teeko's Full Complete Report (GET /reports/ride-full, RideFullReportController): its shape and its Excel workbook, in
// the bus report's style (apps/bus/app/utils/commissionWorkbook.ts).
import { downloadXlsx, xlsxFilterRange, type XlsxCell, type XlsxRow, type XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

export interface RideFigures {
    bookings: number
    completed: number
    under_way: number
    open: number
    cancelled: number
    no_driver: number
    expired: number
    no_ride: number
    scheduled: number
    fares_sen: number
    commission_sen: number
    driver_sen: number
    cash_sen: number
    card_sen: number
    wallet_sen: number
    corporate_sen: number
}
export type RideOutcome = 'completed' | 'under_way' | 'open' | 'cancelled' | 'no_driver' | 'expired' | 'no_ride'
export interface RideFullBooking {
    uuid: string
    reference: string
    date: string
    time: string
    outcome: RideOutcome
    scheduled: boolean
    /** Only with ride.riders.pii.read. */
    rider_name: string | null
    pickup: string
    dropoff: string
    driver_name: string | null
    driver_no: string | null
    plate_no: string | null
    vehicle_class: string
    payment_method: string
    channel: string
    quoted_sen: number
    charged_sen: number
    fare_sen: number
    commission_sen: number
    driver_sen: number
    checks: string[]
}
export interface RideFullData {
    from: string
    to: string
    totals: RideFigures
    daily: (RideFigures & { date: string })[]
    drivers: (RideFigures & { driver_id: number; driver_name: string | null; driver_no: string | null })[]
    payments: (RideFigures & { payment_method: string; channel: string })[]
    cars: (RideFigures & { vehicle_class: string })[]
    checks: { key: string; label: string; count: number; fares_sen: number }[]
    flagged: number
    bookings: RideFullBooking[]
}

export const OUTCOME_LABEL: Record<RideOutcome, string> = {
    completed: 'Completed', under_way: 'Under way', open: 'Open', cancelled: 'Cancelled', no_driver: 'No driver', expired: 'Expired', no_ride: 'Accepted, no ride',
}
export const RIDE_METHOD: Record<string, string> = { cash: 'Cash', card: 'Card', wallet: 'Wallet', corporate: 'Corporate' }
export const RIDE_CHANNEL: Record<string, string> = { app: 'App', web: 'Web', ops: 'Staff' }

/** The figure columns every breakdown table shows, on the page and in Excel. */
export const RIDE_COLUMNS: { key: keyof RideFigures; label: string; money?: boolean }[] = [
    { key: 'bookings', label: 'Bookings' }, { key: 'completed', label: 'Completed' }, { key: 'cancelled', label: 'Cancelled' },
    { key: 'no_driver', label: 'No driver' }, { key: 'expired', label: 'Expired' }, { key: 'no_ride', label: 'Accepted, no ride' },
    { key: 'fares_sen', label: 'Fares (RM)', money: true }, { key: 'commission_sen', label: 'Commission (RM)', money: true }, { key: 'driver_sen', label: "Driver's share (RM)", money: true },
]
export const sumFigure = (rows: RideFigures[], key: keyof RideFigures) => rows.reduce((s, r) => s + r[key], 0)

const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const H = (v: string): XlsxCell => ({ v, s: 'header' })
const M = (sen: number, total = false): XlsxCell => ({ v: sen / 100, s: total ? 'totalMoney' : 'money' })
const I = (n: number, total = false): XlsxCell => ({ v: n, s: total ? 'totalInt' : 'int' })
const T = (v: string): XlsxCell => ({ v, s: 'total' })

export function rideFullSheets(d: RideFullData): XlsxSheet[] {
    const title: XlsxRow = [{ v: `Full Complete Report ${dmy(d.from)} to ${dmy(d.to)}`, s: 'title' }]
    const t = d.totals
    const checkLabel = new Map(d.checks.map((c) => [c.key, c.label]))
    const figures = (r: RideFigures, total = false) => RIDE_COLUMNS.map((c) => (c.money ? M(r[c.key], total) : I(r[c.key], total)))
    const table = <R extends RideFigures>(name: string, heads: string[], rows: R[], cells: (r: R) => string[]): XlsxSheet => ({
        name,
        rows: [title, [], [...heads.map(H), ...RIDE_COLUMNS.map((c) => H(c.label))],
            ...rows.map((r) => [...cells(r), ...figures(r)] as XlsxRow),
            [...heads.map((_, i) => T(i ? '' : 'Total')), ...RIDE_COLUMNS.map((c) => (c.money ? M(sumFigure(rows, c.key), true) : I(sumFigure(rows, c.key), true)))]],
        widths: [...heads.map(() => 22), ...RIDE_COLUMNS.map(() => 14)],
    })
    const heads = ['Date', 'Time', 'Booking', 'Result', 'Booked ahead', 'Rider', 'Pickup', 'Drop-off', 'Driver', 'Driver code', 'Plate', 'Car type', 'Payment', 'Channel',
        'Quoted (RM)', 'Charged (RM)', 'Fare (RM)', 'Commission (RM)', "Driver's share (RM)", 'Audit']
    return [
        { name: 'Summary', widths: [34, 18], rows: [title, [], [H('Figure'), H('Value')],
            ['Bookings', I(t.bookings)],
            ...(Object.keys(OUTCOME_LABEL) as RideOutcome[]).map((k) => [OUTCOME_LABEL[k], I(t[k])] as XlsxRow),
            ['Booked ahead', I(t.scheduled)],
            ['Fares (RM)', M(t.fares_sen)], ['Commission (RM)', M(t.commission_sen)], ["Driver's share (RM)", M(t.driver_sen)],
            ['Cash (RM)', M(t.cash_sen)], ['Card (RM)', M(t.card_sen)], ['Wallet (RM)', M(t.wallet_sen)], ['Corporate (RM)', M(t.corporate_sen)]] },
        { name: 'Audit', widths: [70, 12, 16], rows: [title, [], [H('Check'), H('Bookings'), H('Fares (RM)')],
            ...d.checks.map((c) => [c.label, I(c.count), M(c.fares_sen)] as XlsxRow),
            [T('Bookings with any'), I(d.flagged, true), T('')]] },
        table('By day', ['Date'], d.daily, (r) => [dmy(r.date)]),
        table('By driver', ['Driver', 'Code'], d.drivers, (r) => [r.driver_name ?? `#${r.driver_id}`, r.driver_no ?? '']),
        table('By payment', ['Payment', 'Channel'], d.payments, (r) => [RIDE_METHOD[r.payment_method] ?? r.payment_method, RIDE_CHANNEL[r.channel] ?? r.channel]),
        table('By car type', ['Car type'], d.cars, (r) => [r.vehicle_class]),
        // Header on row 1 so Excel's filter and frozen row work.
        { name: 'Bookings', freezeRows: 1, filter: xlsxFilterRange(heads.length, d.bookings.length + 1), widths: [12, 8, 11, 16, 10, 20, 28, 28, 20, 12, 12, 14, 11, 10, 12, 12, 12, 14, 16, 60],
            rows: [heads.map(H), ...d.bookings.map((b) => [dmy(b.date), b.time, b.reference, OUTCOME_LABEL[b.outcome], b.scheduled ? 'Yes' : '', b.rider_name, b.pickup, b.dropoff,
                b.driver_name, b.driver_no, b.plate_no, b.vehicle_class, RIDE_METHOD[b.payment_method] ?? b.payment_method, RIDE_CHANNEL[b.channel] ?? b.channel,
                M(b.quoted_sen), M(b.charged_sen), M(b.fare_sen), M(b.commission_sen), M(b.driver_sen), b.checks.map((k) => checkLabel.get(k) ?? k).join('; ')] as XlsxRow)] },
    ]
}
export const saveRideFullReport = (d: RideFullData) => downloadXlsx(`Teeko Full Complete Report ${d.from} to ${d.to}.xlsx`, rideFullSheets(d))
