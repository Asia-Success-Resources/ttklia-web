import type { SaleSession, SessionSettlement } from '~/types/sale'

/**
 * The FORM CLOSING BUS a cashier fills in to end a booking session (user, 26 Dec 2026): the system's card and e-wallet
 * sales (A) against the card settlement slip and the e-wallet merchant slip (B). A difference needs a note.
 */
export function useClosingForm(session: Ref<SaleSession | null>) {
    const card = ref<number | null>(null)
    const ewallet = ref<number | null>(null)
    const note = ref('')

    /** RM typed in an input, in sen; null while empty or not an amount. */
    const sen = (v: number | null) => {
        if (typeof v !== 'number') return null // a cleared input gives an empty string
        const n = Math.round(v * 100)
        return Number.isFinite(n) && n >= 0 ? n : null
    }
    const cardSystem = computed(() => session.value?.card_sales_sen ?? 0)
    const ewalletSystem = computed(() => session.value?.ewallet_sales_sen ?? 0)
    const totalA = computed(() => cardSystem.value + ewalletSystem.value)
    const totalB = computed(() => {
        const [c, e] = [sen(card.value), sen(ewallet.value)]
        return c === null || e === null ? null : c + e
    })
    const difference = computed(() => (totalB.value === null ? null : totalA.value - totalB.value))
    const valid = computed(() => difference.value !== null && (difference.value === 0 || !!note.value.trim()))

    function payload(): SessionSettlement | null {
        if (!valid.value) return null
        return { card_settled_sen: sen(card.value) ?? 0, ewallet_settled_sen: sen(ewallet.value) ?? 0, reason: note.value.trim() || undefined }
    }
    function reset() {
        card.value = null
        ewallet.value = null
        note.value = ''
    }

    return reactive({ card, ewallet, note, cardSystem, ewalletSystem, totalA, totalB, difference, valid, payload, reset })
}
export type ClosingForm = ReturnType<typeof useClosingForm>
