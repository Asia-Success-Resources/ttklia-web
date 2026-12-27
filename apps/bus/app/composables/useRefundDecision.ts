/**
 * Approve or reject a refund request (v2's Approve Refund and Reject Refund), on the booking page and the Refunds page:
 * POST …/refunds/{id}/approve and …/reject with a reason. Nobody decides their own request; the API refuses it.
 * Render the popups with <RefundDecisionModals :decision="…" />; `done` reloads the page's data.
 */
export function useRefundDecision(done: () => unknown) {
    const api = useApi()
    const { slug } = useWorkspace()
    const toast = useToast()
    const rejecting = useReasonAction()
    const approving = useFormModal(() => ({ id: 0, amount_sen: 0 }))
    const path = (id: number, action: string) => api.workspacePath(slug.value ?? '', `/refunds/${id}/${action}`)

    function approve(refund: { id: number; amount_sen: number }) {
        approving.show({ id: refund.id, amount_sen: refund.amount_sen })
    }
    async function submitApprove() {
        if (await approving.submit((d) => api.post(path(d.id, 'approve'), {}, `refund-approve-${d.id}`))) {
            toast.add({ title: 'Refund approved', color: 'success', icon: 'i-bx-check-circle' })
            await done()
        }
    }
    function reject(refund: { id: number }) {
        rejecting.ask({
            title: 'Reject Refund',
            description: 'The booking stays cancelled and stays out of the sales.',
            submitLabel: 'Reject Refund',
            run: async (reason) => {
                await api.post(path(refund.id, 'reject'), { reason })
                toast.add({ title: 'Refund rejected', color: 'success', icon: 'i-bx-check-circle' })
                await done()
            },
        })
    }

    return { approve, reject, submitApprove, approving: approving.form, rejecting }
}
