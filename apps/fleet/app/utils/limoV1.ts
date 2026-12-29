import type { XlsxReadSheet, XlsxReadValue } from '~/utils/xlsxRead'
import { ggmTime } from '~/utils/ggmSheet'
import type { LimoSheetDay } from '~/utils/limoSheet'

// The v1 system's booking export (Reports, bookings.xlsx; user, 29 Dec 2026): one sheet, one booking per row, found by
// its headings, so v1's daily export (no Commission column) reads too:
//   Refn · Date · Phone Number · Driver Name · Plate Number · Pax · Pick Up Time · Return Time · From Zone ·
//   From Address · Destination Zone · Destination Address · Additional Charges (Tax Excl) · Total Charges (Tax Incl) ·
//   Commission · Remarks
// v1 writes dates as YYYY-MM-DD and times as HH:MM:SS text; a file saved again in Excel may have real dates and times.
// The last row is "Grand Total" (under Additional Charges) with the sum of Total Charges.

export const LIMO_V1_COLUMNS = 20

/** What the API takes for a row (POST …/fleet/bookings/import-v1). */
export type LimoV1Row = [string, string, string, string, number, string, string | null, string, string, string, string, number, number, number, string, number]
export interface LimoV1File { days: (LimoSheetDay & { v1: true })[]; /** Rows with no readable date. */ undated: { line: number; text: string }[]; count: number; total: number; grandTotal: number | null }

const text = (v: XlsxReadValue | undefined) => (v === null || v === undefined || typeof v === 'boolean' ? '' : String(v)).replace(/\s+/g, ' ').trim()
const head = (v: XlsxReadValue | undefined) => text(v).toLowerCase()

const HEADS = {
    refn: 'refn', date: 'date', phone: 'phone number', driver: 'driver name', plate: 'plate number', pax: 'pax', pickup: 'pick up time', ret: 'return time',
    fromZone: 'from zone', from: 'from address', toZone: 'destination zone', to: 'destination address', extra: 'additional charges (tax excl)', total: 'total charges (tax incl)',
    commission: 'commission', remarks: 'remarks',
} as const

function columns(rows: XlsxReadValue[][]): { at: number; col: Record<keyof typeof HEADS, number> } | null {
    const at = rows.findIndex((cells) => cells.some((c) => head(c) === HEADS.refn) && cells.some((c) => head(c) === HEADS.total))
    if (at < 0) return null
    const heads = rows[at]!.map(head)
    const col = Object.fromEntries(Object.entries(HEADS).map(([key, label]) => [key, heads.indexOf(label)])) as Record<keyof typeof HEADS, number>
    return col.date >= 0 && col.pickup >= 0 ? { at, col } : null
}

/** YYYY-MM-DD from v1's text, DD/MM/YYYY, or Excel's day number; null when it is not a real date. */
function v1Date(v: XlsxReadValue | undefined): string | null {
    let ymd: [number, number, number] | null = null
    if (typeof v === 'number' && v > 36526 && v < 73051) { // years 2000 to 2099
        const d = new Date(Math.floor(v - 25569) * 86_400_000)
        ymd = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]
    } else if (typeof v === 'string') {
        const iso = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(v)
        const dmy = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(v)
        if (iso) ymd = [Number(iso[1]), Number(iso[2]), Number(iso[3])]
        else if (dmy) ymd = [Number(dmy[3]), Number(dmy[2]), Number(dmy[1])]
    }
    if (!ymd) return null
    const back = new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2]))
    if (back.getUTCMonth() !== ymd[1] - 1 || back.getUTCDate() !== ymd[2]) return null
    return back.toISOString().slice(0, 10)
}

/** HH:MM from v1's HH:MM:SS, or anything the daily sheets' times can be. */
const v1Time = (v: XlsxReadValue | undefined) => ggmTime(typeof v === 'string' ? v.replace(/^(\s*\d{1,2}:\d{2}):\d{2}(\.\d+)?/, '$1') : (v ?? null))

