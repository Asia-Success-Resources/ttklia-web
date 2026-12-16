// A small PDF writer with no dependencies, for the bus reports' "Save as PDF" (user, 16 Dec 2026: "follow the same
// style as excel instead of print from the web"). It lays out the very sheets the report's "Save as Excel" builds
// (utils/xlsx XlsxSheet): each sheet starts a new A4 landscape page; title cells in bold 12 pt, plain one-cell rows as
// notes, then the table: the header row bold on grey (#E5E7EB) with black borders (repeated on every page), rows with
// light grid lines, totals bold with black borders; numbers right-aligned in the sheet's formats (#,##0.00 for money,
// #,##0, dd/mm/yyyy). Column widths follow the sheet's Excel widths, scaled to the page. Fonts: the PDF built-in
// Helvetica and Helvetica-Bold (WinAnsi); characters outside it print as "?".
import type { XlsxCell, XlsxSheet, XlsxStyle } from './xlsx'

const PAGE_W = 842
const PAGE_H = 595
const MARGIN = 28
const FONT = 8
const LINE = 10
const PAD = 3

// Advance widths (1/1000 em) of characters 32–126 in Helvetica and Helvetica-Bold (Adobe AFM).
const W_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
    556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778,
    722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
    222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
    556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778,
    722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
    278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584]

