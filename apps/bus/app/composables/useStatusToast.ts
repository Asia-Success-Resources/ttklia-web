// Status toasts: the standard Nuxt UI toast (white card) with the status icon; the time bar along the bottom takes
// the status colour (green success, red error, amber warning, blue info). Replaces v2's SweetAlert popups
// (e.g. CollectionForm "Successfully fetched ticket details." / "Error!").
type StatusColor = 'success' | 'error' | 'warning' | 'info'

const ICONS: Record<StatusColor, string> = {
    success: 'i-bx-check-circle',
    error: 'i-bx-x-circle',
    warning: 'i-bx-alert-triangle',
    info: 'i-bx-info-circle',
}

export function useStatusToast() {
    const toast = useToast()
    // UToast passes `color` to its progress bar, so the time bar follows the status colour.
    const show = (color: StatusColor, title: string, description?: string) =>
        toast.add({ title, description, color, icon: ICONS[color] })
    return {
        success: (title: string, description?: string) => show('success', title, description),
        error: (title: string, description?: string) => show('error', title, description),
        warning: (title: string, description?: string) => show('warning', title, description),
        info: (title: string, description?: string) => show('info', title, description),
    }
}
