// Status words as ttklia-v2's bus screens show them, on v3's statuses.

/**
 * v2 Trip::STATUS_ARRAY on v3's trip statuses (doc 21): "On Time" is a scheduled trip, "Disabled" a cancelled one or
 * one still to run with its sale closed (the API's `display_status` "disabled"). "Partial": a trip with zones (sub trips)
 * where some are disabled and some are not; "Disabled" on such a trip means every zone is (user, 5 Dec 2026).
 */
export const tripStatusLabels: Record<string, string> = {
    scheduled: 'On Time', disabled: 'Disabled', partial: 'Partial', delayed: 'Delayed', boarding: 'Boarding', final_call: 'Final Call', departing: 'Departing',
    departed: 'Departed', cancelled: 'Disabled', expected: 'Expected', bus_arrived: 'Bus Arrived', alighting: 'Alighting', cleared: 'Cleared',
}
export const tripStatusColor = (s: string) =>
    s === 'cancelled' || s === 'disabled' ? 'error' : s === 'delayed' || s === 'partial' ? 'warning' : ['boarding', 'final_call', 'departing'].includes(s) ? 'info' : s === 'departed' ? 'neutral' : 'success'
/** v2's status dropdown on the trip list (PATCH …/bus/trips/{uuid}/status). */
export const tripStatusChoices = [
    { label: 'On Time', value: 'scheduled' }, { label: 'Disabled', value: 'disabled' }, { label: 'Delayed', value: 'delayed' },
    { label: 'Boarding', value: 'boarding' }, { label: 'Departing', value: 'departing' },
]

/** v2 Booking::STATUS_ARRAY on v3's order statuses. */
export const orderStatusLabels: Record<string, string> = { paid: 'Success', open: 'Pending', cancelled: 'Cancelled', refunded: 'Refunded', expired: 'Expired' }
/** v2's refund words on v3's `refunds.status`: a rejected request is stored as failed. */
export const refundStatusLabels: Record<string, string> = { requested: 'Refund Pending', approved: 'Refund Approved', processing: 'Refund Processing', succeeded: 'Refunded', failed: 'Refund Rejected' }
export const refundStatusColor = (s: string) => (s === 'requested' ? 'warning' : s === 'failed' ? 'error' : s === 'succeeded' ? 'success' : 'info')
/** An order's label: a cancelled booking shows its refund (user, 27 Dec 2026); Pending Payment while a failed kiosk payment can still be paid at the counter (user, 25 Dec 2026). */
export const orderStatusLabel = (o: { status: string; pending_payment?: boolean; refund_status?: string | null }) =>
    o.pending_payment ? 'Pending Payment' : o.status === 'cancelled' && o.refund_status ? refundStatusLabels[o.refund_status] ?? 'Cancelled' : orderStatusLabels[o.status] ?? o.status
export const orderStatusColor = (s: string) => (s === 'paid' ? 'success' : s === 'open' ? 'warning' : s === 'refunded' ? 'info' : 'error')

/** A time or date in Malaysia time, e.g. klTime(iso, { hour: '2-digit', minute: '2-digit' }). */
export const klTime = (iso: string | null | undefined, opts: Intl.DateTimeFormatOptions) =>
    iso ? new Date(iso).toLocaleString('en-GB', { ...opts, timeZone: 'Asia/Kuala_Lumpur' }) : '-'

/**
 * A booking's ticket type (user, 9 Dec 2026, in place of Collection Yes/No): Purchase, a ticket bought here (blue), or
 * Collection, a ticket bought elsewhere and collected here (amber). Props for a soft UBadge.
 */
export function ticketKind(isCollection: boolean | null | undefined) {
    return isCollection
        ? { label: 'Collection', color: 'warning' as const, variant: 'soft' as const }
        : { label: 'Purchase', color: 'info' as const, variant: 'soft' as const }
}
