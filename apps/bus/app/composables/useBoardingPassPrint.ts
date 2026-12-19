import type { PrintedTourReceipt } from '~/utils/tourReceipt'

// Reprint of a paid booking's boarding passes from the browser, in the kiosk's layout (user, 3 Dec 2026: the v3
// system uses the kiosk style, not v2's receipt): utils/boardingPass.ts draws each pass exactly as the kiosk agent
// prints it, one per seat on the 80 mm roll. POST /api/ops/w/{workspace}/orders/{uuid}/reprint returns the passes
// (the same data the kiosk prints) and logs the reprint (audit_logs order.reprint).
// <BoardingPassPrint /> must be on the page: it holds the print-only area.
// TODO: print through the counter agent (doc 08) once counters have one; until then the browser's print dialog.

/** One pass as GET /orders/{uuid}/receipt and the reprint give it (`bus_tickets`; ticket-print's Ticket). */
export interface PrintedTicket {
    terminal_name: string
    terminal_short?: string
    hotline?: string
    pickup_time?: string
    origin?: string
    destination?: string
    lounge?: string
    terms?: string
    pickup: string
    drop: string
    ticket_no: string
    reference: string
    operator: string
    passenger_name: string
    passenger_id_no: string
    date: string
    time: string
    seat_no: string
    trip_no: string
    price: string
    kind: 'purchase' | 'collection'
    issued: string
    fee_summary: string
    platform: string
    ticket_type: string
    qr: string
}

interface Reprint {
    uuid: string
    bus_tickets: PrintedTicket[]
    /** A tour order's receipt (no bus tickets), utils/tourReceipt.ts. */
    tour_receipt?: PrintedTourReceipt | null
    printed_by: string | null
    printed_at: string
}

export function useBoardingPassPrint() {
    const api = useApi()
    const { slug } = useWorkspace()
    const toast = useToast()
    const passes = useState<Reprint | null>('boarding-pass-print', () => null)
    const printing = useState<string | null>('boarding-pass-printing', () => null)
    /** The passes drawn for printing (PNG data URLs, turned for the roll), shown by <BoardingPassPrint />. */
    const images = useState<string[]>('boarding-pass-images', () => [])

    async function print(uuid: string) {
        if (printing.value) return
        printing.value = uuid
        try {
            const res = await api.post<{ data: Reprint }>(api.workspacePath(slug.value ?? '', `/orders/${uuid}/reprint`), {})
            const data = res?.data
            if (!data?.bus_tickets?.length && !data?.tour_receipt) {
                toast.add({ title: 'Nothing to print', description: 'This order has no bus tickets.', color: 'warning' })
                return
            }
            passes.value = data
            images.value = data.bus_tickets?.length ? await boardingPassImages(data.bus_tickets) : [await tourReceiptImage(data.tour_receipt!)]
            await nextTick()
            // Let the images decode before the print dialog takes its snapshot.
            await Promise.all([...document.querySelectorAll<HTMLImageElement>('#bp-print img')].map((img) => img.decode().catch(() => null)))
            window.print()
        } catch (e) {
            const problem = toProblem(e)
            toast.add({ title: 'Unable to print', description: problem?.detail ?? problem?.title ?? 'Please try again.', color: 'error' })
        } finally {
            printing.value = null
        }
    }

    return { passes, images, printing, print }
}
