import type { SessionSettlement } from '~/types/sale'

/**
 * The FORM CLOSING BUS a cashier fills in to end a booking session (user, 26 Dec 2026): the card settlement slip and the
 * e-wallet merchant slip only. The system's sales (A) are not shown, so nobody copies them; the API compares the two and
 * asks for a reason when they differ (`reason_required`).
 */
export function useClosingForm() {
    const card = ref<number | null>(null)
    const ewallet = ref<number | null>(null)
    const note = ref('')
    const needsReason = ref(false)

    /** RM typed in an input, in sen; null while empty or not an amount. */
    const sen = (v: number | null) => {
        if (typeof v !== 'number') return null // a cleared input gives an empty string
        const n = Math.round(v * 100)
        return Number.isFinite(n) && n >= 0 ? n : null
    }
    const valid = computed(() => sen(card.value) !== null && sen(ewallet.value) !== null)

    function payload(): SessionSettlement | null {
        if (!valid.value) return null
        return { card_settled_sen: sen(card.value) ?? 0, ewallet_settled_sen: sen(ewallet.value) ?? 0, reason: note.value.trim() || undefined }
    }
    /** After a refused close: shows the reason box when the API asks for one. */
    function refused(code: string | null | undefined) {
        if (code === 'reason_required') needsReason.value = true
    }
    function reset() {
        card.value = null
        ewallet.value = null
        note.value = ''
        needsReason.value = false
    }

    return reactive({ card, ewallet, note, needsReason, valid, payload, refused, reset })
}
export type ClosingForm = ReturnType<typeof useClosingForm>
