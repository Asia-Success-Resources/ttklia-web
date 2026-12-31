/**
 * Reads out each bus's final call once on a PIDS screen (user, 31 Dec 2026; doc 21 "Announcements"). The board sends the
 * sentence in each language while a row is at final call, with a clip's address when the core has one; without a clip
 * the browser's own voice reads it, and a language the browser has no voice for is left out.
 *
 * One bus at a time, in departure order. What was read is kept in this browser, so a reload does not repeat it; a delay
 * changes the time, so the bus is called again. A browser that blocks sound until someone clicks sets `blocked`; one that
 * could read a call in no language at all (no clip and no voice) sets `voiceless`, and the call is tried again.
 */
export interface PidsCall { id: string; leaves: string; announcement: Record<string, { text: string; url: string | null }> | null }

const SAID_KEY = 'pids.said'
const VOICES: Record<string, string[]> = { en: ['en-GB', 'en'], ms: ['ms', 'id'], zh: ['zh-CN', 'cmn', 'zh'] }
/** A clip or voice that never reports its end must not stop the ones after it. */
const MAX_MS = 60_000

export function usePidsAnnouncer(enabled: Ref<boolean>, languages: Ref<string[]>, serverNow: () => number) {
    const blocked = ref(false)
    const voiceless = ref(false)
    const speaking = ref(false)
    let queue: PidsCall[] = []
    let audio: HTMLAudioElement | null = null
    let said: string[] = []
    try { said = JSON.parse(localStorage.getItem(SAID_KEY) ?? '[]') } catch { /* unreadable: start afresh */ }

    const key = (c: PidsCall) => `${c.id}|${c.leaves}`
    function markSaid(c: PidsCall) {
        said = [...said, key(c)].slice(-300)
        try { localStorage.setItem(SAID_KEY, JSON.stringify(said)) } catch { /* private window: kept for this page only */ }
    }

    /** The calls on the board now; the ones not read yet are read. */
    function update(calls: PidsCall[]) {
        queue = calls.filter((c) => c.announcement && !said.includes(key(c)))
        void run()
    }

    async function run() {
        if (speaking.value || blocked.value || !enabled.value) return
        speaking.value = true
        try {
            while (enabled.value && queue.length) {
                const call = queue.shift()!
                if (said.includes(key(call)) || Date.parse(call.leaves) <= serverNow()) continue
                let heard = false
                for (const lang of languages.value) {
                    const part = call.announcement?.[lang]
                    if (!part || !enabled.value) continue
                    const result = await play(lang, part)
                    if (result === 'blocked') {
                        blocked.value = true
                        queue.unshift(call) // read after the click
                        return
                    }
                    if (result === 'done') heard = true
                }
                if (!enabled.value) return // turned off meanwhile
                voiceless.value = !heard
                if (heard) markSaid(call)
            }
        } finally {
            speaking.value = false
        }
    }

    async function play(lang: string, part: { text: string; url: string | null }) {
        const result = part.url ? await playClip(part.url) : 'failed'
        return result === 'failed' ? speak(lang, part.text) : result
    }

    function playClip(url: string) {
        return new Promise<'done' | 'failed' | 'blocked'>((resolve) => {
            const a = (audio = new Audio(url))
            const timer = setTimeout(() => { a.pause(); resolve('done') }, MAX_MS)
            const end = (r: 'done' | 'failed' | 'blocked') => { clearTimeout(timer); resolve(r) }
            a.onended = () => end('done')
            a.onpause = () => end('done')
            a.onerror = () => end('failed')
            a.play().catch((e: DOMException) => end(e.name === 'NotAllowedError' ? 'blocked' : 'failed'))
        })
    }

    function speak(lang: string, text: string) {
        return new Promise<'done' | 'none' | 'blocked'>((resolve) => {
            const synth = window.speechSynthesis
            const voices = synth?.getVoices() ?? []
            const voice = (VOICES[lang] ?? [lang]).map((l) => voices.find((v) => v.lang.replace('_', '-').startsWith(l))).find(Boolean)
            if (!synth || !voice) return resolve('none')
            const u = new SpeechSynthesisUtterance(text)
            u.voice = voice
            u.lang = voice.lang
            u.rate = 0.85
            const timer = setTimeout(() => { synth.cancel(); resolve('done') }, MAX_MS)
            u.onend = () => { clearTimeout(timer); resolve('done') }
            u.onerror = (e) => { clearTimeout(timer); resolve(e.error === 'not-allowed' ? 'blocked' : 'done') }
            synth.speak(u)
        })
    }

    /** After a click, which lets the browser play sound. */
    function unblock() {
        blocked.value = false
        void run()
    }

    function stop() {
        audio?.pause()
        window.speechSynthesis?.cancel()
    }

    onMounted(() => window.speechSynthesis?.getVoices()) // Chromium loads its voices on the first ask
    onBeforeUnmount(() => { queue = []; stop() })
    return { update, unblock, stop, blocked, voiceless, speaking }
}
