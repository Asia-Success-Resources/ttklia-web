/**
 * Fills a passenger's empty name from the saved passenger with that Genting card (GET /fleet/passengers/lookup,
 * user 9 Dec 2026). Call `fill(p)` when the card field loses focus; a name already typed is kept. `known(p)` says the
 * card is saved, so the name may stay empty (the API fills it too).
 */
export function usePassengerLookup() {
    const api = useFleetApi()
    const names = reactive<Record<string, string | null>>({})
    const key = (id: string) => id.replace(/[\s-]+/g, '').toUpperCase()

    async function fill(p: { name: string; id_no: string }) {
        const card = key(p.id_no ?? '')
        if (!card) return
        if (!(card in names)) {
            try {
                names[card] = (await api.get<{ data: { name: string } | null }>('/fleet/passengers/lookup', { id_no: card })).data?.name ?? null
            } catch {
                return
            }
        }
        if (!p.name.trim() && names[card]) p.name = names[card]!
    }
    const known = (p: { id_no: string }) => !!names[key(p.id_no ?? '')]

    return { fill, known }
}
