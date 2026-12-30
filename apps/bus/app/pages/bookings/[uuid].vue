<script setup lang="ts">
import type { PaymentMethod } from '~/types/sale'
import type { PrintedTourReceipt } from '~/utils/tourReceipt'
import type { PrintedTicket } from '~/composables/useBoardingPassPrint'

// Booking page, laid out as ttklia-v2's admin/bus/bookings/{id} (bookings/show.blade.php), in v3's own styling:
// 1. four stat cards: Destination, Departure, Total Price, Status;
// 2. Booking Details (code, reference, date, departure, ticket types, seats, operator, platform, trip no);
// 3. Customer Information, Passenger Details (per seat), Financial Details (charges, payment, card details);
// 4. Sold By / Sold At / Channel; right column: the boarding passes and "Print Boarding Pass" (paid bookings).
// GET /api/ops/w/{workspace}/orders/{uuid}; printing POSTs …/orders/{uuid}/reprint, which logs the reprint.
// Permission: bus.bookings.read (or bus.orders.read / bus.sales.read). Phone, e-mail and ID numbers need
// bus.customers.pii.read.
// "Cancel Booking" (v2's button, user 15 Dec 2026: missing for purchased tickets): a reason popup, then
// POST …/orders/{uuid}/cancel, which releases the seats, reverses the payment and cancels at the operator. Shown
// for a purchase that is not already cancelled or refunded, only with bus.bookings.cancel (user, 25 Dec 2026).
// "Edit Info" (user, 25 Dec 2026): customer name, phone and e-mail, and each ticket's passenger name and ID, with
// bus.bookings.write; phone, e-mail and ID numbers only with bus.customers.pii.read. PATCH …/orders/{uuid}.
// "Take Payment" (user, 25 Dec 2026): a kiosk booking whose payment failed is Pending Payment until `hold_expires_at`;
// a cashier with an open counter session takes card, e-wallet or cash (POST …/orders/{uuid}/pay) and it prints.
// "Reschedule" (user, 27 Dec 2026): a paid purchase moves to another trip of the same operator and destination
// (RescheduleBookingModal), shown when the API says it can (`reschedule`), with bus.bookings.cancel. The new boarding
// passes then print.
// Refund (user, 27 Dec 2026, as v2): cancelling a paid ticket makes a refund request, and the booking leaves the sales at
// once. The Refund section shows it; someone other than the requester approves or rejects it with bus.refunds.approve.
useHead({ title: 'Booking' })

interface Ticket {
    uuid: string
    seat_no: string | null
    ticket_type: string
    kind: string
    status: string
    destination: string | null
    departs_at: string | null
    trip_no: string | null
    passenger_name: string | null
    /** Left out without bus.customers.pii.read. */
    passenger_id_no?: string | null
}
interface Booking {
    uuid: string
    code: string
    reference: string | null
    status: string
    pending_payment: boolean
    hold_expires_at: string | null
    channel: string
    kind: string
    title: string | null
    zone: string | null
    platform: string | null
    company_name: string | null
    travel_date: string | null
    /** A tour order's departure (user, 29 Dec 2026); null for a tour sold without one. */
    departure: { origin: string | null; destination: string | null; date: string; time: string | null } | null
    total_pax: number | null
    total_sen: number
    is_collection: boolean
    contact_name: string | null
    contact_phone_e164: string | null
    contact_email: string | null
    sold_by: string | null
    kiosk: string | null
    created_at: string
    charge_lines: { label: string; detail: string | null; amount_sen: number }[]
    tickets: Ticket[]
    passengers: { seat_no: string | null; ticket_type: string; name: string | null; id_no: string | null }[]
    payment: {
        method: string
        status: string
        card: Partial<Record<'card_no' | 'card_scheme' | 'approval_code' | 'rrn' | 'trace_no' | 'batch_no' | 'status', string>> & { amount_sen?: number } | null
    } | null
    bus_tickets: PrintedTicket[]
    tour_receipt?: PrintedTourReceipt | null
    refund_status?: string | null
    refund?: {
        id: number; status: string; amount_sen: number; reason: string; reject_reason: string | null
        requested_by_uuid: string | null; requested_by_name: string | null; decided_by_name: string | null; requested_at: string | null
    } | null
    /** Where to look for another trip; null when the booking can't be rescheduled. */
    reschedule?: { company_id: number; zone_id: number } | null
}