/** Unicode → WinAnsi for the few characters outside Latin-1 that reports use. */
const WIN_ANSI: Record<string, number> = { '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '…': 0x85, '€': 0x80, '−': 0x2d }

function code(ch: string): number {
    const c = ch.codePointAt(0)!
    if (WIN_ANSI[ch] !== undefined) return WIN_ANSI[ch]!
    if ((c >= 32 && c <= 126) || (c >= 0xa0 && c <= 0xff)) return c
    return 63 // ?
}

function textWidth(text: string, bold: boolean, size: number): number {
    const table = bold ? W_BOLD : W_REG
    let w = 0
    for (const ch of text) {
        const c = code(ch)
        w += c >= 32 && c <= 126 ? table[c - 32]! : c === 0x97 ? 1000 : 556
    }
    return (w * size) / 1000
}

/** A PDF string literal: ( ) \ escaped, anything past ASCII as an octal WinAnsi code. */
function pdfString(text: string): string {
    let out = '('
    for (const ch of text) {
        const c = code(ch)
        if (c === 40 || c === 41 || c === 92) out += `\\${String.fromCharCode(c)}`
        else if (c > 126) out += `\\${c.toString(8).padStart(3, '0')}`
        else out += String.fromCharCode(c)
    }
    return `${out})`
}

/** Break text into lines that fit `width` (words first, then characters for a word too long). */
function wrap(text: string, width: number, bold: boolean, size: number): string[] {
    const lines: string[] = []
    for (const para of text.split('\n')) {
        let line = ''
        for (const word of para.split(' ')) {
            const next = line ? `${line} ${word}` : word
            if (textWidth(next, bold, size) <= width) {
                line = next
                continue
            }
            if (line) lines.push(line)
            line = ''
            let piece = ''
            for (const ch of word) {
                if (textWidth(piece + ch, bold, size) > width && piece) {
                    lines.push(piece)
                    piece = ''
                }
                piece += ch
            }
            line = piece
        }
        lines.push(line)
    }
    return lines
}

const num = (v: number, digits: number) => v.toLocaleString('en-MY', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const serialToDate = (serial: number) => new Date(Math.round((serial - 25569) * 86400000))
const two = (n: number) => String(n).padStart(2, '0')

/** The cell as the sheet shows it, and how it sits. */
function show(raw: XlsxCell['v'] | XlsxCell): { text: string; style?: XlsxStyle; right: boolean } {
    const cell: XlsxCell = raw !== null && typeof raw === 'object' ? raw : { v: raw }
    const s = cell.s
    const v = cell.v
    if (v === null || v === undefined || v === '') return { text: '', style: s, right: false }
    if (typeof v === 'number') {
        if (s === 'date' || s === 'month') {
            const d = serialToDate(v)
            const text = s === 'date' ? `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` : `${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`
            return { text, style: s, right: false }
        }
        if (s === 'money' || s === 'totalMoney' || s === 'cellMoney') return { text: num(v, 2), style: s, right: true }
        if (s === 'int' || s === 'totalInt' || s === 'cellInt') return { text: num(v, 0), style: s, right: true }
        return { text: String(v), style: s, right: true }
    }
    return { text: String(v), style: s, right: false }
}

const isHeader = (s?: XlsxStyle) => s === 'header' || s === 'headerCenter'
const isTotal = (s?: XlsxStyle) => s === 'total' || s === 'totalInt' || s === 'totalMoney'
const isBordered = (s?: XlsxStyle) => s === 'cell' || s === 'cellInt' || s === 'cellMoney'

class Pages {
    pages: string[][] = []
    y = 0
    newPage() {
        this.pages.push([])
        this.y = PAGE_H - MARGIN
    }
    get ops() {
        return this.pages[this.pages.length - 1]!
    }
    text(x: number, baseline: number, text: string, bold: boolean, size: number, grey = false) {
        if (!text) return
        this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${grey ? '0.35 0.35 0.35' : '0 0 0'} rg ${x.toFixed(2)} ${baseline.toFixed(2)} Td ${pdfString(text)} Tj ET`)
    }
    rect(x: number, top: number, w: number, h: number, fill: string | null, stroke: string | null) {
        const parts = [`${x.toFixed(2)} ${(top - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`]
        if (fill) this.ops.push(`${fill} rg ${parts[0]} f`)
        if (stroke) this.ops.push(`0.5 w ${stroke} RG ${parts[0]} S`)
    }
}

const GREY_FILL = '0.898 0.906 0.922' // #E5E7EB, the Excel header fill
const BLACK = '0 0 0'
const GRID = '0.82 0.835 0.86' // #D1D5DB

function layoutSheet(pdf: Pages, sheet: XlsxSheet) {
    pdf.newPage()
    const usable = PAGE_W - 2 * MARGIN
    const columns = Math.max(1, ...sheet.rows.map((r) => r.length))
    const excel = Array.from({ length: columns }, (_, i) => sheet.widths?.[i] ?? 12)
    const scale = usable / excel.reduce((a, b) => a + b, 0)
    const widths = excel.map((w) => w * scale)
    const xs = widths.reduce<number[]>((acc, w, i) => [...acc, acc[i]! + w], [MARGIN])

    let header: (XlsxCell['v'] | XlsxCell)[] | null = null
    let inTable = false

    const drawRow = (row: (XlsxCell['v'] | XlsxCell)[], repeat = false) => {
        const cells = row.map(show)
        const headerRow = cells.some((c) => isHeader(c.style))
        const totalRow = cells.some((c) => isTotal(c.style))
        const span = cells.length === 1 && !headerRow && !totalRow
        const lines = cells.map((c, i) => {
            const w = span ? usable : widths[i] ?? widths[widths.length - 1]!
            return wrap(c.text, w - 2 * PAD, headerRow || totalRow, FONT)
        })
        const h = Math.max(1, ...lines.map((l) => l.length)) * LINE + 2 * PAD
        if (pdf.y - h < MARGIN + 14) {
            pdf.newPage()
            if (header && !repeat && !headerRow) drawRow(header, true)
        }
        const top = pdf.y
        const count = span ? 1 : columns
        for (let i = 0; i < count; i++) {
            const c = cells[i]
            const x = xs[i]!
            const w = span ? usable : widths[i]!
            const bold = headerRow || totalRow
            if (headerRow) pdf.rect(x, top, w, h, GREY_FILL, BLACK)
            else if (c && (isTotal(c.style) || isBordered(c.style))) pdf.rect(x, top, w, h, null, BLACK)
            else pdf.rect(x, top, w, h, null, GRID)
            if (!c) continue
            lines[i]!.forEach((line, k) => {
                const tx = c.right ? x + w - PAD - textWidth(line, bold, FONT) : x + PAD
                pdf.text(tx, top - PAD - (k + 1) * LINE + 2.5, line, bold, FONT)
            })
        }
        pdf.y = top - h
    }

    for (const row of sheet.rows) {
        const cells = row.map(show)
        const filled = cells.filter((c) => c.text !== '')
        if (cells.some((c) => isHeader(c.style))) {
            header = row
            inTable = true
            pdf.y -= 2
            drawRow(row)
            continue
        }
        const title = filled.length > 0 && filled.every((c) => c.style === 'title')
        if (!filled.length && !cells.some((c) => isTotal(c.style))) {
            // A blank row ends the table and leaves a gap.
            inTable = false
            header = null
            pdf.y -= LINE / 2
            continue
        }
        if (title) {
            inTable = false
            header = null
            const text = filled.map((c) => c.text).join('  ')
            const lines = wrap(text, usable, true, 12)
            if (pdf.y - lines.length * 15 < MARGIN + 40) pdf.newPage()
            for (const line of lines) {
                pdf.text(MARGIN, pdf.y - 12, line, true, 12)
                pdf.y -= 15
            }
            pdf.y -= 2
            continue
        }
        if (!inTable && filled.length === 1 && cells[0]?.text && !cells[0].right) {
            // A note under the title.
            for (const line of wrap(cells[0].text, usable, false, FONT)) {
                if (pdf.y - LINE < MARGIN + 14) pdf.newPage()
                pdf.text(MARGIN, pdf.y - FONT, line, false, FONT, true)
                pdf.y -= LINE
            }
            pdf.y -= 3
            continue
        }
        drawRow(row)
    }
}

/** The sheets as one PDF document (bytes). */
export function pdfBytes(sheets: XlsxSheet[], title = ''): Uint8Array<ArrayBuffer> {
    const pdf = new Pages()
    for (const sheet of sheets) layoutSheet(pdf, sheet)
    const total = pdf.pages.length
    const stamp = new Date()
    const printed = `${two(stamp.getDate())}/${two(stamp.getMonth() + 1)}/${stamp.getFullYear()} ${two(stamp.getHours())}:${two(stamp.getMinutes())}`
    pdf.pages.forEach((ops, i) => {
        const right = `Page ${i + 1} of ${total}`
        ops.push(`BT /F1 7 Tf 0.45 0.45 0.45 rg ${MARGIN} ${MARGIN - 12} Td ${pdfString(`Report from TTKLIA system · ${printed}`)} Tj ET`)
        ops.push(`BT /F1 7 Tf 0.45 0.45 0.45 rg ${(PAGE_W - MARGIN - textWidth(right, false, 7)).toFixed(2)} ${MARGIN - 12} Td ${pdfString(right)} Tj ET`)
    })

    // Objects: 1 catalog, 2 page tree, 3 Helvetica, 4 Helvetica-Bold, 5 info, then a page and its content per page.
    const objects: string[] = []
    const kids = pdf.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')
    objects.push('<< /Type /Catalog /Pages 2 0 R >>')
    objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${total} >>`)
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    objects.push(`<< /Title ${pdfString(title)} /Producer (TTKLIA) >>`)
    pdf.pages.forEach((ops, i) => {
        const stream = ops.join('\n')
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`)
        objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    })

    // Every character written is ASCII (pdfString escapes the rest), so string lengths are byte offsets.
    let out = '%PDF-1.4\n'
    const offsets: number[] = []
    objects.forEach((body, i) => {
        offsets.push(out.length)
        out += `${i + 1} 0 obj\n${body}\nendobj\n`
    })
    const xref = out.length
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`
    return new TextEncoder().encode(out)
}

/** Save the sheets as `filename` (.pdf), laid out as the Excel export. */
export function downloadPdf(filename: string, sheets: XlsxSheet[]) {
    const blob = new Blob([pdfBytes(sheets, filename.replace(/\.pdf$/i, ''))], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}