/** Excel drops the leading 0 (or +) of a phone number it kept as a number. */
function v1Phone(v: XlsxReadValue | undefined): string {
    if (typeof v !== 'number') return text(v).slice(0, 20)
    const s = String(Math.round(v))
    return s.startsWith('60') ? `+${s}` : s.startsWith('1') ? `0${s}` : s
}

/** An amount in ringgit; empty is 0, anything else that is not an amount is null. */
function amount(v: XlsxReadValue | undefined): number | null {
    if (text(v) === '') return 0
    const n = Number(typeof v === 'string' ? v.replace(/,/g, '') : v)
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

/** The export's bookings by day, or null when the file is not a v1 export. */
export function parseLimoV1(sheets: XlsxReadSheet[]): LimoV1File | null {
    for (const sheet of sheets) {
        const found = columns(sheet.rows)
        if (!found) continue
        const { at, col } = found
        const file: LimoV1File = { days: [], undated: [], count: 0, total: 0, grandTotal: null }
        const days = new Map<string, LimoSheetDay & { v1: true }>()
        const seen = new Map<string, number>()
        for (let i = at + 1; i < sheet.rows.length; i++) {
            const cells = sheet.rows[i]!
            const cell = (key: keyof typeof HEADS) => (col[key] < 0 ? undefined : cells[col[key]])
            const label = cells.findIndex((c) => head(c) === 'grand total')
            if (label >= 0) {
                file.grandTotal = amount(cells[label + 1])
                continue
            }
            const words = [text(cell('refn')), text(cell('date')), text(cell('driver')), text(cell('plate')), text(cell('from')) || text(cell('fromZone')), text(cell('to')) || text(cell('toZone'))].filter(Boolean).join(' · ')
            if (!words) continue
            file.count++
            const total = amount(cell('total'))
            file.total += total ?? 0
            const date = v1Date(cell('date'))
            if (!date) {
                file.undated.push({ line: i + 1, text: words })
                continue
            }
            if (!days.has(date)) days.set(date, { sheet: sheet.name, date, rows: [], skipped: [], v1: true })
            const day = days.get(date)!
            const pickup = v1Time(cell('pickup'))
            const extra = amount(cell('extra'))
            const commission = amount(cell('commission'))
            const pax = text(cell('pax')) === '' ? 1 : Number(cell('pax'))
            const refn = text(cell('refn'))
            const reason = !pickup ? 'No Pick Up Time, or not a time'
                : total === null || extra === null || commission === null ? 'A charge is not an amount'
                    : !Number.isInteger(pax) || pax < 0 || pax > 127 ? 'Pax is not a whole number'
                        : refn.length > 40 ? 'Refn is longer than 40 characters' : null
            if (reason) {
                day.skipped.push({ line: i + 1, reason, text: words })
                continue
            }
            const from = [text(cell('fromZone')), text(cell('from'))]
            const to = [text(cell('toZone')), text(cell('to'))]
            // Which one it is of the rows the API would take for the same booking: letters and digits only, as it compares them.
            const same = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
            const key = `${date}|${same(refn) || [pickup, same(from[1] || from[0]!), same(to[1] || to[0]!)].join('|')}`
            const nth = seen.get(key) ?? 0
            seen.set(key, nth + 1)
            const plate = text(cell('plate'))
            const driver = text(cell('driver'))
            const remark = text(cell('remarks'))
            const both = ([zone, address]: string[]) => [...new Set([zone, address].filter(Boolean))].join(' · ')
            day.rows.push({
                line: i + 1, no: null, time: pickup!, rsvn: refn, from: both(from), to: both(to), plate, driver, flight: '', remark, color: null,
                v1: [refn, v1Phone(cell('phone')), driver.slice(0, 255), plate.slice(0, 40), pax, pickup!, v1Time(cell('ret')), from[0]!.slice(0, 255), from[1]!.slice(0, 255),
                    to[0]!.slice(0, 255), to[1]!.slice(0, 255), extra!, total!, commission!, remark.slice(0, 500), nth],
            })
        }
        file.days = [...days.values()].sort((x, y) => x.date.localeCompare(y.date))
        return file
    }
    return null
}
