/**
 * The Genting card check on the van forms (GET /fleet/passengers/lookup). User, 9 Dec 2026: a saved card fills the
 * name. User, 10 Dec 2026: "disable the name entry until it checked the Genting ID ... If data exist, show the name".
 *
 * - `check(p)`: looks the card up (as it is typed, after a short pause, and on blur). A saved card puts its name in.
 * - `status(p)`: 'empty' (no card yet), 'checking', 'known' (on file: the saved name shows, read only),
 *   'new' (not on file: staff type the name), 'error' (the lookup failed: the name can be typed).
 * - `nameDisabled(p)`: the name field waits for the check, and stays read only for a card on file.
 * - `known(p)`: the card is on file, so the name is not required (the API fills it too).
 */
type Pax = { name: string; id_no: string }
export type CardStatus = 'empty' | 'checking' | 'known' | 'new' | 'error'

export function usePassengerLookup() {
    const api = useFleetApi()
    /** card → saved name (null: not on file), 'checking' while asked, 'error' when the lookup failed */
    const cards = reactive<Record<string, string | null>>({})
    const timers = new Map<Pax, ReturnType<typeof setTimeout>>()
    const key = (id: string) => (id ?? '').replace(/[\s-]+/g, '').toUpperCase()
    const CHECKING = '\u0000checking'
    const ERROR = '\u0000error'

    async function check(p: Pax) {
        clearTimeout(timers.get(p))
        const card = key(p.id_no)
        if (!card) return
        if (!(card in cards) || cards[card] === ERROR) {
            cards[card] = CHECKING
            try {
                cards[card] = (await api.get<{ data: { name: string } | null }>('/fleet/passengers/lookup', { id_no: card })).data?.name ?? null
            } catch {
                cards[card] = ERROR
                return
            }
        }
        // The card may have been changed while it was being checked.
        if (key(p.id_no) !== card) return
        const saved = cards[card]
        if (saved && saved !== CHECKING && saved !== ERROR) p.name = saved
    }

    /** As the card is typed: checks it once typing pauses. */
    function typed(p: Pax) {
        clearTimeout(timers.get(p))
        timers.set(p, setTimeout(() => check(p), 500))
    }

    function status(p: Pax): CardStatus {
        const card = key(p.id_no)
        if (!card) return 'empty'
        if (!(card in cards) || cards[card] === CHECKING) return 'checking'
        if (cards[card] === ERROR) return 'error'
        return cards[card] ? 'known' : 'new'
    }
    const known = (p: Pax) => status(p) === 'known'
    const nameDisabled = (p: Pax) => ['empty', 'checking', 'known'].includes(status(p))
    /** The line under the name field. */
    const hint = (p: Pax) => ({
        empty: 'Key in the Genting ID first',
        checking: 'Checking the Genting ID…',
        known: 'On file: saved name',
        new: 'New Genting ID: key in the name on the IC',
        error: 'Could not check the Genting ID: key in the name',
    })[status(p)]

    /** Checks every card already on a form (opening an edit). */
    const checkAll = (list: Pax[]) => Promise.all(list.map((p) => check(p)))

    return { check, typed, status, known, nameDisabled, hint, checkAll }
}
