const EVERY_MS = 30_000
const TRIED_KEY = 'pids.reloaded'
/** The same build is tried again only after this long, so a server that keeps sending the old page causes no loop. */
const RETRY_MS = 5 * 60_000

/**
 * Reloads a display screen once a new build of this app is live, since nobody stands at it to refresh (user, 31 Dec
 * 2026). Every build has its own id in /_nuxt/builds/latest.json. It must be seen twice in a row, so the release has
 * settled, the page itself must answer, so a screen is never left on an error page, and `busy` (an announcement) waits.
 */
export function useReloadOnDeploy(busy: () => boolean) {
    const { buildId, baseURL, buildAssetsDir } = useRuntimeConfig().app
    let seen = ''
    let timer: ReturnType<typeof setInterval> | undefined

    async function check() {
        try {
            const res = await fetch(`${baseURL}${buildAssetsDir}builds/latest.json`.replace(/\/{2,}/g, '/') + `?t=${Date.now()}`, { cache: 'no-store' })
            const id = res.ok ? String(((await res.json()) as { id?: string }).id ?? '') : ''
            if (!id || id === buildId) return void (seen = '')
            if (id !== seen) return void (seen = id)
            const [triedId, at] = (sessionStorage.getItem(TRIED_KEY) ?? '').split('|')
            if (busy() || (triedId === id && Date.now() - Number(at) < RETRY_MS)) return
            if (!(await fetch(window.location.href, { cache: 'no-store' })).ok || busy()) return
            sessionStorage.setItem(TRIED_KEY, `${id}|${Date.now()}`)
            window.location.reload()
        } catch { /* offline: the next check */ }
    }

    onMounted(() => {
        if (!import.meta.dev) timer = setInterval(check, EVERY_MS)
    })
    onBeforeUnmount(() => clearInterval(timer))
}
