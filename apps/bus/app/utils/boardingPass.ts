import { encode } from 'uqr'
import type { PrintedTicket } from '~/composables/useBoardingPassPrint'

// The kiosk's boarding pass, drawn in the browser for the counter (user, 3 Dec 2026: "v3 system will use the kiosk
// style layout"). A line-by-line port of hardware-config/ticket-print/src/layout.rs (the TBS boarding pass the kiosk
// agent prints): same positions in the sample's units (577 × 222), same Liberation Sans faces and sizes, same
// shrink-to-fit, underlines, stub, and QR (version 5, level H, the "tt" mark in the middle). Drawn landscape at the
// printer's 8 dots/mm (576 dots high = the 72 mm printable width), then turned a quarter clockwise as the agent turns
// it, so it prints down the 80 mm roll. Keep in step with layout.rs.
// The assets are copies of ticket-print/assets: public/fonts/LiberationSans-*.ttf, public/img/ticket-logo.png,
// public/img/ticket-qr-logo.png.

const SAMPLE_W = 577
const SAMPLE_H = 222
export const BP_HEIGHT = 576
export const BP_WIDTH = Math.floor((SAMPLE_W * BP_HEIGHT) / SAMPLE_H + 0.5)
const S = BP_HEIGHT / SAMPLE_H

type Face = 'regular' | 'bold' | 'bolditalic'
interface Style { face: Face; size: number; underline?: boolean }
const st = (face: Face, size: number): Style => ({ face, size })
// All bold and none under 7 units: thin or smaller strokes break up on the thermal print (user, 27 Dec 2026).
const HEADER = st('bold', 9.0)
const SMALL = st('bold', 7.5)
const TINY = st('bold', 7.0)
const LABEL = st('bold', 10.0)
const LABEL_B = st('bold', 10.0)
const OPERATOR = st('bold', 14.0)
const ROUTE = st('bold', 13.0)
const FEES = st('bold', 7.0)
const GATE = st('bold', 14.5)
const TYPE = st('bold', 17.0)
const STUB = st('bold', 7.5)
const STUB_BIG = st('bold', 9.0)
const LOUNGE = st('bold', 9.5)
const under = (s: Style): Style => ({ ...s, underline: true })

const L = 16.0
const SAMPLE_L = 73.0
const RIGHT = 503.0
const PERF_X = 507.0
// The QR's square, as the kiosks' (ticket-print layout.rs): 5 dots a module, about 23 mm. Was 4 dots; the thermal print left
// some codes unreadable. It keeps the smaller code's gap to the perforation, about 6 mm. Text level with it stops at QR_LEFT.
const QR_SIZE = 72.0
const QR_X = PERF_X - 17.9 - QR_SIZE
const QR_LEFT = QR_X - 6.0
const x = (sx: number) => L + ((sx - SAMPLE_L) * (RIGHT - L)) / (RIGHT - SAMPLE_L)
const w = (sw: number) => (sw * (RIGHT - L)) / (RIGHT - SAMPLE_L)

// ab_glyph's PxScale is the font's ascent-to-descent height; Liberation Sans' is 2288/2048 of its em.
const EM_PER_SCALE = 2048 / 2288
export const FAMILY = 'TtkliaTicket'

let assets: Promise<{ logo: HTMLImageElement; qrLogo: HTMLImageElement }> | null = null
function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = reject
        img.src = src
    })
}
/** Fonts and logos, loaded once (also used by utils/tourReceipt.ts). */
export function loadAssets() {
    assets ??= (async () => {
        const faces = [
            new FontFace(FAMILY, 'url(/fonts/LiberationSans-Regular.ttf)', { weight: '400', style: 'normal' }),
            new FontFace(FAMILY, 'url(/fonts/LiberationSans-Bold.ttf)', { weight: '700', style: 'normal' }),
            new FontFace(FAMILY, 'url(/fonts/LiberationSans-BoldItalic.ttf)', { weight: '700', style: 'italic' }),
        ]
        await Promise.all(faces.map(async (f) => document.fonts.add(await f.load())))
        const [logo, qrLogo] = await Promise.all([loadImage('/img/ticket-logo.png'), loadImage('/img/ticket-qr-logo.png')])
        return { logo, qrLogo }
    })()
    return assets
}

class Canvas {
    constructor(public ctx: CanvasRenderingContext2D) {}

    private font(style: Style) {
        const px = style.size * S * EM_PER_SCALE
        const weight = style.face === 'regular' ? 400 : 700
        const italic = style.face === 'bolditalic' ? 'italic ' : ''
        return `${italic}${weight} ${px}px ${FAMILY}`
    }