const route = useRoute()
const uuid = String(route.params.uuid ?? '')
const api = useApi()
const { slug } = useWorkspace()
const { resolveTo } = useOpsShell()
const printer = useBoardingPassPrint()

const booking = ref<Booking | null>(null)
const error = ref<string | null>(null)
const loading = ref(true)
async function load() {
    loading.value = true
    error.value = null
    try {
        const res = await api.get<{ data: Booking }>(api.workspacePath(slug.value ?? '', `/orders/${uuid}`))
        booking.value = res?.data ?? null
        if (booking.value) useHead({ title: `Booking #${booking.value.code}` })
    } catch (e) {
        const problem = toProblem(e)
        error.value = problem?.detail ?? problem?.title ?? 'Unable to load the booking.'
    } finally {
        loading.value = false
    }
}
onMounted(load)

const b = computed(() => booking.value)
const departs = computed(() => b.value?.tickets[0]?.departs_at ?? b.value?.travel_date ?? null)
const { can } = useMe()
const toast = useToast()
const cancelAction = useReasonAction()
const live = computed(() => !!b.value && !['cancelled', 'refunded', 'expired'].includes(b.value.status))
// An order without bus tickets (a tour or value code) keeps its own permissions.
const cancellable = computed(() => live.value && !b.value!.is_collection
    && (b.value!.tickets.length ? can('bus.bookings.cancel') : can('bus.bookings.delete') || can('bus.bookings.write')))
