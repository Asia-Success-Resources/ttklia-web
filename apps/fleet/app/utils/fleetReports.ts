// The fleet reports' shapes and Excel workbooks, in the bus reports' style (user, 29 Dec 2026): Full Detail Report
// (GET /reports/fleet-full), Trips (GET /reports/fleet-trips), both FleetReportController, and the daily tables (FleetReport.vue).
import { downloadXlsx, xlsxFilterRange, type XlsxCell, type XlsxRow, type XlsxSheet } from '../../../../layers/bus-common/app/utils/xlsx'

export interface FleetFigures {
    jobs: number; completed: number; open: number; cancelled: number; cannot_provide: number; transferred: number; pax: number
    revenue_sen: number; cancellation_sen: number; third_party_sen: number; driver_pay_sen: number
}
export interface FleetPayFigures { trips: number; limo_trips: number; van_trips: number; commission_sen: number; waiting_sen: number; toll_sen: number; total_sen: number }
export type FleetService = 'limo' | 'van'
export type FleetOutcome = 'completed' | 'open' | 'cancelled' | 'cannot_provide' | 'transferred'
export interface FleetJob {
    id: number; service: FleetService; date: string; time: string; reference: string; client_reference: string | null; client: string | null
    /** Only with fleet.limo.read. */
    guest_name: string | null
    route: string | null; from: string | null; to: string | null; flight_no: string | null; vehicle_class: string; vehicles: number; pax: number
    status: string; status_label: string | null; outcome: FleetOutcome; reason: string | null; transferred_to: string | null; remarks: string | null
    price_sen: number; toll_sen: number; waiting_charge_sen: number; extra_charge_sen: number; discount_sen: number; sst_sen: number; amount_sen: number
    revenue_sen: number; cancellation_sen: number; third_party_sen: number
    commission_sen: number; waiting_pay_sen: number; driver_toll_sen: number; driver_pay_sen: number
}
export interface FleetFullData {
    from: string; to: string; totals: FleetFigures
    services: (FleetFigures & { service: FleetService })[]
    daily: (FleetFigures & { date: string })[]
    clients: (FleetFigures & { client: string | null })[]
    routes: (FleetFigures & { route: string })[]
    drivers: (FleetPayFigures & { driver_id: number; driver_name: string | null; driver_no: string | null })[]
    vehicles: (FleetPayFigures & { plate_no: string | null })[]
    jobs: FleetJob[]
}
/** One car and driver on a job; a job with no car yet has one row without them. Times are Malaysia's, `Y-m-d H:i`. */
export interface FleetTrip {
    service: FleetService; date: string; time: string; reference: string; client_reference: string | null; client: string | null; guest_name: string | null
    from: string | null; to: string | null; pax: number; status: string
    plate_no: string | null; driver_id: number | null; driver_name: string | null; driver_no: string | null
    leg: 'both' | 'outbound' | 'return' | null; car_status: string | null
    accepted_at: string | null; on_the_way_at: string | null; arrived_at: string | null; started_at: string | null; completed_at: string | null
    odometer_start_km: number | null; odometer_end_km: number | null; km: number | null
}
export interface FleetTripsData { from: string; to: string; services: FleetService[]; trips: FleetTrip[] }
/** ReportController's table: the GGM daily, Limo and Drivers reports. */
export interface FleetTableColumn { key: string; label: string; kind: 'text' | 'number' | 'money' }
export interface FleetTableData { title: string; from: string; to: string; columns: FleetTableColumn[]; rows: Record<string, string | number | null>[]; totals: Record<string, number> }