    measure(style: Style, text: string): number {
        this.ctx.font = this.font(style)
        return this.ctx.measureText(text).width / S
    }

    /** Text with its left end at `x` and baseline at `baseline` (units); returns its width in units. */
    text(style: Style, tx: number, baseline: number, text: string): number {
        const c = this.ctx
        c.font = this.font(style)
        c.textBaseline = 'alphabetic'
        c.fillStyle = '#000'
        c.fillText(text, tx * S, baseline * S)
        const width = c.measureText(text).width
        if (style.underline && width > 0) {
            const t = Math.max(1, Math.round(0.07 * style.size * S))
            c.fillRect(Math.round(tx * S), Math.round((baseline + 0.14 * style.size) * S), Math.round(width), t)
        }
        return width / S
    }

    fit(style: Style, maxW: number, text: string): Style {
        const width = this.measure(style, text)
        return width > maxW && width > 0 ? { ...style, size: (style.size * maxW) / width } : style
    }

    textFit(style: Style, tx: number, baseline: number, maxW: number, text: string): number {
        return this.text(this.fit(style, maxW, text), tx, baseline, text)
    }

    /** Text turned a quarter clockwise (reading top to bottom), its turned line's left edge at `x`, starting at `y`. */
    textDown(style: Style, tx: number, ty: number, maxLen: number, text: string) {
        const s = this.fit(style, maxLen, text)
        const c = this.ctx
        // Liberation Sans' hhea ascent 1854 and descent 434 of its 2288 height, as ab_glyph scales them.
        const ascent = (s.size * S * 1854) / 2288
        const descent = (s.size * S * 434) / 2288
        c.save()
        // A line drawn at (1, ascent + 1) then turned clockwise: its top lands at the right, its start at the top.
        c.translate(Math.round(tx * S) + Math.ceil(ascent + descent) + 2, Math.round(ty * S))
        c.rotate(Math.PI / 2)
        this.text(s, 1 / S, (ascent + 1) / S, text)
        c.restore()
    }

    rect(rx: number, ry: number, rw: number, rh: number) {
        this.ctx.fillStyle = '#000'
        this.ctx.fillRect(Math.round(rx * S), Math.round(ry * S), Math.max(1, Math.round(rw * S)), Math.max(1, Math.round(rh * S)))
    }

    image(img: HTMLImageElement, ix: number, iy: number, iw: number) {
        const tw = Math.max(1, Math.round(iw * S))
        const th = Math.max(1, Math.round((img.naturalHeight * tw) / img.naturalWidth))
        this.ctx.drawImage(img, Math.round(ix * S), Math.round(iy * S), tw, th)
    }
}

/**
 * Every dot black or paper, as the thermal printer prints it: the soft grey edges of text would come out as loose
 * dots. The same cut as ticket-print's to_mono (also used by utils/tourReceipt.ts).
 */
export function toPrinterDots(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const img = ctx.getImageData(0, 0, width, height)
    const d = img.data
    for (let i = 0; i < d.length; i += 4) {
        const v = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]! < 160 ? 0 : 255
        d[i] = d[i + 1] = d[i + 2] = v
    }
    ctx.putImageData(img, 0, 0)
}

/** Platforms 1 to 6 wait in lounge 1, any other platform (or none) in lounge 2 (ticket-print waiting_lounge). */
export function waitingLounge(platform: string): string {
    const n = Number.parseInt((platform ?? '').replace(/\D/g, ''), 10)
    return n >= 1 && n <= 6 ? 'Waiting Lounge 1' : 'Waiting Lounge 2'
}

function wrap(c: Canvas, style: Style, text: string, maxW: number): string[] {
    const lines: string[] = []
    let line = ''
    for (const word of (text ?? '').split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word
        if (c.measure(style, candidate) > maxW && line) {
            lines.push(line)
            line = word
        } else {
            line = candidate
        }
    }
    if (line) lines.push(line)
    return lines
}

const QR_LOGO_SPACE = 13
const QR_LOGO_SIZE = QR_LOGO_SPACE - 2

