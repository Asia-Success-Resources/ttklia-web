import type { XlsxReadSheet, XlsxReadValue } from '~/utils/xlsxRead'
import { ggmSheetDate, ggmTime } from '~/utils/ggmSheet'
import type { LimoV1Row } from '~/utils/limoV1'

// The limo daily trip sheet (DAILY TRIP SYSTEM <month>.xlsx): the same workbook as the GGM one, one sheet per day named
// DDMMYYYY, with the limo columns (user, 9 Dec 2026: "Same sheet as GGM Daily but different columns"). The columns
// move from day to day, so they are found by the header row (A = NO or BIL):
//   NO/BIL · RP GMA · TIME · [DAY/MID, where some days key the time] · RSVN/RSV · FROM (some days headed RSVN again) · TO · VEHICLE NO ·
//   DRIVER NAME · FLIGHT NO · REMARK · TRACKING TIME TAKEN / LANDED · STAFF'S NAME
// The legend above the header (CANCELATION NO CHARGE, PENDING RSVN, …) gives each status its colour; a booking's
// status is the colour of its RSVN cell. A booking row has a time and an RSVN, or a time and a from or to.

export const LIMO_SHEET_COLUMNS = 16 // A to P: the header row is at most 13 columns wide

export interface LimoSheetRow {
    /** The sheet row (1-based), for staff to find it. */
    line: number
    no: number | null
    time: string
    rsvn: string
    from: string
    to: string
    plate: string
    driver: string
    flight: string
    remark: string
    /** The RSVN cell's fill (#rrggbb): the limo status of that colour, if the workspace has one. */
    color: string | null
    /** A row of v1's export, as the API takes it (utils/limoV1.ts). */
    v1?: LimoV1Row
}
export interface LimoSheetDay { /** From v1's export, not a daily sheet. */ v1?: boolean; sheet: string; date: string; rows: LimoSheetRow[]; skipped: { line: number; reason: string; text: string }[] }

const text = (v: XlsxReadValue | undefined) => (v === null || v === undefined || typeof v === 'boolean' ? '' : String(v)).replace(/\s+/g, ' ').trim()
const head = (v: XlsxReadValue | undefined) => text(v).toUpperCase().replace(/[^A-Z' ]/g, '').trim()

/** TIME as typed: "1730", "0001", 2300 (a number when Excel kept it as one), or a real Excel time. */
function limoTime(v: XlsxReadValue | undefined): string | null {
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 2359) {
        const h = Math.floor(v / 100)
        const m = v % 100
        return h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null
    }
    if (typeof v === 'string' && /^\s*\d{3}\s*$/.test(v)) return ggmTime(`0${v.trim()}`)
    return ggmTime(v ?? null)
}

/** An RSVN: digits as typed; a number Excel kept as 85539900.0 → "85539900". */
function rsvn(v: XlsxReadValue | undefined): string {
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v).replace(/\.0+$/, '')
    return text(v)
}

/** Where each column is, from the header row's labels. */
function columns(header: XlsxReadValue[]): Record<string, number> | null {
    const at: Record<string, number> = {}
    header.forEach((cell, i) => {
        const h = head(cell)
        if (!h) return
        if (h === 'TIME' && at.time === undefined) at.time = i
        else if ((h === 'RSVN' || h === 'RSV') && at.rsvn === undefined) at.rsvn = i
        // Some days head the FROM column "RSVN" again.
        else if (h === 'FROM' || ((h === 'RSVN' || h === 'RSV') && at.rsvn !== undefined && at.from === undefined)) at.from = i
        else if (h === 'TO') at.to = i
        else if (h.startsWith('VEHICLE')) at.plate = i
        else if (h.startsWith('DRIVER') || h === 'NAME DRIVER') at.driver = i
        else if (h.startsWith('FLIGHT')) at.flight = i
        else if (h.startsWith('REMARK')) at.remark = i
        else if (h.startsWith('TRACKING')) at.tracking = i
        else if (h.startsWith('DAY')) at.daymid = i
    })
    return at.time !== undefined && at.rsvn !== undefined ? at : null
}

/** The bookings of each DDMMYYYY sheet. */
export function parseLimoSheets(sheets: XlsxReadSheet[]): LimoSheetDay[] {
    const days: LimoSheetDay[] = []
    for (const sheet of sheets) {
        const date = ggmSheetDate(sheet.name)
        if (!date) continue
        const day: LimoSheetDay = { sheet: sheet.name, date, rows: [], skipped: [] }
        const headerAt = sheet.rows.findIndex((cells) => ['NO', 'BIL'].includes(head(cells[0])))
        const at = headerAt >= 0 ? columns(sheet.rows[headerAt]!) : null
        if (!at) {
            day.skipped.push({ line: 0, reason: 'No header row (NO or BIL in column A, with TIME and RSVN)', text: sheet.name })
            days.push(day)
            continue
        }
        const cell = (cells: XlsxReadValue[], key: string) => (at[key] === undefined ? undefined : cells[at[key]!])
        for (let i = headerAt + 1; i < sheet.rows.length; i++) {
            const cells = sheet.rows[i]!
            // Some days key the time under DAY/MID and leave TIME empty or with a stray hour ("10").
            const typed = text(cell(cells, 'time'))
            const time = (typed.length <= 2 ? limoTime(cell(cells, 'daymid')) : null) ?? limoTime(cell(cells, 'time'))
            const row: LimoSheetRow = {
                line: i + 1,
                no: typeof cells[0] === 'number' ? cells[0] : null,
                time: time ?? '',
                rsvn: rsvn(cell(cells, 'rsvn')),
                from: text(cell(cells, 'from')),
                to: text(cell(cells, 'to')),
                plate: text(cell(cells, 'plate')),
                driver: text(cell(cells, 'driver')),
                flight: text(cell(cells, 'flight')).toUpperCase(),
                remark: [text(cell(cells, 'remark')), text(cell(cells, 'tracking'))].filter(Boolean).join(' · '),
                color: sheet.fills?.[i]?.[at.rsvn!] ?? null,
            }
            const keyed = row.rsvn || row.from || row.to
            if (time && keyed) {
                day.rows.push(row)
            } else if (keyed && typed) {
                day.skipped.push({ line: i + 1, reason: 'TIME is not a time', text: [typed, row.rsvn, row.from, row.to].filter(Boolean).join(' · ') })
            } else if (/\d{5,}/.test(row.rsvn)) {
                day.skipped.push({ line: i + 1, reason: 'No TIME', text: [row.rsvn, row.from, row.to].filter(Boolean).join(' · ') })
            }
        }
        days.push(day)
    }
    return days.sort((x, y) => x.date.localeCompare(y.date))
}
