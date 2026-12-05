// Solid status toasts: the whole toast takes the status colour (green success, red error, amber warning, blue info),
// in place of v2's SweetAlert popups (e.g. CollectionForm "Successfully fetched ticket details." / "Error!").
type StatusColor = 'success' | 'error' | 'warning' | 'info'

const ICONS: Record<StatusColor, string> = {
    success: 'i-bx-check-circle',
    error: 'i-bx-x-circle',
    warning: 'i-bx-error',
    info: 'i-bx-info-circle',
}
const BG: Record<StatusColor, string> = {
    success: 'bg-success ring-success',
    error: 'bg-error ring-error',
    warning: 'bg-warning ring-warning',
    info: 'bg-info ring-info',
}

export function useStatusToast() {
    const toast = useToast()
    const show = (color: StatusColor, title: string, description?: string) =>
        toast.add({
            title,
            description,
            color,
            icon: ICONS[color],
            ui: {
                root: BG[color],
                title: 'text-white font-semibold',
                description: 'text-white/90',
                icon: 'text-white',
                close: 'text-white hover:bg-white/15 hover:text-white',
                progress: 'opacity-40',
            },
        })
    return {
        success: (title: string, description?: string) => show('success', title, description),
        error: (title: string, description?: string) => show('error', title, description),
        warning: (title: string, description?: string) => show('warning', title, description),
        info: (title: string, description?: string) => show('info', title, description),
    }
}