function qr(c: Canvas, data: string, qx: number, qy: number, size: number, qrLogo: HTMLImageElement) {
    if (!data) return
    let code
    try {
        code = encode(data, { ecc: 'H', minVersion: 5, border: 0 })
    } catch {
        return
    }
    const n = code.size
    const ctx = c.ctx
    const px = Math.max(2, Math.floor((size * S) / n))
    const offset = Math.floor((size * S - px * n) / 2)
    const ox = Math.floor(qx * S) + offset
    const oy = Math.floor(qy * S) + offset
    const quiet = px * 2
    ctx.fillStyle = '#fff'
    ctx.fillRect(ox - quiet, oy - quiet, n * px + quiet * 2, n * px + quiet * 2)
    ctx.fillStyle = '#000'
    code.data.forEach((row, my) => row.forEach((dark, mx) => { if (dark) ctx.fillRect(ox + mx * px, oy + my * px, px, px) }))
    // The logo: a white square of 13 modules in the middle, the mark centred in 11 of them, solid black.
    const start = Math.floor((n - QR_LOGO_SPACE) / 2)
    ctx.fillStyle = '#fff'
    ctx.fillRect(ox + start * px, oy + start * px, QR_LOGO_SPACE * px, QR_LOGO_SPACE * px)
    const room = QR_LOGO_SIZE * px
    const scale = Math.min(room / qrLogo.naturalWidth, room / qrLogo.naturalHeight)
    const lw = Math.max(1, Math.floor(qrLogo.naturalWidth * scale))
    const lh = Math.max(1, Math.floor(qrLogo.naturalHeight * scale))
    const mark = document.createElement('canvas')
    mark.width = lw
    mark.height = lh
    const mctx = mark.getContext('2d')!
    mctx.drawImage(qrLogo, 0, 0, lw, lh)
    const pix = mctx.getImageData(0, 0, lw, lh)
    for (let i = 0; i < pix.data.length; i += 4) {
        const ink = pix.data[i + 3]! >= 128 && pix.data[i]! + pix.data[i + 1]! + pix.data[i + 2]! < 3 * 230
        pix.data[i] = pix.data[i + 1] = pix.data[i + 2] = ink ? 0 : 255
        pix.data[i + 3] = ink ? 255 : 0
    }
    mctx.putImageData(pix, 0, 0)
    ctx.drawImage(mark, ox + Math.floor((n * px - lw) / 2), oy + Math.floor((n * px - lh) / 2))
}

/** The same QR on another print (utils/tourReceipt.ts), placed in printer dots. */
export function drawQr(ctx: CanvasRenderingContext2D, data: string, qx: number, qy: number, size: number, qrLogo: HTMLImageElement) {
    ctx.save()
    qr(new Canvas(ctx), data, qx / S, qy / S, size / S, qrLogo)
    ctx.restore()
}

