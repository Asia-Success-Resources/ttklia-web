<script setup lang="ts">
// PIDS screen (user, 22 Dec 2026: "Build the PIDS screen"; doc 21 "The live departure board"). Full screen, no sign-in:
// bus.ttklia.com/pids/{code}, where code is a screen on the Displays page (its layout and platforms) or a terminal's
// slug for every platform (bus.ttklia.com/pids/lalaport). Opened by the display PC in kiosk mode (display-agent).
// GET /api/pids/{code} every 20 seconds; only the rows that changed move, the page never reloads, except once when
// staff press "Reload screen" on the Displays page (reload_token). Headings rotate through the screen's languages.
// Rows page through every 12 seconds when more departures than fit are coming.
definePageMeta({ layout: 'blank', public: true })

interface Row {
    id: string
    trip_no: string | null
    departs_at: string
    estimated_at: string | null
    destination: string
    via: string[]
    operator: string | null
    operator_code: string | null
    logo_url: string | null
    plate_no: string | null
    platform: string | null
    platform_name: string | null
    status: 'on_time' | 'delayed' | 'boarding' | 'final_call' | 'departing' | 'cancelled'
    remark: string | null
}
interface Screen {
    code: string
    layout: string
    languages: string[]
    platforms: string[] | null
    terminal: string | null
    workspace: string | null
    reload_token: string
}
interface Board { screen: Screen; rows: Row[]; version: string; server_time: string }

const route = useRoute()
const code = computed(() => String(route.params.code ?? ''))
const api = useApi()

const screen = ref<Screen | null>(null)
const rows = ref<Row[]>([])
const version = ref('')
const offline = ref(false)
const notFound = ref(false)
let firstReload: string | null = null
// Server time minus this PC's clock, so the clock and the Departing turn agree with the core.
const skew = ref(0)
const now = ref(Date.now())

useHead({ title: computed(() => `Departures · ${screen.value?.terminal ?? code.value}`), bodyAttrs: { class: 'pids-body' } })

async function fetchBoard() {
    try {
        const res = await api.get<{ data: Board }>(`/pids/${encodeURIComponent(code.value)}`)
        const board = res.data
        skew.value = Date.parse(board.server_time) - Date.now()
        screen.value = board.screen
        if (firstReload === null) firstReload = board.screen.reload_token
        else if (board.screen.reload_token !== firstReload) return window.location.reload()
        if (board.version !== version.value) {
            rows.value = board.rows
            version.value = board.version
        }
        offline.value = false
        notFound.value = false
    } catch (e) {
        const status = (e as { status?: number; statusCode?: number })?.status ?? (e as { statusCode?: number })?.statusCode
        if (status === 404) notFound.value = true
        // Keep the last board on screen with a small "reconnecting" mark (doc 21 step 4).
        offline.value = true
    }
}

// ---------------------------------------------------------------- Languages
type Lang = 'en' | 'ms' | 'zh'
const T: Record<Lang, Record<string, string>> = {
    en: { departures: 'Departures', time: 'Time', destination: 'Destination', operator: 'Operator', bus: 'Bus No.', platform: 'Platform', status: 'Status',
        on_time: 'On Time', delayed: 'Delayed', boarding: 'Boarding', final_call: 'Final Call', departing: 'Departing', cancelled: 'Cancelled',
        via: 'via', next: 'Next departures', now: 'Now departing', none: 'No more departures today', reconnecting: 'Reconnecting', expected: 'Expected' },
    ms: { departures: 'Berlepas', time: 'Masa', destination: 'Destinasi', operator: 'Operator', bus: 'No. Bas', platform: 'Platform', status: 'Status',
        on_time: 'Tepat Masa', delayed: 'Lewat', boarding: 'Menaiki', final_call: 'Panggilan Akhir', departing: 'Berlepas', cancelled: 'Dibatalkan',
        via: 'melalui', next: 'Bas seterusnya', now: 'Sedang berlepas', none: 'Tiada lagi perjalanan hari ini', reconnecting: 'Menyambung semula', expected: 'Dijangka' },
    zh: { departures: '出发', time: '时间', destination: '目的地', operator: '巴士公司', bus: '车牌', platform: '月台', status: '状态',
        on_time: '准时', delayed: '延误', boarding: '登车中', final_call: '最后登车', departing: '即将出发', cancelled: '已取消',
        via: '经', next: '下一班车', now: '即将出发', none: '今日已无班次', reconnecting: '重新连接中', expected: '预计' },
}
const langIndex = ref(0)
const langs = computed<Lang[]>(() => ((screen.value?.languages ?? ['en']).filter((l) => l in T) as Lang[]).concat().slice(0, 3))
const lang = computed<Lang>(() => langs.value[langIndex.value % Math.max(langs.value.length, 1)] ?? 'en')
const t = (key: string) => T[lang.value][key] ?? T.en[key] ?? key
// The main heading in English and the current second language together, so it never goes blank to a reader.
const tEn = (key: string) => T.en[key] ?? key

