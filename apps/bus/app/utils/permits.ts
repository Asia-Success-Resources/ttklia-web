import type { PermitDoc } from '../../../../layers/bus-common/app/components/PermitPreview.vue'

// Bus operators' APAD documents (route permit, operator licence), as GET …/bus/operator-permits and …/companies send them.
export interface PermitRow extends Record<string, unknown>, PermitDoc {
    id: number; bus_company: number | null; operator: string | null
    status: 'submitted' | 'accepted' | 'route_missing'; missing_terminal: string | null; submitted_at: string; submitted_by_name: string | null; reviewed_at: string | null
    reviewed_by_name: string | null
}
export interface PermitStanding extends Record<string, unknown> {
    bus_company: number; name: string | null; number: string | null; expires_on: string | null; renew_by: string | null; days_left: number | null
    state: 'none' | 'valid' | 'renew' | 'expired'; submitted: boolean; permit: 'none' | 'submitted' | 'accepted' | 'route_missing'; missing_terminal: string | null
    /** The licence and route permit it speaks of, to view. Only when asked for one company. */
    licence_file?: PermitDoc | null; permit_file?: PermitDoc | null
}

type Label = readonly [string, 'neutral' | 'success' | 'warning' | 'error']
/** Badges for a company's licence; a licence waiting for review shows next to the one in force, or alone. */
export const licenceStates = (s: PermitStanding): Label[] => {
    const state = { none: ['Not uploaded', 'neutral'], valid: ['Valid', 'success'], renew: ['Renew now', 'warning'], expired: ['Expired', 'error'] } as const
    return [...(s.state === 'none' && s.submitted ? [] : [state[s.state]]), ...(s.submitted ? [['To review', 'warning'] as const] : [])]
}
/** Badge for a document, or for a company's latest route permit (`none` = nothing uploaded). */
export const permitStatus = (status: PermitStanding['permit'], missing: string | null): Label =>
    status === 'route_missing' ? [`${missing} missing`, 'error'] : ({ none: ['Not uploaded', 'neutral'], submitted: ['To review', 'warning'], accepted: ['Accepted', 'success'] } as const)[status]
