/**
 * A fleet report's days (this month so far, or `today`) and its answer: GET /reports/{report}?from&to, run when the page
 * opens. `query`: the page's other filters, read on every run.
 */
export function useFleetReport<T>(report: string, opts: { today?: boolean; query?: () => Record<string, string | undefined> } = {}) {
    const api = useFleetApi()
    const to = ref(todayYmd())
    const from = ref(opts.today ? to.value : `${to.value.slice(0, 7)}-01`)
    const data = shallowRef<T | null>(null)
    const error = ref<string | null>(null)
    const loading = ref(false)

    async function run() {
        if (!from.value || !to.value) return
        loading.value = true
        try {
            data.value = (await api.get<{ data: T }>(`/reports/${report}`, { ...opts.query?.(), from: from.value, to: to.value })).data
            error.value = null
        } catch (e) {
            // Nothing stale stays on screen or goes into Excel under the new days.
            data.value = null
            error.value = fleetError(e, 'Unable to run the report.')
        } finally {
            loading.value = false
        }
    }
    onMounted(run)
    return { from, to, data, error, loading, run }
}