// ---------------------------------------------------------------- Time
const KL = 'Asia/Kuala_Lumpur'
const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: KL, hour: '2-digit', minute: '2-digit', hour12: false })
const fmtClock = new Intl.DateTimeFormat('en-GB', { timeZone: KL, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const fmtDate = new Intl.DateTimeFormat('en-GB', { timeZone: KL, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
const hhmm = (iso: string | null) => (iso ? fmtTime.format(new Date(iso)) : '')
const clock = computed(() => fmtClock.format(new Date(now.value + skew.value)))
// DD/MM/YYYY with the weekday (dates are DD/MM/YYYY across TTKLIA).
const today = computed(() => fmtDate.format(new Date(now.value + skew.value)).replace(',', ''))

// ---------------------------------------------------------------- Rows on screen
const isPlatformLayout = computed(() => ['platform_landscape', 'platform_portrait'].includes(screen.value?.layout ?? ''))
const PAGE = 9
const page = ref(0)
const pages = computed(() => Math.max(1, Math.ceil(rows.value.length / PAGE)))
const shown = computed(() => rows.value.slice((page.value % pages.value) * PAGE, (page.value % pages.value) * PAGE + PAGE))
const first = computed(() => rows.value[0] ?? null)
const following = computed(() => rows.value.slice(1, isPlatformLayout.value && screen.value?.layout === 'platform_portrait' ? 7 : 3))

const statusClass: Record<Row['status'], string> = {
    on_time: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40',
    delayed: 'bg-amber-500/15 text-amber-300 ring-amber-400/40',
    boarding: 'bg-sky-500/20 text-sky-200 ring-sky-300/50',
    final_call: 'bg-orange-500/25 text-orange-200 ring-orange-300/60 pids-blink',
    departing: 'bg-rose-500/25 text-rose-200 ring-rose-300/60 pids-blink',
    cancelled: 'bg-white/5 text-white/50 ring-white/20 line-through',
}

// ---------------------------------------------------------------- Timers
const timers: ReturnType<typeof setInterval>[] = []
onMounted(() => {
    fetchBoard()
    timers.push(setInterval(fetchBoard, 20_000))
    timers.push(setInterval(() => (now.value = Date.now()), 1_000))
    timers.push(setInterval(() => langIndex.value++, 8_000))
    timers.push(setInterval(() => page.value++, 12_000))
})
onBeforeUnmount(() => timers.forEach(clearInterval))
</script>

<template>
    <div class="pids flex h-screen w-screen cursor-none flex-col overflow-hidden bg-[#06142e] text-white select-none">
        <!-- Header: terminal, rotating title, clock -->
        <header class="flex items-center justify-between gap-6 bg-gradient-to-r from-[#0b2a5b] to-[#06142e] px-[2.2vw] py-[1.4vh] shadow-lg">
            <div class="flex items-center gap-[1.2vw]">
                <img src="/img/logo.png" alt="" class="h-[5.5vh] w-auto rounded bg-white p-1">
                <div>
                    <div class="text-[1.4vw] leading-tight font-semibold text-white/70">{{ screen?.terminal ?? '' }}</div>
                    <div class="flex items-baseline gap-[0.8vw] text-[2.6vw] leading-tight font-bold">
                        <UIcon name="i-bx-bus" class="size-[2.4vw] self-center text-amber-300" />
                        <span>{{ tEn('departures') }}</span>
                        <Transition name="pids-fade" mode="out-in">
                            <span v-if="lang !== 'en'" :key="lang" class="text-[2vw] font-semibold text-amber-300">{{ t('departures') }}</span>
                        </Transition>
                        <span v-if="isPlatformLayout && screen?.platforms?.length" class="ml-[1vw] rounded-lg bg-amber-400 px-[0.8vw] text-[2vw] text-[#06142e]">
                            {{ t('platform') }} {{ screen.platforms.join(' · ') }}
                        </span>
                    </div>
                </div>
            </div>
            <div class="text-right">
                <div class="font-mono text-[3vw] leading-none font-bold tabular-nums">{{ clock }}</div>
                <div class="mt-[0.4vh] text-[1.1vw] text-white/70">{{ today }}</div>
            </div>
        </header>

        <div v-if="notFound && !rows.length" class="flex flex-1 items-center justify-center text-[2vw] text-white/60">
            Screen “{{ code }}” is not set up. Add it on the Displays page.
        </div>

        <!-- Departure board: a table of the coming buses -->
        <main v-else-if="!isPlatformLayout" class="flex min-h-0 flex-1 flex-col overflow-hidden px-[1.6vw] pt-[1.2vh] pb-[0.8vh]">
            <div class="grid grid-cols-[9vw_1fr_19vw_11vw_8vw_13vw] items-center gap-[1vw] border-b-2 border-amber-400/60 px-[1vw] pb-[0.8vh] text-[1.15vw] font-semibold tracking-wide text-amber-300 uppercase">
                <Transition v-for="k in ['time', 'destination', 'operator', 'bus', 'platform', 'status']" :key="k" name="pids-fade" mode="out-in">
                    <span :key="lang" :class="{ 'text-center': k === 'platform' || k === 'status' }">{{ t(k) }}</span>
                </Transition>
            </div>
            <TransitionGroup tag="div" name="pids-row" class="relative flex-1">
                <div
                    v-for="(r, i) in shown"
                    :key="r.id"
                    class="grid h-[8.6vh] grid-cols-[9vw_1fr_19vw_11vw_8vw_13vw] items-center gap-[1vw] px-[1vw]"
                    :class="i % 2 ? 'bg-white/[0.03]' : 'bg-white/[0.07]'"
                >
                    <div class="font-mono tabular-nums">
                        <div class="text-[2.3vw] leading-none font-bold" :class="r.estimated_at ? 'text-white/50 line-through decoration-2' : ''">{{ hhmm(r.departs_at) }}</div>
                        <div v-if="r.estimated_at" class="text-[1.5vw] leading-none font-bold text-amber-300">{{ hhmm(r.estimated_at) }}</div>
                    </div>
                    <div class="min-w-0">
                        <div class="truncate text-[2.1vw] leading-tight font-bold">{{ r.destination }}</div>
                        <div v-if="r.via.length" class="truncate text-[1.05vw] text-white/60">{{ t('via') }} {{ r.via.join(' · ') }}</div>
                    </div>
                    <div class="flex min-w-0 items-center gap-[0.7vw]">
                        <span class="flex size-[3.6vw] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
                            <img v-if="r.logo_url" :src="r.logo_url" alt="" class="max-h-full max-w-full object-contain">
                            <span v-else class="text-[1vw] font-bold text-[#06142e]">{{ (r.operator_code ?? '').slice(0, 4) }}</span>
                        </span>
                        <span class="truncate text-[1.35vw] font-semibold">{{ r.operator }}</span>
                    </div>
                    <div class="truncate font-mono text-[1.35vw] font-semibold tracking-wide text-white/90">{{ r.plate_no ?? '' }}</div>
                    <div class="text-center">
                        <span v-if="r.platform" class="inline-flex min-w-[4vw] items-center justify-center rounded-lg bg-amber-400 px-[0.6vw] py-[0.3vh] text-[2.2vw] leading-tight font-extrabold text-[#06142e]">{{ r.platform }}</span>
                        <span v-else class="text-[1.6vw] text-white/40">–</span>
                    </div>
                    <div class="text-center">
                        <Transition name="pids-fade" mode="out-in">
                            <span :key="lang + r.status" class="inline-block w-full rounded-lg px-[0.5vw] py-[0.6vh] text-[1.35vw] font-bold ring-1" :class="statusClass[r.status]">{{ t(r.status) }}</span>
                        </Transition>
                    </div>
                </div>
            </TransitionGroup>
            <div v-if="!rows.length && screen" class="flex flex-1 items-center justify-center text-[2vw] text-white/60">{{ t('none') }}</div>
        </main>

        <!-- Platform screen: the next bus large, then the ones after it -->
        <main v-else class="flex min-h-0 flex-1 flex-col gap-[2vh] overflow-hidden p-[2vw]">
            <section v-if="first" class="rounded-2xl bg-white/[0.07] p-[2.2vw] ring-1 ring-white/10">
                <div class="flex items-center justify-between gap-[2vw]">
                    <div class="font-mono text-[6vw] leading-none font-extrabold tabular-nums">
                        {{ hhmm(first.estimated_at ?? first.departs_at) }}
                    </div>
                    <span class="rounded-xl px-[1.4vw] py-[1vh] text-[2.4vw] font-bold ring-2" :class="statusClass[first.status]">{{ t(first.status) }}</span>
                </div>
                <div class="mt-[2vh] text-[4.4vw] leading-tight font-extrabold">{{ first.destination }}</div>
                <div v-if="first.via.length" class="mt-[0.6vh] text-[1.8vw] text-white/70">{{ t('via') }} {{ first.via.join(' · ') }}</div>
                <div class="mt-[2.4vh] flex flex-wrap items-center gap-[2vw]">
                    <span class="flex items-center gap-[1vw]">
                        <span class="flex size-[5vw] items-center justify-center overflow-hidden rounded-xl bg-white">
                            <img v-if="first.logo_url" :src="first.logo_url" alt="" class="max-h-full max-w-full object-contain">
                            <span v-else class="text-[1.4vw] font-bold text-[#06142e]">{{ (first.operator_code ?? '').slice(0, 4) }}</span>
                        </span>
                        <span class="text-[2.2vw] font-semibold">{{ first.operator }}</span>
                    </span>
                    <span v-if="first.plate_no" class="rounded-lg border-2 border-white/60 px-[1vw] font-mono text-[2.2vw] font-bold tracking-wider">{{ first.plate_no }}</span>
                    <span v-if="first.platform" class="rounded-lg bg-amber-400 px-[1vw] text-[2.2vw] font-extrabold text-[#06142e]">{{ t('platform') }} {{ first.platform }}</span>
                </div>
            </section>
            <div v-if="following.length" class="text-[1.5vw] font-semibold tracking-wide text-amber-300 uppercase">{{ t('next') }}</div>
            <TransitionGroup tag="div" name="pids-row" class="flex flex-col gap-[1vh]">
                <div v-for="r in following" :key="r.id" class="flex items-center gap-[1.5vw] rounded-xl bg-white/[0.05] px-[1.5vw] py-[1.2vh]">
                    <span class="font-mono text-[2.4vw] font-bold tabular-nums">{{ hhmm(r.estimated_at ?? r.departs_at) }}</span>
                    <span class="min-w-0 flex-1 truncate text-[2.1vw] font-bold">{{ r.destination }}</span>
                    <span class="truncate text-[1.5vw] text-white/80">{{ r.operator }}</span>
                    <span v-if="r.platform && (screen?.platforms?.length ?? 0) !== 1" class="rounded-md bg-amber-400 px-[0.6vw] text-[1.6vw] font-extrabold text-[#06142e]">{{ r.platform }}</span>
                    <span class="rounded-lg px-[0.8vw] py-[0.4vh] text-[1.3vw] font-bold ring-1" :class="statusClass[r.status]">{{ t(r.status) }}</span>
                </div>
            </TransitionGroup>
            <div v-if="!rows.length && screen" class="flex flex-1 items-center justify-center text-[2.4vw] text-white/60">{{ t('none') }}</div>
        </main>

        <footer class="flex items-center justify-between bg-[#0b2a5b]/70 px-[2vw] py-[0.8vh] text-[1vw] text-white/60">
            <span>
                <span v-if="!isPlatformLayout && pages > 1">{{ (page % pages) + 1 }} / {{ pages }}</span>
            </span>
            <span v-if="offline" class="flex items-center gap-[0.4vw] text-amber-300">
                <span class="size-[0.7vw] animate-pulse rounded-full bg-amber-300" />{{ t('reconnecting') }}
            </span>
            <span>ttklia.com</span>
        </footer>
    </div>
</template>

<style>
body.pids-body { background: #06142e; overflow: hidden; }
.pids-blink { animation: pids-blink 1.2s ease-in-out infinite; }
@keyframes pids-blink { 50% { opacity: 0.45; } }
.pids-fade-enter-active, .pids-fade-leave-active { transition: opacity 0.35s ease; }
.pids-fade-enter-from, .pids-fade-leave-to { opacity: 0; }
.pids-row-move, .pids-row-enter-active, .pids-row-leave-active { transition: all 0.6s ease; }
.pids-row-enter-from { opacity: 0; transform: translateY(1.5vh); }
.pids-row-leave-to { opacity: 0; transform: translateX(-2vw); }
.pids-row-leave-active { position: absolute; width: 100%; }
</style>
