import { FAMILY, loadAssets, toPrinterDots } from '~/utils/boardingPass'

// The tour order's receipt for the counter's 80 mm roll (user, 19 Dec 2026: "after confirm, open print section same
// as the bus booking"). POST /orders/{uuid}/reprint returns it as `tour_receipt` when the order has no bus tickets.
// Drawn upright at the printer's 8 dots/mm, 576 dots wide (the 72 mm printable width), in the boarding pass's fonts
// and logo, and printed through the same print area (<BoardingPassPrint />).

export interface PrintedTourReceipt {
    terminal_name: string
    title: string
    tour: string
    /** The departure it was sold for: route, DD/MM/YYYY and "02:00 PM". Empty for a tour without departures. */
    origin?: string
    destination?: string
    date?: string
    time?: string
    order_no: string
    customer: string
    phone: string
    lines: { label: string; unit: string; amount: string }[]
    total_pax: number
    total: string
    payment: string
    issued: string
    sold_by: string
    hotline: string
}

const W = 576
const M = 16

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
    const { logo } = await loadAssets()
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
    const pair = (label: string, value: string, px = 24, bold = false) => {
        if (!value) return
        font(px, bold)
        const lw = ctx.measureText(label).width
        const lines = wrap(ctx, value, W - 2 * M - lw - 16)
        lines.forEach((l, i) => {
            y += px
            if (i === 0) ctx.fillText(label, M, y)
            ctx.fillText(l, W - M - ctx.measureText(l).width, y)
            y += 8
        })
    }
    const rule = (dashed = true) => {
        y += 8
        if (dashed) for (let x = M; x < W - M; x += 12) ctx.fillRect(x, y, 6, 2)
        else ctx.fillRect(M, y, W - 2 * M, 3)
        y += 14
    }

    // Header: logo, terminal, title.
    const lw = 220
    const lh = Math.round((logo.naturalHeight * lw) / logo.naturalWidth)
    ctx.drawImage(logo, (W - lw) / 2, 8, lw, lh)
    y = 8 + lh + 6
    centre((r.terminal_name ?? '').toUpperCase(), 22)
    centre(r.title || 'TOUR BOOKING', 34, true, 4)
    rule(false)

    pair('Order No', r.order_no, 26, true)
    pair('Issued', r.issued)
    pair('Customer', r.customer)
    pair('Phone', r.phone)
    rule()

    font(28, true)
    for (const l of wrap(ctx, r.tour, W - 2 * M)) {
        y += 28
        ctx.fillText(l, M, y)
        y += 8
    }
    pair('From', r.origin ?? '')
    pair('To', r.destination ?? '', 28, true)
    pair('Date', r.date ?? '', 28, true)
    pair('Time', r.time ?? '', 28, true)
    if (r.date) rule()
    y += 6
    for (const l of r.lines ?? []) {
        pair(l.label, l.amount)
        font(20)
        y += 20
        ctx.fillText(`@ ${l.unit}`, M + 12, y)
        y += 8
    }
    rule()
    pair('Total Pax', String(r.total_pax ?? ''))
    pair('TOTAL', r.total, 32, true)
    pair('Payment', r.payment)
    rule()
    if (r.sold_by) centre(`Served by ${r.sold_by}`, 20)
    if (r.hotline) centre(`Hotline: ${r.hotline}`, 20)
    centre('Thank you. Please keep this receipt.', 20)
    centre('**Tour booking is subject to terms and conditions', 18)
    y += 24

    const out = document.createElement('canvas')
    out.width = W
    out.height = Math.ceil(y)
    const octx = out.getContext('2d')!
    octx.drawImage(canvas, 0, 0)
    toPrinterDots(octx, out.width, out.height)
    return out.toDataURL('image/png')
}
