// A small .xlsx reader with no dependencies (the bus app's utils/xlsx.ts writes them): unzips the workbook with the
// browser's DecompressionStream and reads the cells of the sheets asked for. Values come back as Excel keeps them:
// text, or a number (times and dates are numbers: a time is the fraction of a day). Formulas give their saved value.
// Text keeps every character as typed (accents, Chinese, "=+60 …", "&"): it is read from the XML, not re-typed.

export type XlsxReadValue = string | number | boolean | null
// `fills`, when asked for: each cell's solid fill colour as #rrggbb (null: no fill, or a theme/indexed colour).
export interface XlsxReadSheet { name: string; rows: XlsxReadValue[][]; fills?: (string | null)[][] }

interface ZipEntry { name: string; method: number; size: number; offset: number }

function zipEntries(buf: ArrayBuffer): Map<string, ZipEntry> {
    const view = new DataView(buf)
    // End of central directory: the last record whose signature is 0x06054b50 (a comment may follow it).
    let eocd = -1
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65535); i--) {
        if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
    }
    if (eocd < 0) throw new Error('This is not an .xlsx file (not a zip).')
    const count = view.getUint16(eocd + 10, true)
    let p = view.getUint32(eocd + 16, true)
    const decoder = new TextDecoder()
    const out = new Map<string, ZipEntry>()
    for (let n = 0; n < count; n++) {
        if (view.getUint32(p, true) !== 0x02014b50) break
        const method = view.getUint16(p + 10, true)
        const size = view.getUint32(p + 20, true)
        const nameLen = view.getUint16(p + 28, true)
        const extraLen = view.getUint16(p + 30, true)
        const commentLen = view.getUint16(p + 32, true)
        const offset = view.getUint32(p + 42, true)
        const name = decoder.decode(new Uint8Array(buf, p + 46, nameLen))
        out.set(name, { name, method, size, offset })
        p += 46 + nameLen + extraLen + commentLen
    }
    return out
}

async function zipText(buf: ArrayBuffer, entry: ZipEntry | undefined): Promise<string | null> {
    if (!entry) return null
    const view = new DataView(buf)
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true)
    const data = new Uint8Array(buf, start, entry.size)
    if (entry.method === 0) return new TextDecoder().decode(data)
    if (entry.method !== 8) throw new Error(`Unsupported compression in ${entry.name}`)
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return await new Response(stream).text()
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')
/** Elements by local name, whatever prefix the file uses (x:sheet or sheet). */
const byName = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name))

/** Text of a shared string or inline string: its <t>, or its rich runs' <t>s, without phonetic hints (<rPh>). */
function richText(el: Element): string {
    let s = ''
    for (const t of byName(el, 't')) {
        if (t.parentElement && t.parentElement.localName === 'rPh') continue
        s += t.textContent ?? ''
    }
    return s
}

/** Column letters of a cell reference as a 0-based index: "J12" → 9. */
function colIndex(ref: string): number {
    let n = 0
    for (const ch of ref) {
        const c = ch.charCodeAt(0)
        if (c < 65 || c > 90) break
        n = n * 26 + (c - 64)
    }
    return n - 1
}

/** The solid fill colour of each cell style (cellXfs index), as #rrggbb; null when it has none or not as RGB. */
function styleFills(stylesXml: string | null): (string | null)[] {
    if (!stylesXml) return []
    const doc = xml(stylesXml)
    const fills = byName(byName(doc, 'fills')[0] ?? doc.documentElement, 'fill').map((fill) => {
        const pattern = byName(fill, 'patternFill')[0]
        if (!pattern || pattern.getAttribute('patternType') !== 'solid') return null
        const rgb = byName(pattern, 'fgColor')[0]?.getAttribute('rgb')
        return rgb && /^[0-9a-f]{8}$/i.test(rgb) ? `#${rgb.slice(2).toLowerCase()}` : null
    })
    const xfs = byName(doc, 'cellXfs')[0]
    return xfs ? byName(xfs, 'xf').map((xf) => fills[Number(xf.getAttribute('fillId') ?? 0)] ?? null) : []
}

/**
 * The sheets of an .xlsx file whose name passes `want`, each as rows of the first `maxCols` columns (row i of the
 * result is sheet row i + 1). Sheets are read in workbook order. With `withFills`, each sheet also has its cells' fill
 * colours (the limo sheet keeps a booking's status as the row's colour).
 */
export async function readXlsx(file: Blob, want: (name: string) => boolean, maxCols: number, withFills = false): Promise<XlsxReadSheet[]> {
    const buf = await file.arrayBuffer()
    const zip = zipEntries(buf)
    const book = await zipText(buf, zip.get('xl/workbook.xml'))
    if (!book) throw new Error('This file has no workbook in it.')
    const rels = xml((await zipText(buf, zip.get('xl/_rels/workbook.xml.rels'))) ?? '<Relationships/>')
    const target = new Map(byName(rels, 'Relationship').map(r => [r.getAttribute('Id') ?? '', r.getAttribute('Target') ?? '']))
    const sharedXml = await zipText(buf, zip.get('xl/sharedStrings.xml'))
    const shared = sharedXml ? byName(xml(sharedXml), 'si').map(richText) : []
    const xfFill = withFills ? styleFills(await zipText(buf, zip.get('xl/styles.xml'))) : []

    const sheets: XlsxReadSheet[] = []
    for (const sheet of byName(xml(book), 'sheet')) {
        const name = sheet.getAttribute('name') ?? ''
        if (!want(name)) continue
        const rid = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? sheet.getAttribute('r:id') ?? ''
        let path = target.get(rid) ?? ''
        path = path.startsWith('/') ? path.slice(1) : `xl/${path}`
        const text = await zipText(buf, zip.get(path))
        if (!text) continue
        const rows: XlsxReadValue[][] = []
        const fills: (string | null)[][] = []
        for (const row of byName(xml(text), 'row')) {
            const r = Number(row.getAttribute('r')) - 1
            if (!(r >= 0)) continue
            const cells: XlsxReadValue[] = Array(maxCols).fill(null)
            const colours: (string | null)[] = Array(maxCols).fill(null)
            for (const c of byName(row, 'c')) {
                const col = colIndex(c.getAttribute('r') ?? '')
                if (col < 0 || col >= maxCols) continue
                if (withFills) colours[col] = xfFill[Number(c.getAttribute('s') ?? 0)] ?? null
                const type = c.getAttribute('t')
                const v = byName(c, 'v')[0]?.textContent ?? null
                if (type === 's') cells[col] = v === null ? null : (shared[Number(v)] ?? null)
                else if (type === 'inlineStr') cells[col] = richText(c)
                else if (type === 'str') cells[col] = v
                else if (type === 'b') cells[col] = v === '1'
                else if (type === 'e') cells[col] = null
                else cells[col] = v === null || v === '' ? null : Number(v)
            }
            rows[r] = cells
            fills[r] = colours
        }
        for (let i = 0; i < rows.length; i++) rows[i] ??= Array(maxCols).fill(null)
        if (withFills) for (let i = 0; i < rows.length; i++) fills[i] ??= Array(maxCols).fill(null)
        sheets.push(withFills ? { name, rows, fills } : { name, rows })
    }
    return sheets
}