/** A booking behind a day of the Limo report (GET /reports/limo-jobs). */
export interface LimoReportJob {
    id: number; uuid: string; date: string; time: string; reference: string; client_reference: string | null; client: string | null; guest_name: string | null
    from: string | null; to: string | null; pax: number; status: string; status_label: string | null; outcome: FleetOutcome; reason: string | null; transferred_to: string | null
    /** Inside `amount_sen`. */
    sst_sen: number
    amount_sen: number; revenue_sen: number; cancellation_sen: number; third_party_sen: number
    /** Driver payout of the booking (commission, waiting pay, toll); null without fleet.reports_drivers.read. */
    driver_pay_sen: number | null
    cars: { plate_no: string | null; driver_name: string | null }[]
}
export const FLEET_SERVICE: Record<FleetService, string> = { limo: 'Limo', van: 'Van' }
export const FLEET_OUTCOME: Record<FleetOutcome, string> = { completed: 'Completed', open: 'Open', cancelled: 'Cancelled', cannot_provide: 'Cannot provide', transferred: 'Transferred' }
export const FLEET_LEG: Record<string, string> = { both: 'Both ways', outbound: 'To Genting', return: 'Return' }
/** `on_the_way` → "On the way". */
export const statusText = (s: string | null) => { const t = (s ?? '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }

interface Figure<K extends string> { key: K; label: string; money?: boolean }
export const FLEET_COLUMNS: Figure<keyof FleetFigures>[] = [
    { key: 'jobs', label: 'Jobs' }, { key: 'completed', label: 'Completed' }, { key: 'open', label: 'Open' }, { key: 'cancelled', label: 'Cancelled' },
    { key: 'cannot_provide', label: 'Cannot provide' }, { key: 'transferred', label: 'Transferred' }, { key: 'pax', label: 'Pax' },
    { key: 'revenue_sen', label: 'Revenue (RM)', money: true }, { key: 'cancellation_sen', label: 'Cancellation charges (RM)', money: true },
    { key: 'third_party_sen', label: 'Third-party cost (RM)', money: true }, { key: 'driver_pay_sen', label: 'Driver pay (RM)', money: true },
]
export const FLEET_PAY_COLUMNS: Figure<keyof FleetPayFigures>[] = [
    { key: 'trips', label: 'Trips' }, { key: 'limo_trips', label: 'Limo' }, { key: 'van_trips', label: 'Van' },
    { key: 'commission_sen', label: 'Commission (RM)', money: true }, { key: 'waiting_sen', label: 'Waiting pay (RM)', money: true },
    { key: 'toll_sen', label: 'Toll (RM)', money: true }, { key: 'total_sen', label: 'Driver pay (RM)', money: true },
]

/** A breakdown table, the same on the page and in Excel. */
export interface FleetTable { title: string; sheet: string; heads: string[]; columns: Figure<string>[]; rows: { cells: string[]; figures: Record<string, number> }[] }
const table = <R extends object>(title: string, sheet: string, heads: string[], columns: Figure<string>[], rows: R[], cells: (r: R) => string[]): FleetTable =>
    ({ title, sheet, heads, columns, rows: rows.map((r) => ({ cells: cells(r), figures: r as Record<string, number> })) })
export const columnTotal = (t: FleetTable, key: string) => t.rows.reduce((s, r) => s + (r.figures[key] ?? 0), 0)

export const fleetFullTables = (d: FleetFullData): FleetTable[] => [
    table('Breakdown by Service', 'By service', ['Service'], FLEET_COLUMNS, d.services, (r) => [FLEET_SERVICE[r.service]]),
    table('Breakdown by Day', 'By day', ['Date'], FLEET_COLUMNS, d.daily, (r) => [formatDate(r.date)]),
    table('Breakdown by Client', 'By client', ['Client'], FLEET_COLUMNS, d.clients, (r) => [r.client ?? 'No client']),
    table('Breakdown by Van Route', 'By van route', ['Route'], FLEET_COLUMNS, d.routes, (r) => [r.route]),
    table('Breakdown by Driver', 'By driver', ['Driver', 'Code'], FLEET_PAY_COLUMNS, d.drivers, (r) => [r.driver_name ?? `#${r.driver_id}`, r.driver_no ?? '']),
    table('Breakdown by Vehicle', 'By vehicle', ['Plate'], FLEET_PAY_COLUMNS, d.vehicles, (r) => [r.plate_no ?? 'No vehicle']),
]

const TRIP_COLUMNS: Figure<string>[] = [{ key: 'trips', label: 'Trips' }, { key: 'limo', label: 'Limo' }, { key: 'van', label: 'Van' }, { key: 'completed', label: 'Completed' }, { key: 'km', label: 'Odometer km' }]
export function fleetTripTables(trips: FleetTrip[]): FleetTable[] {
    const group = (title: string, sheet: string, heads: string[], rows: FleetTrip[], key: (t: FleetTrip) => string, cells: (t: FleetTrip) => string[], byDay = false): FleetTable => {
        const groups = new Map<string, { cells: string[]; figures: Record<string, number> }>()
        for (const t of rows) {
            const g = groups.get(key(t)) ?? { cells: cells(t), figures: { trips: 0, limo: 0, van: 0, completed: 0, km: 0 } }
            const f = g.figures as { trips: number; limo: number; van: number; completed: number; km: number }
            f.trips++
            f[t.service]++
            if ((t.car_status ?? t.status) === 'completed') f.completed++
            f.km += t.km ?? 0
            groups.set(key(t), g)
        }
        const list = [...groups.values()]
        return { title, sheet, heads, columns: TRIP_COLUMNS, rows: byDay ? list : list.sort((a, b) => (b.figures.trips ?? 0) - (a.figures.trips ?? 0)) }
    }
    return [
        group('Trips by Day', 'By day', ['Date'], trips, (t) => t.date, (t) => [formatDate(t.date)], true),
        group('Trips by Driver', 'By driver', ['Driver', 'Code'], trips, (t) => String(t.driver_id ?? ''), (t) => [t.driver_id ? t.driver_name ?? `#${t.driver_id}` : 'No driver', t.driver_no ?? '']),
        group('Trips by Vehicle', 'By vehicle', ['Plate'], trips, (t) => t.plate_no ?? '', (t) => [t.plate_no ?? 'No vehicle']),
    ]
}
/** `2026-12-29 14:05` → `29/12/2026 14:05` */
export const tripTime = (v: string | null) => (v ? `${formatDate(v.slice(0, 10))} ${v.slice(11, 16)}` : '')

const H = (v: string): XlsxCell => ({ v, s: 'header' })
const M = (sen: number, total = false): XlsxCell => ({ v: sen / 100, s: total ? 'totalMoney' : 'money' })
const I = (n: number | null, total = false): XlsxCell => ({ v: n, s: total ? 'totalInt' : 'int' })
const T = (v: string): XlsxCell => ({ v, s: 'total' })
const titleRow = (name: string, d: { from: string; to: string }): XlsxRow => [{ v: `${name} ${formatDate(d.from)} to ${formatDate(d.to)}`, s: 'title' }]

const tableSheet = (title: XlsxRow, t: FleetTable): XlsxSheet => ({
    name: t.sheet,
    widths: [...t.heads.map((_, i) => (i ? 14 : 34)), ...t.columns.map((c) => (c.money ? 18 : 13))],
    rows: [title, [], [...t.heads.map(H), ...t.columns.map((c) => H(c.label))],
        ...t.rows.map((r): XlsxRow => [...r.cells, ...t.columns.map((c) => (c.money ? M(r.figures[c.key] ?? 0) : I(r.figures[c.key] ?? 0)))]),
        [...t.heads.map((_, i) => T(i ? '' : 'Total')), ...t.columns.map((c) => (c.money ? M(columnTotal(t, c.key), true) : I(columnTotal(t, c.key), true)))]],
})
/** A list with its header on row 1, so Excel's filter and frozen row work. */
const listSheet = (name: string, columns: [string, number][], rows: XlsxRow[]): XlsxSheet =>
    ({ name, freezeRows: 1, filter: xlsxFilterRange(columns.length, rows.length + 1), widths: columns.map((c) => c[1]), rows: [columns.map((c) => H(c[0])), ...rows] })

export function fleetFullSheets(d: FleetFullData): XlsxSheet[] {
    const title = titleRow('Full Detail Report', d)
    return [
        { name: 'Summary', widths: [34, 18], rows: [title, [], [H('Figure'), H('Value')], ...FLEET_COLUMNS.map((c): XlsxRow => [c.label, c.money ? M(d.totals[c.key]) : I(d.totals[c.key])])] },
        ...fleetFullTables(d).map((t) => tableSheet(title, t)),
        listSheet('Jobs', [['Date', 12], ['Time', 8], ['Service', 9], ['Reference', 16], ['Client ref', 16], ['Client', 26], ['Guest', 24], ['Van route', 26], ['From', 30], ['To', 30],
            ['Flight', 10], ['Car type', 12], ['Cars', 7], ['Pax', 7], ['Result', 15], ['Status', 20], ['Reason', 26], ['Transferred to', 22], ['Remarks', 30],
            ['Price (RM)', 12], ['Toll (RM)', 11], ['Waiting (RM)', 12], ['Extra (RM)', 11], ['Discount (RM)', 13], ['SST (RM)', 11], ['Total (RM)', 12],
            ['Revenue (RM)', 13], ['Cancellation charge (RM)', 23], ['Third-party cost (RM)', 21], ['Driver commission (RM)', 22], ['Driver waiting pay (RM)', 22], ['Driver toll (RM)', 16], ['Driver pay (RM)', 16]],
        d.jobs.map((j) => [formatDate(j.date), j.time, FLEET_SERVICE[j.service], j.reference, j.client_reference, j.client, j.guest_name, j.route, j.from, j.to,
            j.flight_no, statusText(j.vehicle_class), I(j.vehicles), I(j.pax), FLEET_OUTCOME[j.outcome], j.status_label ?? statusText(j.status), j.reason, j.transferred_to, j.remarks,
            M(j.price_sen), M(j.toll_sen), M(j.waiting_charge_sen), M(j.extra_charge_sen), M(j.discount_sen), M(j.sst_sen), M(j.amount_sen),
            M(j.revenue_sen), M(j.cancellation_sen), M(j.third_party_sen), M(j.commission_sen), M(j.waiting_pay_sen), M(j.driver_toll_sen), M(j.driver_pay_sen)])),
    ]
}
export const saveFleetFull = (d: FleetFullData) => downloadXlsx(`Fleet Full Detail Report ${d.from} to ${d.to}.xlsx`, fleetFullSheets(d))

export function fleetTripSheets(d: FleetTripsData): XlsxSheet[] {
    const title = titleRow('Fleet Trips', d)
    return [
        ...fleetTripTables(d.trips).map((t) => tableSheet(title, t)),
        listSheet('Trips', [['Date', 12], ['Pickup', 8], ['Service', 9], ['Reference', 16], ['Client ref', 16], ['Client', 26], ['Guest', 24], ['From', 30], ['To', 30], ['Pax', 7],
            ['Job status', 16], ['Plate', 12], ['Driver', 26], ['Driver code', 12], ['Way', 12], ['Driver status', 14],
            ['Accepted', 17], ['On the way', 17], ['Arrived', 17], ['Started', 17], ['Completed', 17], ['Odometer start', 15], ['Odometer end', 14], ['Km', 8]],
        d.trips.map((t) => [formatDate(t.date), t.time, FLEET_SERVICE[t.service], t.reference, t.client_reference, t.client, t.guest_name, t.from, t.to, I(t.pax),
            statusText(t.status), t.plate_no, t.driver_name, t.driver_no, t.leg ? FLEET_LEG[t.leg] : '', statusText(t.car_status),
            tripTime(t.accepted_at), tripTime(t.on_the_way_at), tripTime(t.arrived_at), tripTime(t.started_at), tripTime(t.completed_at),
            I(t.odometer_start_km), I(t.odometer_end_km), I(t.km)])),
    ]
}
export const saveFleetTrips = (d: FleetTripsData) => downloadXlsx(`Fleet Trips ${d.from} to ${d.to}.xlsx`, fleetTripSheets(d))

/** The GGM daily, Limo or Drivers table; `days`: its first column is a day. `more`: sheets after it. */
export function saveFleetTable(name: string, d: FleetTableData, days: boolean, more: XlsxSheet[] = []) {
    downloadXlsx(`${name} ${d.from} to ${d.to}.xlsx`, [{
        name: more.length ? 'By day' : name, widths: d.columns.map((c, i) => (i ? 18 : 28)),
        rows: [titleRow(name, d), [], d.columns.map((c) => H(c.label)),
            ...d.rows.map((r): XlsxRow => d.columns.map((c, i) => (c.kind === 'money' ? M(Number(r[c.key] ?? 0)) : c.kind === 'number' ? I(Number(r[c.key] ?? 0)) : !i && days ? formatDate(String(r[c.key])) : r[c.key]))),
            d.columns.map((c, i) => (c.kind === 'money' ? M(d.totals[c.key] ?? 0, true) : c.kind === 'number' ? I(d.totals[c.key] ?? 0, true) : T(i ? '' : 'Total')))],
    }, ...more])
}

/** The Limo report's trips, one booking a row. */
export const limoJobsSheet = (jobs: LimoReportJob[]): XlsxSheet => listSheet('Trips',
    [['Date', 12], ['Pickup', 8], ['Reference', 16], ['Client ref', 16], ['Client', 26], ['Guest', 24], ['From', 30], ['To', 30], ['Pax', 7], ['Plate', 16], ['Driver', 28],
        ['Result', 15], ['Status', 20], ['Reason', 26], ['Transferred to', 22], ['SST (RM)', 11], ['Total (RM)', 12], ['Revenue (RM)', 13], ['Cancellation charges (RM)', 24], ['Third-party cost (RM)', 21], ...(jobs.some((j) => j.driver_pay_sen !== null) ? [['Driver payout (RM)', 19] as [string, number]] : [])],
    jobs.map((j) => [formatDate(j.date), j.time, j.reference, j.client_reference, j.client, j.guest_name, j.from, j.to, I(j.pax), carsText(j, 'plate_no'), carsText(j, 'driver_name'),
        FLEET_OUTCOME[j.outcome], j.status_label ?? statusText(j.status), j.reason, j.transferred_to, M(j.sst_sen), M(j.amount_sen), M(j.revenue_sen), M(j.cancellation_sen), M(j.third_party_sen), ...(j.driver_pay_sen === null ? [] : [M(j.driver_pay_sen)])]))
export const carsText = (j: LimoReportJob, key: 'plate_no' | 'driver_name') => [...new Set(j.cars.map((c) => c[key]).filter(Boolean))].join(', ')

// ---------------------------------------------------------------- ttklia-v2's booking reports (user, 30 Dec 2026)

/** A van seat booking (GET /reports/van-bookings). */
export interface VanSeatReportRow {
    id: number; reference: string; date: string; time: string; trip_no: string | null; customer: string | null; pickup: string | null
    pax: number; total_sen: number; status: string; drivers: string[]; plates: string[]
}
/** A rental (GET /reports/rental-bookings). Times are Malaysia's, `Y-m-d H:i`. */
export interface RentalBookingRow {
    id: number; reference: string; client_reference: string | null; sold_at: string | null; starts_at: string | null; ends_at: string | null
    vehicle_class: string; customer: string | null; status: string; drivers: string[]; plates: string[]
    price_sen: number; extra_sen: number; discount_sen: number; sst_sen: number; total_sen: number
}
/** GET /reports/fleet-density; an hour's `classes` are in the order of the report's `classes`. */
export interface FleetDensityData {
    from: string; to: string; total: number; max: number; max_date: string | null; max_hour: number | null; average: number
    classes: { vehicle_class: string; count: number }[]
    days: { date: string; hours: { hour: number; total: number; classes: number[] }[] }[]
}
/** A column of a booking list; `int` and `sen` ones have a total under them. */
export interface ListColumn<T> { key: string; label: string; kind?: 'int' | 'sen'; width?: number; value: (row: T) => string | number | null }
export const listTotal = <T>(rows: T[], c: ListColumn<T>) => rows.reduce((sum, r) => sum + Number(c.value(r) ?? 0), 0)
/** 9 → "09:00 - 10:00", as v2 */
export const hourText = (h: number) => `${String(h).padStart(2, '0')}:00 - ${String(h + 1).padStart(2, '0')}:00`

export function saveBookingList<T>(name: string, from: string, to: string, columns: ListColumn<T>[], rows: T[]) {
    const cell = (c: ListColumn<T>, v: string | number | null, total = false): XlsxCell =>
        c.kind === 'sen' ? M(Number(v ?? 0), total) : c.kind === 'int' ? I(Number(v ?? 0), total) : { v, s: total ? 'total' : undefined }
    const sheet = listSheet(name, columns.map((c) => [c.kind === 'sen' ? `${c.label} (RM)` : c.label, c.width ?? 16]), rows.map((r) => columns.map((c) => cell(c, c.value(r)))))
    sheet.rows.push(columns.map((c, i) => cell(c, c.kind ? listTotal(rows, c) : i ? '' : 'Total', true)))
    downloadXlsx(`${name} ${from} to ${to}.xlsx`, [sheet])
}
/** A day's busiest hour; ties keep the earliest. */
export const densityPeak = (hours: FleetDensityData['days'][number]['hours']) => hours.reduce<(typeof hours)[number] | null>((best, h) => (h.total > (best?.total ?? 0) ? h : best), null)
/** A line a day with its peak hour, then every hour of every day, however long the range is. */
export function saveDensity(d: FleetDensityData) {
    const classes = d.classes.map((c) => statusText(c.vehicle_class))
    const title = titleRow('Density Report', d)
    downloadXlsx(`Density Report ${d.from} to ${d.to}.xlsx`, [
        { name: 'By day', widths: [13, 10, 16, 12, ...classes.map(() => 16)], rows: [title, [], [H('Date'), H('Total'), H('Peak hour'), H('Peak count'), ...classes.map(H)],
            ...d.days.map((day): XlsxRow => {
                const peak = densityPeak(day.hours)
                return [formatDate(day.date), I(day.hours.reduce((t, h) => t + h.total, 0)), peak ? hourText(peak.hour) : '', I(peak?.total ?? 0), ...classes.map((_, i) => I(day.hours.reduce((t, h) => t + (h.classes[i] ?? 0), 0)))]
            })] },
        listSheet('Every hour', [['Date', 13], ['Time', 16], ['Total', 10], ...classes.map((c): [string, number] => [c, 16]), ['Peak', 8]],
            d.days.flatMap((day) => {
                const peak = densityPeak(day.hours)
                return day.hours.map((h): XlsxRow => [formatDate(day.date), hourText(h.hour), I(h.total), ...h.classes.map((n) => I(n)), h === peak ? 'Peak' : ''])
            })),
    ])
}
