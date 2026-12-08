import type { XlsxReadSheet, XlsxReadValue } from '~/utils/xlsxRead'

// The GGM daily trip sheet (DAILY TRIP SYSTEM GGM <month>.xlsx): one sheet per day named DDMMYYYY, columns A to J
// (user, 9 Dec 2026: "Allow import until Column J as that's the column for total pax"):
//   A NO · B H/P NO · C Driver Name · D Vehicle Number · E Pick Up time · F Return time · G ROUTE (area) ·
//   H Pick Up Point · I REMARK · J PAX
// A trip row has a pick up time, a pick up point and a pax number. Headers, totals ("TOTAL TRIP") and the notes under
// them ("RETURN/1130" in Pax) are not trips; notes that look like trips are listed as skipped.

export const GGM_COLUMNS = 10 // A to J

export interface GgmRow {
    /** The sheet row (1-based), for staff to find it. */
    line: number
    no: number | null
    phone: string
    driver: string
    plate: string
    pickup: string
    ret: string | null
    area: string
    point: string
    remark: string
    pax: number
}
export interface GgmDay { sheet: string; date: string; rows: GgmRow[]; skipped: { line: number; reason: string; text: string }[] }

/** "15072026" → "2026-07-15"; null when the name is not a real DDMMYYYY date. */
export function ggmSheetDate(name: string): string | null {
    const m = /^\s*(\d{2})(\d{2})(\d{4})\s*$/.exec(name)
    if (!m) return null
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
    const date = new Date(Date.UTC(y, mo - 1, d))
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null
    return `${m[3]}-${m[2]}-${m[1]}`
}

const text = (v: XlsxReadValue) => (v === null || v === undefined || typeof v === 'boolean' ? '' : String(v)).replace(/\s+/g, ' ').trim()

/** A time cell as HH:MM: Excel's fraction of a day (or a date-time), or text such as 9.30, 0930, 9:30 AM, 2PM. */
export function ggmTime(v: XlsxReadValue): string | null {
    let minutes: number | null = null
    if (typeof v === 'number') {
        minutes = Math.round((v - Math.floor(v)) * 1440) % 1440
    } else if (typeof v === 'string') {
        const m = /^\s*(\d{1,2})(?:[:.](\d{2})|(\d{2}))?\s*(AM|PM|A\.M\.|P\.M\.)?\s*$/i.exec(v)
        if (m) {
            let h = Number(m[1])
            const mm = Number(m[2] ?? m[3] ?? 0)
            const ap = m[4]?.toUpperCase().replace(/\./g, '')
            if (ap === 'PM' && h < 12) h += 12
            if (ap === 'AM' && h === 12) h = 0
            if (h < 24 && mm < 60) minutes = h * 60 + mm
        }
    }
    if (minutes === null) return null
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** H/P No as typed. A number lost its leading 0 in Excel (143362232): put it back. */
function phone(v: XlsxReadValue): string {
    if (typeof v === 'number') {
        const s = String(Math.round(v))
        return s.startsWith('1') ? `0${s}` : s
    }
    return text(v)
}

function pax(v: XlsxReadValue): number | null {
    if (typeof v === 'number') return Number.isInteger(v) && v >= 0 ? v : null
    if (typeof v === 'string' && /^\s*\d{1,2}\s*$/.test(v)) return Number(v)
    return null
}

/** The trip rows of each DDMMYYYY sheet. */
export function parseGgmSheets(sheets: XlsxReadSheet[]): GgmDay[] {
    const days: GgmDay[] = []
    for (const sheet of sheets) {
        const date = ggmSheetDate(sheet.name)
        if (!date) continue
        const day: GgmDay = { sheet: sheet.name, date, rows: [], skipped: [] }
        sheet.rows.forEach((cells, i) => {
            const [a, b, c, d, e, f, g, h, rem, j] = cells
            const pickup = ggmTime(e ?? null)
            const point = text(h ?? null)
            const count = pax(j ?? null)
            if (pickup && point && count !== null) {
                day.rows.push({
                    line: i + 1, no: typeof a === 'number' ? a : null, phone: phone(b ?? null), driver: text(c ?? null),
                    plate: text(d ?? null), pickup, ret: ggmTime(f ?? null), area: text(g ?? null), point,
                    remark: text(rem ?? null), pax: count,
                })
            } else if ((pickup || text(e ?? null)) && point && text(j ?? null).toUpperCase() !== 'PAX' && text(a ?? null).toUpperCase() !== 'NO') {
                // Looks like a trip but cannot be one: say why, so staff can fix the sheet.
                const reason = !pickup ? 'Pick up time (E) is not a time' : 'Pax (J) is not a whole number'
                day.skipped.push({ line: i + 1, reason, text: [text(c ?? null), text(d ?? null), point, text(j ?? null)].filter(Boolean).join(' · ') })
            }
        })
        days.push(day)
    }
    return days.sort((x, y) => x.date.localeCompare(y.date))
}

/** Split a day's request rows into parts whose JSON stays under the WAF's 8 KB body limit. */
export function underBodyLimit<T>(rows: T[], wrap: (part: T[]) => unknown, limit = 7000): T[][] {
    const parts: T[][] = []
    let part: T[] = []
    for (const row of rows) {
        part.push(row)
        if (part.length > 1 && JSON.stringify(wrap(part)).length > limit) {
            part.pop()
            parts.push(part)
            part = [row]
        }
    }
    if (part.length) parts.push(part)
    return parts
}