const editable = computed(() => live.value && !!b.value!.tickets.length && can('bus.bookings.write'))
const reschedulable = computed(() => !!b.value?.reschedule && can('bus.bookings.cancel'))
const rescheduling = ref(false)
const seatCount = computed(() => b.value?.tickets.filter((t) => !['cancelled', 'refunded'].includes(t.status)).length ?? 0)
const tripSummary = computed(() => {
    const x = b.value
    if (!x) return ''
    const at = klTime(departs.value, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    return [x.company_name, x.zone, at, `seat ${x.tickets.map((t) => t.seat_no).filter(Boolean).join(', ')}`].filter(Boolean).join(' · ')
})
async function rescheduled(oldSeatsReleased: boolean) {
    toast.add({ title: 'Booking rescheduled', color: 'success', icon: 'i-bx-check-circle' })
    if (!oldSeatsReleased) {
        toast.add({
            title: 'The operator did not release the old seats',
            description: 'Ask the bus operator to release them.',
            color: 'warning',
            icon: 'i-bx-alert-triangle',
            duration: 0,
        })
    }
    await load()
    await printer.print(uuid)
}
const canPii = computed(() => can('bus.customers.pii.read'))
interface TicketEdit { uuid: string; label: string; passenger_name: string; passenger_id_no: string }
const { form: edit, fieldError, show: showEdit, submit: submitEdit } = useFormModal(() => ({ contact_name: '', contact_phone_e164: '', contact_email: '', tickets: [] as TicketEdit[] }))
function askEdit() {
    const x = b.value
    if (!x) return
    showEdit({
        contact_name: x.contact_name ?? '',
        contact_phone_e164: x.contact_phone_e164 ?? '',
        contact_email: x.contact_email ?? '',
        tickets: x.tickets.map((t, i) => ({
            uuid: t.uuid,
            label: `Passenger ${i + 1}${t.seat_no ? `, seat ${t.seat_no}` : ''}`,
            passenger_name: t.passenger_name ?? '',
            passenger_id_no: t.passenger_id_no ?? '',
        })),
    })
}
async function saveEdit() {
    const saved = await submitEdit(async (d) => {
        await api.patch(api.workspacePath(slug.value ?? '', `/orders/${uuid}`), {
            contact_name: d.contact_name || null,
            ...(canPii.value ? { contact_phone_e164: d.contact_phone_e164 || null, contact_email: d.contact_email || null } : {}),
            tickets: d.tickets.map((t) => ({
                uuid: t.uuid,
                passenger_name: t.passenger_name || null,
                ...(canPii.value ? { passenger_id_no: t.passenger_id_no || null } : {}),
            })),
        })
    })
    if (!saved) return
    toast.add({ title: 'Ticket information saved', color: 'success', icon: 'i-bx-check-circle' })
    await load()
}
const payable = computed(() => !!b.value?.pending_payment && (can('bus.bookings.write') || can('bus.sales.write')))
const pay = reactive({ open: false, saving: false, error: '', method: null as PaymentMethod | null, paid: null as number | null })
function askPay() {
    Object.assign(pay, { open: true, saving: false, error: '', method: null, paid: null })
}
async function takePayment() {
    if (!pay.method) {
        pay.error = 'Choose the payment method.'
        return
    }
    pay.saving = true
    pay.error = ''
    try {
        const res = await api.post<{ data: { change_sen: number | null } }>(api.workspacePath(slug.value ?? '', `/orders/${uuid}/pay`), {
            method: pay.method,
            paid_sen: pay.method === 'cash' ? Math.round((pay.paid ?? 0) * 100) : undefined,
        })
        pay.open = false
        const change = res?.data?.change_sen
        toast.add({ title: 'Payment received', description: change ? `Change: ${formatSen(change)}` : undefined, color: 'success', icon: 'i-bx-check-circle' })
        await load()
        await printer.print(uuid)
    } catch (e) {
        const problem = toProblem(e)
        pay.error = problem?.detail ?? problem?.title ?? 'Unable to take the payment.'
        // Released, or taken by another counter: show where the booking stands now.
        if (['hold_expired', 'order_closed'].includes(problem?.code ?? '')) await load()
    } finally {
        pay.saving = false
    }
}
function askCancel() {
    cancelAction.ask({
        title: `Cancel booking #${b.value?.code ?? ''}`,
        description: b.value?.status === 'paid' && b.value.tickets.length
            ? `A refund request of ${formatSen(b.value.total_sen)} is sent for approval. The booking leaves the sales now, before the refund is approved.`
            : '',
        label: 'Cancel reason',
        submitLabel: 'Cancel Booking',
        run: async (reason) => {
            await api.post(api.workspacePath(slug.value ?? '', `/orders/${uuid}/cancel`), { reason })
            toast.add({ title: 'Booking cancelled', color: 'success', icon: 'i-bx-check-circle' })
            await load()
        },
    })
}
const { me } = useMe()
const refund = computed(() => b.value?.refund ?? null)
const refundRows = computed<[string, string][]>(() => {
    const r = refund.value
    if (!r) return []
    return ([
        ['Amount', formatSen(r.amount_sen)],
        ['Reason', r.reason],
        ['Requested By', r.requested_by_name],
        ['Requested At', r.requested_at ? formatDateTime(r.requested_at) : null],
        [r.status === 'failed' ? 'Rejected By' : 'Approved By', r.decided_by_name],
        ['Reject Reason', r.reject_reason],
    ] as [string, string | null][]).filter((x): x is [string, string] => !!x[1])
})
const ownRequest = computed(() => !!refund.value?.requested_by_uuid && refund.value.requested_by_uuid === me.value?.uuid)
const decidable = computed(() => refund.value?.status === 'requested' && can('bus.refunds.approve'))
const refundAction = useRefundDecision(load)
const printable = computed(() => !!b.value && ['paid', 'partially_refunded'].includes(b.value.status) && b.value.bus_tickets.length > 0)
const isTour = computed(() => b.value?.kind === 'tour')
const listPage = computed(() => (isTour.value ? { label: 'Tour Orders', to: resolveTo('/tour-orders') } : { label: 'Bookings', to: resolveTo('/bookings') }))
// The tour receipt as it prints, shown beside the details like the boarding passes.
const receiptImage = ref('')
watch(() => b.value?.tour_receipt, async (r) => { receiptImage.value = r ? await tourReceiptImage(r) : '' })
const typeSummary = computed(() => {
    const counts: Record<string, number> = {}
    for (const t of b.value?.tickets ?? []) {
        const label = t.ticket_type.charAt(0).toUpperCase() + t.ticket_type.slice(1)
        counts[label] = (counts[label] ?? 0) + 1
    }
    return Object.entries(counts).map(([label, n]) => (n > 1 ? `${n} × ${label}` : label)).join(', ') || '-'
})
const channelLabels: Record<string, string> = { counter: 'Counter', kiosk: 'Kiosk', web: 'Website', app: 'App', operator_api: 'Operator', ota_api: 'Online agent' }
const methodLabels: Record<string, string> = {
    cash: 'Cash', card: 'Card', card_present: 'Card (terminal)', duitnow_qr: 'DuitNow QR', duitnow_qr_present: 'DuitNow QR (terminal)',
    ewallet: 'E-Wallet', wallet: 'Wallet', fpx: 'FPX',
}

const stats = computed(() => [
    { label: 'Destination', icon: 'i-bx-map', value: b.value?.zone ?? b.value?.departure?.destination ?? b.value?.title ?? '-', tone: 'bg-info/10 text-info' },
    { label: 'Departure', icon: 'i-bx-clock', value: departs.value ? klTime(departs.value, { day: '2-digit', month: '2-digit', year: 'numeric', ...(b.value?.departure && !b.value.departure.time ? {} : { hour: '2-digit', minute: '2-digit' }) }) : '-', tone: 'bg-primary/10 text-primary' },
    { label: 'Total Price', icon: 'i-bx-dollar-circle', value: b.value ? formatSen(b.value.total_sen) : '-', tone: 'bg-success/10 text-success' },
    {
        label: 'Status',
        icon: b.value?.status === 'open' ? 'i-bx-clock' : b.value && ['cancelled', 'refunded', 'expired'].includes(b.value.status) ? 'i-bx-x-circle' : 'i-bx-check-circle',
        value: b.value ? orderStatusLabel(b.value) : '-',
        tone: b.value?.status === 'open' ? 'bg-warning/10 text-warning' : b.value && ['cancelled', 'refunded', 'expired'].includes(b.value.status) ? 'bg-error/10 text-error' : 'bg-success/10 text-success',
    },
])

const details = computed<[string, string][]>(() => {
    const x = b.value
    if (!x) return []
    if (isTour.value) {
        return [
            ['Code', x.code],
            ['Tour', x.tour_receipt?.tour ?? x.title ?? '-'],
            ['From', x.departure?.origin ?? '-'],
            ['To', x.departure?.destination ?? '-'],
            ['Date', x.departure ? formatDate(x.departure.date) : '-'],
            ['Departure Time', x.departure?.time ? klTime(departs.value, { hour: '2-digit', minute: '2-digit' }) : '-'],
            ['Total Pax', String(x.total_pax ?? '-')],
        ]
    }
    const t = x.tickets[0]
    return [
        ['Code', x.code],
        ['Reference', x.reference ?? '-'],
        ['Date', klTime(departs.value, { day: '2-digit', month: '2-digit', year: 'numeric' })],
        ['Departure Time', klTime(departs.value, { hour: '2-digit', minute: '2-digit' })],
        ['Passenger Type', typeSummary.value],
        ['Seat No', x.tickets.map((s) => s.seat_no).filter(Boolean).join(', ') || '-'],
        ['Operator', x.company_name ?? '-'],
        ['Platform', x.platform ?? '-'],
        ['Trip No', t?.trip_no ?? '-'],
        ['Ticket Type', ticketKind(x.is_collection).label],
    ]
})
const customer = computed<[string, string][]>(() => {
    const x = b.value
    if (!x) return []
    return ([
        ['Customer Name', x.contact_name],
        ['Customer Phone', x.contact_phone_e164],
        ['Customer Email', x.contact_email],
    ] as [string, string | null][]).filter((r): r is [string, string] => !!r[1])
})
const cardRows = computed<[string, string][]>(() => {
    const c = b.value?.payment?.card
    if (!c) return []
    return ([
        ['Card', c.card_scheme],
        ['Card Number', c.card_no],
        ['Approval Code', c.approval_code],
        ['RRN', c.rrn],
        ['Trace Number', c.trace_no],
        ['Batch Number', c.batch_no],
        ['Terminal Status', c.status],
        ['Transaction Amount', c.amount_sen !== undefined ? formatSen(c.amount_sen) : null],
    ] as [string, string | null | undefined][]).filter((r): r is [string, string] => !!r[1])
})

const card = 'rounded-2xl border border-(--ops-border) bg-(--ops-card)'
const dt = 'text-sm font-medium text-gray-500 dark:text-gray-400'
const dd = 'mt-1 text-base font-semibold text-gray-800 dark:text-white/90'
const h3 = 'mb-4 border-b border-(--ops-border) pb-2 text-lg font-semibold text-gray-800 dark:text-white/90'
</script>

<template>
    <div>
        <OpsBreadcrumb :title="b ? `Booking #${b.code}` : 'Booking'" :parent="listPage" />
        <UAlert v-if="error" class="mb-6" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />
        <div v-if="loading" class="flex justify-center py-20">
            <UIcon name="i-bx-loader-lines" class="size-8 animate-spin text-gray-400" />
        </div>

        <template v-else-if="b">
            <UAlert
                v-if="b.pending_payment"
                class="mb-6"
                color="warning"
                variant="soft"
                icon="i-bx-clock"
                title="Pending Payment"
                :description="`The payment at the kiosk failed. The seats are kept until ${klTime(b.hold_expires_at, { hour: '2-digit', minute: '2-digit' })}.`"
            />
            <!-- Stat cards -->
            <div class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div v-for="s in stats" :key="s.label" :class="card" class="p-5">
                    <div class="flex items-center gap-3">
                        <div class="flex size-11 shrink-0 items-center justify-center rounded-xl" :class="s.tone">
                            <UIcon :name="s.icon" class="size-6" />
                        </div>
                        <div class="min-w-0">
                            <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ s.label }}</p>
                            <p class="mt-0.5 truncate text-lg font-bold text-gray-800 dark:text-white/90">{{ s.value }}</p>
                        </div>
                    </div>
                </div>
            </div>

            <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div class="space-y-6 lg:col-span-7 xl:col-span-8">
                    <!-- Booking Details -->
                    <div :class="card" class="p-6">
                        <h3 :class="h3">Booking Details</h3>
                        <dl class="grid grid-cols-1 gap-y-4 sm:grid-cols-2">
                            <div v-for="[label, value] in details" :key="label">
                                <dt :class="dt">{{ label }}</dt>
                                <dd v-if="label === 'Ticket Type'" :class="dd"><UBadge v-bind="ticketKind(b.is_collection)" /></dd>
                                <dd v-else :class="dd">{{ value }}</dd>
                            </div>
                        </dl>
                    </div>

                    <!-- Customer Information -->
                    <div :class="card" class="p-6">
                        <h3 :class="h3">Customer Information</h3>
                        <dl v-if="customer.length" class="grid grid-cols-1 gap-y-4 sm:grid-cols-2">
                            <div v-for="[label, value] in customer" :key="label">
                                <dt :class="dt">{{ label }}</dt>
                                <dd :class="dd">{{ value }}</dd>
                            </div>
                        </dl>
                        <p v-else class="text-sm text-gray-500">No customer details were taken for this booking.</p>
                    </div>

                    <!-- Passenger Details -->
                    <div v-if="b.passengers.length" :class="card" class="p-6">
                        <h3 :class="h3">Passenger Details</h3>
                        <div class="space-y-4">
                            <div v-for="(p, i) in b.passengers" :key="i" class="rounded-xl border border-(--ops-border) p-4">
                                <div class="mb-3 flex items-center gap-2">
                                    <span class="inline-flex size-7 items-center justify-center rounded-lg bg-primary/10 text-sm font-bold text-primary">{{ i + 1 }}</span>
                                    <span class="text-sm font-semibold text-gray-700 dark:text-gray-300">Passenger {{ i + 1 }} - Seat {{ p.seat_no ?? '-' }} ({{ p.ticket_type }})</span>
                                </div>
                                <dl class="grid grid-cols-1 gap-y-3 sm:grid-cols-2">
                                    <div v-if="p.name">
                                        <dt :class="dt">Name</dt>
                                        <dd class="mt-0.5 text-sm font-semibold text-gray-800 dark:text-white/90">{{ p.name }}</dd>
                                    </div>
                                    <div v-if="p.id_no">
                                        <dt :class="dt">ID / Passport</dt>
                                        <dd class="mt-0.5 text-sm font-semibold text-gray-800 dark:text-white/90">{{ p.id_no }}</dd>
                                    </div>
                                </dl>
                            </div>
                        </div>
                    </div>

                    <!-- Financial Details -->
                    <div :class="card" class="p-6">
                        <h3 :class="h3">Financial Details</h3>
                        <dl class="grid grid-cols-1 gap-y-4 sm:grid-cols-2">
                            <div v-for="line in b.charge_lines" :key="line.label">
                                <dt :class="dt">{{ line.label }}<span v-if="line.detail" class="font-normal"> ({{ line.detail }})</span></dt>
                                <dd :class="dd">{{ formatSen(line.amount_sen) }}</dd>
                            </div>
                            <div>
                                <dt :class="dt">Total Price</dt>
                                <dd class="mt-1 text-base font-semibold text-success">{{ formatSen(b.total_sen) }}</dd>
                            </div>
                            <div>
                                <dt :class="dt">Payment Status</dt>
                                <dd :class="dd">
                                    <UBadge :label="orderStatusLabel(b)" :color="orderStatusColor(b.status)" variant="soft" />
                                </dd>
                            </div>
                            <div v-if="b.payment">
                                <dt :class="dt">Payment Method</dt>
                                <dd :class="dd">{{ methodLabels[b.payment.method] ?? b.payment.method }}</dd>
                            </div>
                        </dl>

                        <div v-if="cardRows.length" class="mt-5 border-t border-(--ops-border) pt-5">
                            <h4 class="mb-3 text-sm font-semibold tracking-wider text-gray-500 uppercase dark:text-gray-400">Transaction Details</h4>
                            <dl class="grid grid-cols-1 gap-y-3 sm:grid-cols-2">
                                <div v-for="[label, value] in cardRows" :key="label">
                                    <dt :class="dt">{{ label }}</dt>
                                    <dd class="mt-1 font-mono text-base font-semibold text-gray-800 dark:text-white/90">{{ value }}</dd>
                                </div>
                            </dl>
                        </div>

                        <div class="mt-6 space-y-2 rounded-xl bg-gray-50 p-4 dark:bg-white/[0.02]">
                            <div class="flex items-center justify-between text-sm">
                                <span class="font-medium text-gray-600 dark:text-gray-300">Sold By</span>
                                <span class="font-semibold text-gray-800 dark:text-white/90">{{ b.sold_by ?? b.kiosk ?? '-' }}</span>
                            </div>
                            <div class="flex items-center justify-between text-sm">
                                <span class="font-medium text-gray-600 dark:text-gray-300">Channel</span>
                                <span class="font-semibold text-gray-800 dark:text-white/90">{{ channelLabels[b.channel] ?? b.channel }}<template v-if="b.kiosk"> ({{ b.kiosk }})</template></span>
                            </div>
                            <div class="flex items-center justify-between text-sm">
                                <span class="font-medium text-gray-600 dark:text-gray-300">Sold At</span>
                                <span class="font-semibold text-gray-800 dark:text-white/90">{{ formatDateTime(b.created_at) }}</span>
                            </div>
                        </div>
                    </div>

                    <!-- Refund (v2's Cancellation Details and refund decision) -->
                    <div v-if="refund" :class="card" class="p-6">
                        <h3 :class="h3">Refund <UBadge class="ms-2" :label="refundStatusLabels[refund.status] ?? refund.status" :color="refundStatusColor(refund.status)" variant="soft" /></h3>
                        <dl class="grid grid-cols-1 gap-y-4 sm:grid-cols-2">
                            <div v-for="[label, value] in refundRows" :key="label">
                                <dt :class="dt">{{ label }}</dt>
                                <dd :class="dd">{{ value }}</dd>
                            </div>
                        </dl>
                        <template v-if="decidable">
                            <p v-if="ownRequest" class="mt-5 text-sm text-gray-500">You asked for this refund, so someone else must approve or reject it.</p>
                            <div v-else class="mt-5 flex flex-wrap gap-3">
                                <UButton label="Approve Refund" icon="i-bx-check-circle" color="success" @click="refundAction.approve(refund)" />
                                <UButton label="Reject Refund" icon="i-bx-x-circle" color="error" @click="refundAction.reject(refund)" />
                            </div>
                        </template>
                    </div>

                    <div class="flex flex-wrap gap-3">
                        <UButton :label="`Back to ${listPage.label}`" icon="i-bx-arrow-left" color="neutral" variant="outline" :to="listPage.to" />
                        <UButton v-if="payable" label="Take Payment" icon="i-bx-wallet" @click="askPay" />
                        <UButton v-if="editable" label="Edit Info" icon="i-bx-edit" color="neutral" variant="outline" @click="askEdit" />
                        <UButton v-if="reschedulable" label="Reschedule" icon="i-bx-calendar" color="neutral" variant="outline" @click="rescheduling = true" />
                        <UButton v-if="cancellable" label="Cancel Booking" icon="i-bx-x-circle" color="error" @click="askCancel" />
                    </div>
                </div>

                <!-- Tour receipt -->
                <div v-if="receiptImage" class="lg:col-span-5 xl:col-span-4">
                    <div :class="card" class="sticky top-24 p-6">
                        <div class="mb-4 flex items-center justify-between gap-3 border-b border-(--ops-border) pb-4">
                            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Tour Receipt</h3>
                            <UButton label="Print Receipt" icon="i-bx-printer" :loading="printer.printing.value === b.uuid" @click="printer.print(b.uuid)" />
                        </div>
                        <img :src="receiptImage" alt="Tour receipt" class="mx-auto w-full max-w-72 rounded bg-white shadow-sm">
                    </div>
                </div>

                <!-- Boarding passes -->
                <div v-if="printable" class="lg:col-span-5 xl:col-span-4">
                    <div :class="card" class="sticky top-24 p-6">
                        <div class="mb-4 flex items-center justify-between gap-3 border-b border-(--ops-border) pb-4">
                            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Boarding Pass</h3>
                            <UButton
                                label="Print Boarding Pass"
                                icon="i-bx-printer"
                                :loading="printer.printing.value === b.uuid"
                                @click="printer.print(b.uuid)"
                            />
                        </div>
                        <div class="max-h-[80vh] overflow-auto rounded-xl bg-gray-100 p-4 dark:bg-gray-800">
                            <BoardingPassPrint :tickets="b.bus_tickets" preview />
                        </div>
                    </div>
                </div>
            </div>
        </template>

        <BoardingPassPrint />
        <OpsReasonModal :action="cancelAction" />
        <RefundDecisionModals :decision="refundAction" />
        <RescheduleBookingModal
            v-if="b?.reschedule"
            v-model:open="rescheduling"
            :uuid="b.uuid"
            :code="b.code"
            :from="b.reschedule"
            :summary="tripSummary"
            :departs-at="departs"
            :seat-count="seatCount"
            @done="rescheduled"
        />
        <OpsFormModal v-model:open="pay.open" title="Take Payment" :saving="pay.saving" :error="pay.error" submit-label="Confirm Payment" @submit="takePayment">
            <div class="col-span-full">
                <p class="mb-4 text-lg font-semibold text-gray-800 dark:text-white/90">Total: {{ formatSen(b?.total_sen ?? 0) }}</p>
                <SalePaymentMethod v-model="pay.method" v-model:paid="pay.paid" :total-sen="b?.total_sen ?? 0" />
            </div>
        </OpsFormModal>
        <OpsFormModal v-model:open="edit.open" title="Edit Ticket Information" :saving="edit.saving" :error="edit.error" submit-label="Save" @submit="saveEdit">
            <OpsFormField label="Customer name" full :error="fieldError('contact_name')"><UInput v-model="edit.data.contact_name" maxlength="160" class="w-full" /></OpsFormField>
            <template v-if="canPii">
                <OpsFormField label="Customer phone" :error="fieldError('contact_phone_e164')"><UInput v-model="edit.data.contact_phone_e164" maxlength="30" class="w-full" /></OpsFormField>
                <OpsFormField label="Customer email" :error="fieldError('contact_email')"><UInput v-model="edit.data.contact_email" type="email" maxlength="190" class="w-full" /></OpsFormField>
            </template>
            <template v-for="(t, i) in edit.data.tickets" :key="t.uuid">
                <OpsFormField :label="`${t.label}: name`" :full="!canPii" :error="fieldError(`tickets.${i}.passenger_name`)"><UInput v-model="t.passenger_name" maxlength="160" class="w-full" /></OpsFormField>
                <OpsFormField v-if="canPii" :label="`${t.label}: ID / passport`" :error="fieldError(`tickets.${i}.passenger_id_no`)"><UInput v-model="t.passenger_id_no" maxlength="20" class="w-full" /></OpsFormField>
            </template>
            <p class="col-span-full text-sm text-gray-500">Reprint the boarding pass after a change. The bus operator's own system is not updated.</p>
        </OpsFormModal>
    </div>
</template>