function render(t: PrintedTicket, a: { logo: HTMLImageElement; qrLogo: HTMLImageElement }): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = BP_WIDTH
    canvas.height = BP_HEIGHT
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, BP_WIDTH, BP_HEIGHT)
    const c = new Canvas(ctx)
    const up = (s: string | null | undefined) => (s ?? '').toUpperCase()

    // Header: logo and the terminal's name.
    c.image(a.logo, x(76.0), 11.0, 58.0)
    c.textFit(HEADER, x(76.0) + 79.0, 21.0, w(220.0), up(t.terminal_name))
    // Pickup and drop.
    c.textFit(SMALL, L, 39.0, w(290.0), `Pickup : ${t.pickup ?? ''}    Drop : ${t.drop ?? ''}`)
    // Ticket number, with the reference and pickup time on the right.
    c.textFit(LABEL_B, L, 52.0, w(168.0), `Ticket No : ${t.ticket_no ?? ''}`)
    c.textFit(SMALL, x(245.0), 51.0, w(130.0), `[Refn: ${t.reference ?? ''}] [Pickup : ${t.pickup_time ?? ''}]`)
    // Operator.
    c.textFit(OPERATOR, L, 68.0, w(290.0), up(t.operator))
    // Passenger and IC / passport.
    let tw = c.text(LABEL, L, 92.0, 'Passenger : ')
    c.textFit(LABEL, L + tw, 92.0, x(280.0) - L - tw - 6.0, up(t.passenger_name))
    tw = c.text(LABEL_B, x(280.0), 92.0, 'IC / Passport : ')
    c.textFit(LABEL_B, x(280.0) + tw, 92.0, QR_LEFT - x(280.0) - tw, t.passenger_id_no ?? '')
    // Route.
    const route = `[ ${up(t.origin)} - ${up(t.destination)} ]`
    c.textFit(ROUTE, L, 115.0, Math.min(w(360.0), QR_LEFT - L), route)
    // Date, time, seat and trip, the values underlined.
    const u = under(LABEL_B)
    c.text(LABEL, L, 133.0, 'Date: ')
    c.textFit(u, x(99.0), 133.0, 58.0, t.date ?? '')
    c.textFit(u, x(163.0), 133.0, 50.0, t.time ?? '')
    tw = c.text(LABEL, x(217.0), 133.0, 'Seat : ')
    c.textFit(u, x(217.0) + tw, 133.0, x(300.0) - x(217.0) - tw, t.seat_no ?? '')
    tw = c.text(LABEL, x(303.0), 133.0, 'Trip No : ')
    c.textFit(u, x(303.0) + tw, 133.0, QR_LEFT - x(303.0) - tw, t.trip_no ?? '')
    // Price, and who issued it in small type.
    const label = (t.kind ?? '').toLowerCase() === 'collection' ? 'Collection' : 'Price'
    tw = c.text(LABEL_B, L, 150.0, `${label} : ${t.price ?? ''}`)
    const stampX = Math.max(L + tw + 10.0, x(157.0))
    c.textFit(TINY, stampX, 149.0, x(375.0) - stampX, t.issued ?? '')
    // Fee summary: up to two lines.
    wrap(c, FEES, t.fee_summary ?? '', w(296.0)).slice(0, 2).forEach((l, i) => c.text(FEES, L, 160.0 + i * 8.0, l))
    // Platform, the number underlined.
    tw = c.text(GATE, x(375.0), 171.0, 'Platform:')
    c.textFit(under(GATE), x(375.0) + tw, 171.0, PERF_X - x(375.0) - tw - 4.0, t.platform ?? '')
    // QR, vertically centred where the sample has it.
    qr(c, t.qr ?? '', QR_X, 80.0 + 28.5 - QR_SIZE / 2, QR_SIZE, a.qrLogo)
    // Hotline and terms.
    const short = t.terminal_short || 'TTKLIA'
    c.textFit(TINY, L, 204.0, w(250.0), `${short} Hotline number: ${t.hotline ?? ''}`)
    c.textFit(TINY, L, 211.0, w(250.0), t.terms || '**Ticket issuance is subject to terms and conditions')
    // Ticket type, and the waiting lounge after it.
    tw = c.textFit(TYPE, x(333.0), 213.0, 110.0, `[ ${t.ticket_type ?? ''} ]`)
    const lounge = t.lounge || waitingLounge(t.platform ?? '')
    const lx = x(333.0) + tw + 6.0
    c.textFit(LOUNGE, lx, 212.0, PERF_X - lx - 3.0, lounge)
    // Perforation.
    for (let y = 4.0; y < SAMPLE_H - 4.0; y += 5.0) c.rect(PERF_X, y, 0.6, 3.0)
    // Stub: four columns turned a quarter, reading top to bottom.
    const len = SAMPLE_H - 12.0
    c.textDown(STUB_BIG, 557.0, 6.0, 135.0, up(t.operator))
    c.textDown(STUB, 559.0, 150.0, 66.0, `Platform : ${t.platform ?? ''}`)
    c.textDown(STUB, 544.0, 6.0, len, `Ticket No : ${t.ticket_no ?? ''} [ ${t.ticket_type ?? ''} ]`)
    c.textDown(STUB, 530.0, 6.0, len, route)
    const us = under(STUB)
    c.textDown(us, 515.0, 6.0, 66.0, t.date ?? '')
    c.textDown(us, 515.0, 82.0, 62.0, t.time ?? '')
    c.textDown(us, 515.0, 150.0, 66.0, `Seat No: ${t.seat_no ?? ''}`)
    toPrinterDots(ctx, BP_WIDTH, BP_HEIGHT)
    return canvas
}

/**
 * The boarding passes as PNG data URLs, each turned a quarter clockwise as the printer gets it (576 dots wide,
 * BP_WIDTH tall): print it 72 mm wide and it comes out of the 80 mm roll exactly like the kiosk's.
 * `turned: false` gives the landscape ticket, for showing on screen.
 */
export async function boardingPassImages(tickets: PrintedTicket[], turned = true): Promise<string[]> {
    const a = await loadAssets()
    return tickets.map((t) => {
        const land = render(t, a)
        if (!turned) return land.toDataURL('image/png')
        const out = document.createElement('canvas')
        out.width = BP_HEIGHT
        out.height = BP_WIDTH
        const ctx = out.getContext('2d')!
        ctx.translate(BP_HEIGHT, 0)
        ctx.rotate(Math.PI / 2)
        ctx.drawImage(land, 0, 0)
        return out.toDataURL('image/png')
    })
}
