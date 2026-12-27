import type { SessionSettlement } from '~/types/sale'

/**
 * The FORM CLOSING BUS a cashier fills in to end a booking session (user, 26 Dec 2026): the card settlement slip and the
 * e-wallet merchant slip only. The system's sales (A) are not shown, so nobody copies them, and a difference is not
 * reported here: the session closes and the office asks about it afterwards (user, 27 Dec 2026).
 */
export function useClosingForm() {
    const card = ref<number | null>(null)
    const ewallet = ref<number | null>(null)

    /** RM typed in an input, in sen; null while empty or not an amount. */
    const sen = (v: number | null) => {
        if (typeof v !== 'number') return null // a cleared input gives an empty string
        const n = Math.round(v * 100)
        return Number.isFinite(n) && n >= 0 ? n : null
    }
    const valid = computed(() => sen(card.value) !== null && sen(ewallet.value) !== null)

    function payload(): SessionSettlement | null {
        if (!valid.value) return null
        return { card_settled_sen: sen(card.value) ?? 0, ewallet_settled_sen: sen(ewallet.value) ?? 0 }
    }
    function reset() {
        card.value = null
        ewallet.value = null
    }

    return reactive({ card, ewallet, valid, payload, reset })
}
export type ClosingForm = ReturnType<typeof useClosingForm>
