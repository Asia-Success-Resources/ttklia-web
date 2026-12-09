// Status icon on every toast, in every app: a toast added with a status colour and no icon of its own gets the
// matching Boxicon (green tick, red cross, amber warning, blue info). Pages keep calling
// useToast().add({ title, color }) as before. A toast that passes its own `icon` keeps it (`icon: ''` shows none).
// Nuxt UI keeps toasts in useState('toasts').
const STATUS_ICONS: Record<string, string> = {
    success: 'i-bx-check-circle',
    error: 'i-bx-x-circle',
    warning: 'i-bx-alert-triangle',
    info: 'i-bx-info-circle',
}

interface ToastLike {
    color?: string
    icon?: string
    avatar?: unknown
}

export default defineNuxtPlugin(() => {
    const toasts = useState<ToastLike[]>('toasts', () => [])
    watch(
        toasts,
        (list) => {
            for (const toast of list) {
                if (!('icon' in toast) && !toast.avatar && toast.color && STATUS_ICONS[toast.color]) {
                    toast.icon = STATUS_ICONS[toast.color]
                }
            }
        },
        { deep: true, immediate: true, flush: 'sync' },
    )
})
