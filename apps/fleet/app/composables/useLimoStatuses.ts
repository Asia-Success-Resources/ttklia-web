import type { LimoStatusOption } from '~/utils/limoBoard'

/**
 * The workspace's limo statuses (GET /fleet/limo-statuses), loaded once and shared by the board, the booking page and
 * the Limo statuses page; `load(true)` refreshes after a change.
 */
export function useLimoStatuses() {
    const api = useFleetApi()
    const statuses = useState<LimoStatusOption[]>('fleet-limo-statuses', () => [])
    const loaded = useState<boolean>('fleet-limo-statuses-loaded', () => false)
    const pending = ref(false)

    async function load(force = false) {
        if (loaded.value && !force) return
        pending.value = true
        try {
            statuses.value = (await api.get<{ data: LimoStatusOption[] }>('/fleet/limo-statuses')).data
            loaded.value = true
        } finally {
            pending.value = false
        }
    }

    return { statuses, pending, load }
}
