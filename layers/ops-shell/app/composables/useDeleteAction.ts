/**
 * Delete with a confirm popup, the same on every page (user, 3 Dec 2026: every module has create, edit and delete).
 * `ask({ title, message, run })` opens it; `run()` deletes. A refusal from the API (409 `in_use` and the like) shows
 * in the popup, which stays open; success closes it and toasts `done`. Render with <OpsDeleteModal :action="del" />.
 */
export function useDeleteAction() {
    const state = reactive({
        open: false,
        busy: false,
        title: '',
        message: '',
        error: null as string | null,
        done: 'Deleted',
        run: null as null | (() => Promise<unknown>),
    })
    const toast = useToast()

    function ask(options: { title: string; message?: string; done?: string; run: () => Promise<unknown> }) {
        Object.assign(state, { message: 'This cannot be undone.', done: 'Deleted', ...options, error: null, open: true, busy: false })
    }
    async function confirm() {
        if (!state.run || state.busy) return
        state.busy = true
        state.error = null
        try {
            await state.run()
            state.open = false
            toast.add({ title: state.done, color: 'success' })
        } catch (e) {
            const data = (e as { data?: { detail?: string; message?: string; errors?: Record<string, string[]> } })?.data
            state.error = (data?.errors ? Object.values(data.errors)[0]?.[0] : undefined) ?? data?.detail ?? data?.message ?? 'Unable to delete.'
        } finally {
            state.busy = false
        }
    }
    return { state, ask, confirm }
}
