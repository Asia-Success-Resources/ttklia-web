// A small .xlsx writer with no dependencies: worksheets of rows, a few cell styles (title, bold bordered header,
// numbers, money, bold totals), column widths. Strings are inline, the zip is stored (not compressed), which Excel,
// LibreOffice and Google Sheets all open. Used by the bus reports' "Save as Excel".

export type XlsxStyle = 'title' | 'header' | 'int' | 'money' | 'total' | 'totalInt' | 'totalMoney'
    | 'cell' | 'cellInt' | 'cellMoney' | 'date' | 'month' | 'headerCenter' | 'middle'
export type XlsxValue = string | number | null | undefined
/** `link`: the index of a sheet in the workbook; the cell becomes a link to that sheet's A1. `f`: a formula (no `=`),
 * `v` then is only the cached value. Dates: pass the Excel serial (xlsxDate) with style date or month. */
export interface XlsxCell { v: XlsxValue; s?: XlsxStyle; link?: number; f?: string }
export type XlsxRow = (XlsxValue | XlsxCell)[]
/** `merges`: ranges such as 'D3:E3'; `heights`: row number (1-based) → height in points; `filter`: a range such as
 * 'A1:Q140' that gets Excel's filter dropdowns on its first row; `freezeRows`: rows kept in view when scrolling. */
export interface XlsxSheet {
    name: string; rows: XlsxRow[]; widths?: number[]; merges?: string[]; heights?: Record<number, number>
    filter?: string; freezeRows?: number
}

/** The filter range over a sheet's header row and every row under it (`columns` wide). */
export const xlsxFilterRange = (columns: number, rows: number) => `A1:${colName(columns - 1)}${Math.max(rows, 1)}`

/** A YYYY-MM-DD day as an Excel date serial (days since 30/12/1899). */
export const xlsxDate = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 86400000 + 25569

// cellXfs order in styles.xml below; 0 is the default.
const STYLE_ID: Record<XlsxStyle, number> = { title: 1, header: 2, int: 3, money: 4, total: 5, totalInt: 6, totalMoney: 7,
    cell: 9, cellInt: 10, cellMoney: 11, date: 12, month: 13, headerCenter: 14, middle: 15 }
const LINK_STYLE = 8

const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
        // characters XML 1.0 does not allow
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

function colName(i: number): string {
    let s = ''
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
    return s
}

/** Excel sheet names: at most 31 characters, none of []:*?/\, unique in the workbook. */
function sheetNames(names: string[]): string[] {
    const used = new Set<string>()
    return names.map((raw) => {
        const base = (raw.replace(/[[\]:*?/\\]/g, ' ').trim() || 'Sheet').slice(0, 31)
        let name = base
        for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base.slice(0, 31 - String(k).length - 1)} ${k}`
        used.add(name.toLowerCase())
        return name
    })
}

function sheetXml(sheet: XlsxSheet, index: number, names: string[]): string {
    const links: string[] = []
    const cols = sheet.widths?.length
        ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
        : ''
    const rows = sheet.rows.map((row, r) => {
        const cells = row.map((raw, c) => {
            const cell: XlsxCell = raw !== null && typeof raw === 'object' ? raw : { v: raw }
            const ref = `${colName(c)}${r + 1}`
            const linked = cell.link !== undefined && names[cell.link] !== undefined
            if (linked) links.push(`<hyperlink ref="${ref}" location="${esc(`'${names[cell.link!]!.replace(/'/g, "''")}'!A1`)}" display="${esc(String(cell.v ?? ''))}"/>`)
            const s = cell.s ? ` s="${STYLE_ID[cell.s]}"` : linked ? ` s="${LINK_STYLE}"` : ''
            if (cell.f) {
                const cached = typeof cell.v === 'number' && Number.isFinite(cell.v) ? `<v>${cell.v}</v>` : ''
                return `<c r="${ref}"${s}><f>${esc(cell.f)}</f>${cached}</c>`
            }
            if (cell.v === null || cell.v === undefined || cell.v === '') return cell.s ? `<c r="${ref}"${s}/>` : ''
            if (typeof cell.v === 'number' && Number.isFinite(cell.v)) return `<c r="${ref}"${s}><v>${cell.v}</v></c>`
            return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(String(cell.v))}</t></is></c>`
        })
        const ht = sheet.heights?.[r + 1]
        return `<row r="${r + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells.join('')}</row>`
    })
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + `<sheetViews><sheetView workbookViewId="0"${index === 0 ? ' tabSelected="1"' : ''}>`
        + (sheet.freezeRows ? `<pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/>` : '')
        + '</sheetView></sheetViews>'
        + `${cols}<sheetData>${rows.join('')}</sheetData>`
        + (sheet.filter ? `<autoFilter ref="${sheet.filter}"/>` : '')
        + (sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '')
        + (links.length ? `<hyperlinks>${links.join('')}</hyperlinks>` : '')
        + '</worksheet>'
}

