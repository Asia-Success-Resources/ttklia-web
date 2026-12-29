import { FAMILY, drawQr, loadAssets, toPrinterDots } from '~/utils/boardingPass'

// The tour order's receipt for the counter's 80 mm roll (user, 19 Dec 2026: "after confirm, open print section same
// as the bus booking"). POST /orders/{uuid}/reprint returns it as `tour_receipt` when the order has no bus tickets.
// Drawn upright at the printer's 8 dots/mm, 576 dots wide (the 72 mm printable width), in the boarding pass's fonts
// and logo, in v2's receipt layout (user, 29 Dec 2026, Research/Pasted image (4).png): logo, the tour, Route, Date,
// Departure, pax by age group, Total Paid, then the QR with the booking code under it. Dates stay DD/MM/YYYY. Printed through the same print area (<BoardingPassPrint />).

export interface PrintedTourReceipt {
    terminal_name: string
    title: string
    tour: string
    /** The departure it was sold for: route, DD/MM/YYYY and "14:30". Empty for a tour without departures. */
    origin?: string
    destination?: string
    date?: string
    time?: string
    order_no: string
    /** In the QR and under it: the order number, or the v2 code of an order copied from v2. */
    code: string
    customer: string
    phone: string
    lines: { label: string; unit: string; amount: string }[]
    pax: { label: string; qty: number }[]
    total_pax: number
    total: string
    payment: string
    issued: string
    sold_by: string
    hotline: string
}

const W = 576
const M = 36

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
    const lines: string[] = []
    let line = ''
    for (const word of (text ?? '').split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word
        if (ctx.measureText(next).width > maxW && line) {
            lines.push(line)
            line = word
        } else {
            line = next
        }
    }
    if (line) lines.push(line)
    return lines
}

/** The receipt as a PNG data URL, 576 dots wide: print it 72 mm wide. */
export async function tourReceiptImage(r: PrintedTourReceipt): Promise<string> {
    const { logo, qrLogo } = await loadAssets()
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = 2000
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, W, canvas.height)
    ctx.fillStyle = '#000'
    ctx.textBaseline = 'alphabetic'
    const font = (px: number, bold = false) => { ctx.font = `${bold ? 700 : 400} ${px}px ${FAMILY}` }
    let y = 0

    const centre = (text: string, px: number, bold = false, gap = 8) => {
        font(px, bold)
        for (const l of wrap(ctx, text, W - 2 * M)) {
            y += px
            ctx.fillText(l, (W - ctx.measureText(l).width) / 2, y)
            y += gap
        }
    }
    const row = (label: string, value: string) => {
        if (!value) return
        const px = 27
        font(px, true)
        const lw = ctx.measureText(label).width
        ctx.fillText(label, M, y + px)
        font(px)
        for (const l of wrap(ctx, value, W - 2 * M - lw - 16)) {
            y += px
            ctx.fillText(l, W - M - ctx.measureText(l).width, y)
            y += 10
        }
    }

    const lw = 330
    const lh = Math.round((logo.naturalHeight * lw) / logo.naturalWidth)
    ctx.drawImage(logo, (W - lw) / 2, 16, lw, lh)
    y = 16 + lh + 22
    centre(`Tour:  ${r.tour}`, 32, true)
    y += 14
    row('Route', [r.origin, r.destination].filter(Boolean).join(' - '))
    row('Date', r.date ?? '')
    row('Departure', r.time ?? '')
    for (const p of r.pax ?? []) row(p.label, String(p.qty))
    row('Total Paid', r.total)
    y += 40
    const size = 222 // 37 modules of 6 dots, about 28 mm
    drawQr(ctx, r.code, (W - size) / 2, y, size, qrLogo)
    y += size + 26
    centre(r.code, 27)
    y += 24

    const out = document.createElement('canvas')
    out.width = W
    out.height = Math.ceil(y)
    const octx = out.getContext('2d')!
    octx.drawImage(canvas, 0, 0)
    toPrinterDots(octx, out.width, out.height)
    return out.toDataURL('image/png')
}