const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>'
    + '<numFmt numFmtId="166" formatCode="mmm-yy"/></numFmts>'
    + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="11"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="13"/><name val="Calibri"/></font>'
    + '<font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFE5E7EB"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'
    + '<border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right>'
    + '<top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="16">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' // 0 default
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' // 1 title
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1">'
    + '<alignment vertical="center" wrapText="1"/></xf>' // 2 header: bold, bordered, grey
    + '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' // 3 int
    + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' // 4 money
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>' // 5 total
    + '<xf numFmtId="3" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyNumberFormat="1"/>' // 6
    + '<xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyNumberFormat="1"/>' // 7
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' // 8 link
    // 9–13: bordered, centred body cells (text, int, money, date dd/mm/yyyy, month mmm-yy)
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
    + '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
    + '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
    + '<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">'
    + '<alignment horizontal="center" vertical="center" wrapText="1"/></xf>' // 14 header, centred, no fill (LTH Revenue)
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>' // 15 middle: a cell merged down
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'

// ---- zip (stored) ----------------------------------------------------------------------------------------------
const CRC_TABLE = (() => {
    const t = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
        let c = n
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        t[n] = c >>> 0
    }
    return t
})()
function crc32(data: Uint8Array): number {
    let c = 0xffffffff
    for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
}

function zip(files: { name: string; data: Uint8Array }[]): Blob {
    const enc = new TextEncoder()
    const parts: Uint8Array[] = []
    const central: Uint8Array[] = []
    let offset = 0
    for (const f of files) {
        const name = enc.encode(f.name)
        const crc = crc32(f.data)
        const local = new DataView(new ArrayBuffer(30))
        local.setUint32(0, 0x04034b50, true)
        local.setUint16(4, 20, true)
        local.setUint16(6, 0x0800, true) // UTF-8 names
        local.setUint16(8, 0, true) // stored
        local.setUint32(14, crc, true)
        local.setUint32(18, f.data.length, true)
        local.setUint32(22, f.data.length, true)
        local.setUint16(26, name.length, true)
        parts.push(new Uint8Array(local.buffer), name, f.data)

        const dir = new DataView(new ArrayBuffer(46))
        dir.setUint32(0, 0x02014b50, true)
        dir.setUint16(4, 20, true)
        dir.setUint16(6, 20, true)
        dir.setUint16(8, 0x0800, true)
        dir.setUint32(16, crc, true)
        dir.setUint32(20, f.data.length, true)
        dir.setUint32(24, f.data.length, true)
        dir.setUint16(28, name.length, true)
        dir.setUint32(42, offset, true)
        central.push(new Uint8Array(dir.buffer), name)
        offset += 30 + name.length + f.data.length
    }
    const size = central.reduce((n, p) => n + p.length, 0)
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true)
    end.setUint16(8, files.length, true)
    end.setUint16(10, files.length, true)
    end.setUint32(12, size, true)
    end.setUint32(16, offset, true)
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
}

/** The workbook as an .xlsx Blob. */
export function buildXlsx(sheets: XlsxSheet[]): Blob {
    const enc = new TextEncoder()
    const names = sheetNames(sheets.map((s) => s.name))
    const files: { name: string; data: Uint8Array }[] = [
        {
            name: '[Content_Types].xml',
            data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                + '<Default Extension="xml" ContentType="application/xml"/>'
                + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
                + '</Types>'),
        },
        {
            name: '_rels/.rels',
            data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                + '</Relationships>'),
        },
        {
            name: 'xl/workbook.xml',
            data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                + '<bookViews><workbookView showSheetTabs="1" tabRatio="800" activeTab="0" firstSheet="0"/></bookViews><sheets>'
                + names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
                + '</sheets>'
                // Excel keeps each sheet's filter range as a hidden name.
                + (sheets.some((sh) => sh.filter)
                    ? `<definedNames>${sheets.map((sh, i) => sh.filter
                        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(`'${names[i]!.replace(/'/g, "''")}'!${sh.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}`)}</definedName>`
                        : '').join('')}</definedNames>`
                    : '')
                + '</workbook>'),
        },
        {
            name: 'xl/_rels/workbook.xml.rels',
            data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
                + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
                + '</Relationships>'),
        },
        { name: 'xl/styles.xml', data: enc.encode(STYLES) },
        ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(sheetXml(s, i, names)) })),
    ]
    return zip(files)
}

/** Build the workbook and hand it to the browser as a download. */
export function downloadXlsx(filename: string, sheets: XlsxSheet[]): void {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(buildXlsx(sheets))
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
