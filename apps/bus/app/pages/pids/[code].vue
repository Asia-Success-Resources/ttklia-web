<script setup lang="ts">
import type { PidsAd } from '~/components/PidsAds.vue'

// PIDS screen (user, 22 Dec 2026: "Build the PIDS screen"; doc 21 "The live departure board"). Full screen, no sign-in:
// display.ttklia.com/{code} (user, 31 Dec 2026; app/router.options.ts) and bus.ttklia.com/pids/{code}, where code is a
// screen on the Displays page (its layout and platforms) or a terminal's slug for every platform
// (display.ttklia.com/lalaport). Opened by the display PC in kiosk mode (display-agent).
// GET /api/pids/{code} every 20 seconds; only the rows that changed move, the page never reloads, except once when
// staff press "Reload screen" on the Displays page (reload_token), and after a release (useReloadOnDeploy). Headings rotate through the screen's languages.
// The look is v2's board (lalaport-pids.asrticket.com?ui=new; user, 31 Dec 2026): black and red, two columns of buses on a
// landscape screen, one on a portrait or very wide one, the next departures only.
// A platform screen (layouts platform_landscape and platform_portrait, or {terminal}-{platforms} such as lalaport-3 or
// lalaport-3-5 without setting it up) shows the next bus of its bays, as v2's /platforms/3 and /vplatforms/3.
// Three types of display (user, 31 Dec 2026): normal (with sound), silent, and ads (with sound, and ads on a fifth).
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
    status: 'on_time' | 'delayed' | 'arriving' | 'boarding' | 'final_call' | 'departing' | 'cancelled'
    remark: string | null
    announcement: PidsCall['announcement']
}
interface Screen {
    code: string
    layout: string
    languages: string[]
    platforms: string[] | null
    /** null: a terminal's own address, not set up on the Displays page. */
    type: 'normal' | 'silent' | 'ads' | null
    plays_audio: boolean
    ads: PidsAd[]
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
    if (!code.value) return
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
        announcer.update(board.rows.map((r) => ({ id: r.id, leaves: r.estimated_at ?? r.departs_at, announcement: r.announcement })))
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
    en: { departures: 'Departure', time: 'Time', destination: 'Destination', operator: 'Company', trip: 'Trip No.', bus: 'Bus No.', platform: 'Platform', status: 'Status',
        on_time: 'On Time', delayed: 'Delayed', arriving: 'Arriving', boarding: 'Boarding', final_call: 'Final Call', departing: 'Departing', cancelled: 'Cancelled',
        via: 'via', leaves: 'Departing', now: 'Now departing', none: 'No more departures today', reconnecting: 'Reconnecting', expected: 'Expected' },
    ms: { departures: 'Berlepas', time: 'Masa', destination: 'Destinasi', operator: 'Syarikat', trip: 'No. Trip', bus: 'No. Bas', platform: 'Platform', status: 'Status',
        on_time: 'Tepat Masa', delayed: 'Lewat', arriving: 'Sedang Tiba', boarding: 'Menaiki', final_call: 'Panggilan Akhir', departing: 'Berlepas', cancelled: 'Dibatalkan',
        via: 'melalui', leaves: 'Berlepas', now: 'Sedang berlepas', none: 'Tiada lagi perjalanan hari ini', reconnecting: 'Menyambung semula', expected: 'Dijangka' },
    zh: { departures: '出发', time: '时间', destination: '目的地', operator: '巴士公司', trip: '班次', bus: '车牌', platform: '月台', status: '状态',
        on_time: '准时', delayed: '延误', arriving: '进站中', boarding: '登车中', final_call: '最后登车', departing: '即将出发', cancelled: '已取消',
        via: '经', leaves: '发车', now: '即将出发', none: '今日已无班次', reconnecting: '重新连接中', expected: '预计' },
}
const langIndex = ref(0)
const langs = computed<Lang[]>(() => ((screen.value?.languages ?? ['en']).filter((l) => l in T) as Lang[]).concat().slice(0, 3))
const lang = computed<Lang>(() => langs.value[langIndex.value % Math.max(langs.value.length, 1)] ?? 'en')
const t = (key: string) => T[lang.value][key] ?? T.en[key] ?? key

// ---------------------------------------------------------------- Sound: each bus's final call, read once
// On for the types with sound, never on a silent one. A terminal's own address starts without sound. The speaker button at
// the bottom right changes it, which this browser remembers.
const SOUND_KEY = `pids.sound.${code.value}`
const soundChoice = ref<string | null>(null)
const silent = computed(() => screen.value?.type === 'silent')
const soundOn = computed(() => !silent.value && (soundChoice.value ? soundChoice.value === '1' : screen.value?.plays_audio ?? false))
const announcer = usePidsAnnouncer(soundOn, langs, () => Date.now() + skew.value)
useReloadOnDeploy(() => announcer.speaking.value)
const soundBlocked = computed(() => soundOn.value && announcer.blocked.value)
const soundMissing = computed(() => soundOn.value && announcer.voiceless.value)
function toggleSound() {
    if (!soundBlocked.value) {
        soundChoice.value = soundOn.value ? '0' : '1'
        localStorage.setItem(SOUND_KEY, soundChoice.value)
    }
    if (soundOn.value) announcer.unblock()
    else announcer.stop()
}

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
// The board is drawn on a canvas of a fixed width and scaled to its part of the screen, as in v2, so it looks the same on
// every screen; the canvas's height follows the shape, and as many buses as fit are shown.
const ads = computed(() => (screen.value?.ads ?? []).filter((a) => a.url))
const view = ref({ w: 1920, h: 1080 })
/** Ads take the right fifth, or the bottom fifth of a portrait screen (user, 1 Jan 2027: a quarter was too big). */
const BOARD_SHARE = 0.8
const adsBelow = computed(() => view.value.h > view.value.w)
const area = computed(() => ({
    w: view.value.w * (ads.value.length && !adsBelow.value ? BOARD_SHARE : 1),
    h: view.value.h * (ads.value.length && adsBelow.value ? BOARD_SHARE : 1),
}))
/** A platform screen's bays under each other. One opened without setup follows the screen's own shape. */
const tall = computed(() => (screen.value?.type === null ? area.value.h > area.value.w : screen.value?.layout === 'platform_portrait'))
const shape = computed<'split' | 'portrait' | 'wide'>(() => {
    if (isPlatformLayout.value) return tall.value ? 'portrait' : 'split'
    if (area.value.h > area.value.w) return 'portrait'
    return area.value.w / area.value.h >= 2.5 ? 'wide' : 'split'
})
const SHAPES = {
    split: { width: 1920, panels: 2, around: 257, row: 136 },
    portrait: { width: 1080, panels: 1, around: 390, row: 124 },
    wide: { width: 1408, panels: 1, around: 135, row: 40 },
}
const canvas = computed(() => {
    const scale = area.value.w / SHAPES[shape.value].width
    return { width: SHAPES[shape.value].width, height: area.value.h / scale, scale }
})
const perPanel = computed(() => Math.max(1, Math.floor((canvas.value.height - SHAPES[shape.value].around) / SHAPES[shape.value].row)))
const panels = computed(() => Array.from({ length: SHAPES[shape.value].panels }, (_, i) => rows.value.slice(i * perPanel.value, (i + 1) * perPanel.value)))
const areaStyle = computed(() => ({ width: `${area.value.w}px`, height: `${area.value.h}px` }))
const canvasStyle = computed(() => ({ width: `${canvas.value.width}px`, height: `${canvas.value.height}px`, transform: `scale(${canvas.value.scale})` }))
function measure() {
    view.value = { w: window.innerWidth, h: window.innerHeight }
}
const turn = ref(0)
const stopsOf = (r: Row) => [...r.via, r.destination]
const colourOf = (platform: string | null) => bayColour(screen.value?.workspace, platform)
/** Logos drawn for the black board, shown without the white plate (user, 2 Jan 2027). Other terminals keep the plate. */
const LOGOS: Record<string, string> = { lalaport: '/img/pids/lalaport-dark.png' }
const ownLogo = computed(() => LOGOS[screen.value?.workspace ?? ''] ?? null)
const logo = computed(() => ownLogo.value ?? '/img/logo-full.png')
/** A stretched board with sound has room for the trip number and the bus's plate (user, 2 Jan 2027). */
const showsBus = computed(() => !!screen.value && shape.value === 'wide' && !silent.value)
const columns = computed(() => ['time', 'operator', ...(showsBus.value ? ['trip', 'bus'] : []), 'destination', 'platform', 'status'])
const TIP = 'Maximize your travel experience by packing efficiently. Choose versatile clothing, pack travel-sized toiletries, and don\'t forget essentials'
// The bays of a platform screen with the next bus of each, two at a time.
const bays = computed(() => {
    const codes = screen.value?.platforms?.length ? screen.value.platforms.map(String) : [...new Set(rows.value.map((r) => r.platform).filter((p): p is string => !!p))].sort()
    return codes.map((platform) => ({ platform, row: rows.value.find((r) => r.platform === platform) ?? null }))
})
const bayPage = ref(0)
const shownBays = computed(() => {
    const from = (bayPage.value % Math.max(1, Math.ceil(bays.value.length / 2))) * 2
    return bays.value.slice(from, from + 2)
})
const fmtTime12 = new Intl.DateTimeFormat('en-US', { timeZone: KL, hour: '2-digit', minute: '2-digit', hour12: true })
const time12 = (iso: string | null) => (iso ? fmtTime12.format(new Date(iso)).replace(/\s/g, '') : '')

const statusClass: Record<Row['status'], string> = {
    on_time: 'text-[#33e07a]',
    delayed: 'text-[#ffd23f]',
    arriving: 'text-[#4db8ff]',
    boarding: 'text-[#33e07a]',
    final_call: 'text-[#ff5b5f] pids-blink',
    departing: 'text-[#ff5b5f] pids-blink',
    cancelled: 'text-[#ff5b5f] line-through',
}

// ---------------------------------------------------------------- Timers
const timers: ReturnType<typeof setInterval>[] = []
onMounted(() => {
    soundChoice.value = localStorage.getItem(SOUND_KEY)
    fetchBoard()
    timers.push(setInterval(fetchBoard, 20_000))
    timers.push(setInterval(() => (now.value = Date.now()), 1_000))
    timers.push(setInterval(() => langIndex.value++, 8_000))
    timers.push(setInterval(() => turn.value++, 3_000))
    timers.push(setInterval(() => bayPage.value++, 6_000))
    measure()
    window.addEventListener('resize', measure)
})
onBeforeUnmount(() => {
    timers.forEach(clearInterval)
    window.removeEventListener('resize', measure)
})
</script>

<template>
    <div class="flex h-screen w-screen cursor-none overflow-hidden bg-black text-white select-none" :class="{ 'flex-col': adsBelow }">
    <div class="shrink-0 overflow-hidden" :style="areaStyle">
    <div class="pids relative flex origin-top-left flex-col" :class="[`pids-${shape}`, { 'pids-bus': showsBus }]" :style="canvasStyle">
        <header v-if="!isPlatformLayout" class="st-header">
            <div class="st-header-main">
                <div class="st-logo-plate" :class="{ 'is-bare': ownLogo }"><img :src="logo" :alt="screen?.terminal ?? ''"></div>
                <div class="st-title-row">
                    <div class="st-bus-badge">
                        <svg viewBox="0 0 64 64" aria-hidden="true">
                            <rect x="10" y="4" width="44" height="46" rx="8" fill="#fff" /><rect x="15" y="10" width="34" height="20" rx="3" fill="#ff2f34" />
                            <circle cx="20" cy="40" r="3.5" fill="#ff2f34" /><circle cx="44" cy="40" r="3.5" fill="#ff2f34" />
                            <rect x="14" y="50" width="8" height="9" rx="2" fill="#fff" /><rect x="42" y="50" width="8" height="9" rx="2" fill="#fff" />
                        </svg>
                    </div>
                    <Transition name="pids-fade" type="transition" mode="out-in"><span :key="lang" class="st-title">{{ t('departures') }}</span></Transition>
                </div>
                <div class="st-clock">
                    <div class="st-clock-date">{{ today }}</div>
                    <div class="st-clock-time">{{ clock }}</div>
                </div>
            </div>
            <div class="st-header-rule" />
        </header>

        <div v-else-if="tall" class="flex shrink-0 justify-center pt-[34px] pb-[6px]">
            <div class="st-logo-plate" :class="{ 'is-bare': ownLogo }"><img :src="logo" :alt="screen?.terminal ?? ''"></div>
        </div>

        <div v-if="!code" class="flex flex-1 items-center justify-center text-[36px] text-[#b5b5b5]">
            Add the terminal to the address, such as /lalaport.
        </div>
        <div v-else-if="notFound && !rows.length" class="flex flex-1 items-center justify-center text-[36px] text-[#b5b5b5]">
            Screen “{{ code }}” is not set up. Add it on the Displays page.
        </div>

        <!-- Departure board: the coming buses -->
        <main v-else-if="!isPlatformLayout" class="st-back relative flex min-h-0 flex-1">
            <div v-for="(panel, p) in panels" :key="p" class="st-panel">
                <div class="st-grid st-cols">
                    <Transition v-for="k in columns" :key="k" name="pids-fade" type="transition" mode="out-in">
                        <div :key="lang">{{ t(k) }}</div>
                    </Transition>
                </div>
                <TransitionGroup tag="div" name="pids-row" class="st-list">
                    <div v-for="r in panel" :key="r.id" class="st-grid st-row" :style="{ height: `${100 / perPanel}%` }">
                        <div class="st-time">
                            <div :class="{ 'st-time-old': r.estimated_at }">{{ hhmm(r.departs_at) }}</div>
                            <div v-if="r.estimated_at" class="text-[#ffd23f]">{{ hhmm(r.estimated_at) }}</div>
                        </div>
                        <div class="st-company">
                            <div v-if="r.logo_url" class="st-company-logo"><img :src="r.logo_url" alt=""></div>
                            <div class="st-company-name">{{ r.operator }}</div>
                        </div>
                        <template v-if="showsBus">
                            <div class="st-code">{{ r.trip_no || '–' }}</div>
                            <div class="st-code">{{ r.plate_no || '–' }}</div>
                        </template>
                        <PidsStops :stops="stopsOf(r)" :turn="turn" class="st-dest" />
                        <div class="st-platform" :class="{ 'is-empty': !r.platform }">
                            <span :class="{ 'st-bay': colourOf(r.platform) }" :style="{ backgroundColor: colourOf(r.platform) ?? undefined }">{{ r.platform || '–' }}</span>
                        </div>
                        <Transition name="pids-fade" type="transition" mode="out-in">
                            <!-- The blink is on the inner word: on the fading element, Vue waits a whole blink before it changes the language. -->
                            <div :key="lang + r.status" class="st-status"><span class="inline-block" :class="statusClass[r.status]">{{ t(r.status) }}</span></div>
                        </Transition>
                    </div>
                </TransitionGroup>
            </div>
            <div v-if="!rows.length && screen" class="absolute inset-0 flex items-center justify-center text-[36px] text-[#b5b5b5]">{{ t('none') }}</div>
        </main>

        <!-- Platform screen: the next bus of each bay -->
        <main v-else class="flex min-h-0 flex-1" :class="{ 'flex-col': tall }">
            <PidsPlatform
                v-for="b in shownBays"
                :key="b.platform"
                :platform="b.platform"
                :colour="colourOf(b.platform)"
                :row="b.row"
                :stops="b.row ? stopsOf(b.row) : []"
                :turn="turn"
                :time="time12(b.row?.estimated_at ?? b.row?.departs_at ?? null)"
                :old-time="b.row?.estimated_at ? time12(b.row.departs_at) : ''"
                :status-class="b.row ? statusClass[b.row.status] : ''"
                :labels="{ platform: t('platform'), leaves: t('leaves'), status: t('status'), statusText: b.row ? t(b.row.status) : '', none: t('none') }"
                :tall="tall"
                :half="bays.length > 1"
            />
        </main>

        <footer class="st-footer" :class="{ 'st-footer-bare': isPlatformLayout }">
            <PidsMarquee v-if="!isPlatformLayout" :text="TIP" class="st-tip" />
            <span v-if="offline" class="flex items-center gap-[8px] text-[0.7em] text-[#ffd23f]">
                <span class="size-[12px] animate-pulse rounded-full bg-[#ffd23f]" />{{ t('reconnecting') }}
            </span>
            <button
                v-if="!silent"
                type="button"
                class="flex cursor-pointer items-center gap-[8px] text-[0.7em]"
                :class="soundBlocked || soundMissing ? 'pids-blink text-[#ffd23f]' : 'text-[#777] hover:text-white'"
                :aria-pressed="soundOn"
                :aria-label="soundOn ? 'Sound on' : 'Sound off'"
                @click="toggleSound"
            >
                <UIcon :name="soundOn && !soundBlocked ? 'i-bx-volume-full' : 'i-bx-volume-mute'" class="size-[1.4em]" />
                <template v-if="soundBlocked">Click to turn sound on</template>
                <template v-else-if="soundMissing">No voice on this screen</template>
            </button>
        </footer>
    </div>
    </div>
    <PidsAds v-if="ads.length" :ads="ads" class="min-h-0 min-w-0 flex-1" />
    </div>
</template>

<style>
@font-face { font-family: 'Inter PIDS'; src: url('/fonts/Inter.woff2') format('woff2'); font-weight: 100 900; font-display: swap; }
body.pids-body { background: #000; overflow: hidden; }
.pids { background: #000; color: #fff; font-family: 'Inter PIDS', 'Noto Sans SC', 'Noto Sans CJK SC', sans-serif; }

/* v2's board, class by class */
.st-header { position: relative; flex: none; overflow: hidden; padding: 0 32px; }
.st-header::before { content: ''; position: absolute; inset: 0 0 0 auto; width: 30%; background: linear-gradient(115deg, transparent 0 18%, #121212 18% 100%); }
.st-header-main { position: relative; display: flex; align-items: center; gap: 36px; height: 126px; }
.st-logo-plate { flex: none; display: flex; padding: 8px 14px; border-radius: 10px; background: #fff; }
.st-logo-plate img { display: block; width: auto; height: 70px; }
.pids .st-logo-plate.is-bare { padding: 0; border-radius: 0; background: none; }
.st-title-row { display: flex; flex: 1; align-items: center; gap: 18px; min-width: 0; }
.st-bus-badge { display: flex; flex: none; align-items: center; justify-content: center; width: 76px; height: 76px; border-radius: 14px; background: #ff2f34; }
.st-bus-badge svg { width: 49px; height: 49px; }
.st-title { font-size: 64px; font-weight: 800; letter-spacing: 2px; line-height: 1; text-transform: uppercase; white-space: nowrap; }
.st-clock { flex: none; text-align: right; line-height: 1.05; }
.st-clock-date { font-size: 22px; font-weight: 600; color: #a3a3a3; }
.st-clock-time { font-size: 50px; font-weight: 800; font-variant-numeric: tabular-nums; }
.st-header-rule { position: relative; height: 5px; margin: 0 -32px; background: linear-gradient(90deg, #ff2f34 0%, #ff2f34 35%, rgba(255, 47, 52, 0) 100%); }
.st-back { background: radial-gradient(ellipse 55% 70% at 100% 100%, #ff2f342e, #ff2f3400 70%), #000; }
.st-panel { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.st-panel + .st-panel { border-left: 3px solid #2a2a2a; }
.st-grid { display: grid; grid-template-columns: 100px 150px minmax(0, 1fr) 120px 150px; column-gap: 14px; align-items: center; padding: 0 22px; text-align: center; }
.st-cols { flex: none; height: 50px; background: #141414; color: #bdbdbd; font-size: 18px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }
.st-list { position: relative; flex: 1; min-height: 0; }
.st-row { border-bottom: 2px solid #1f1f1f; text-transform: uppercase; }
.st-time { font-size: 36px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.st-time-old { font-size: 0.7em; color: #b5b5b5; text-decoration: line-through; }
.st-company { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; }
.st-company-logo { display: flex; align-items: center; justify-content: center; width: 136px; height: 48px; padding: 4px 8px; border-radius: 6px; background: #fff; }
.st-company-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
.st-company-name { overflow: hidden; max-width: 100%; font-size: 17px; font-weight: 600; color: #b5b5b5; text-overflow: ellipsis; white-space: nowrap; }
.st-dest { font-size: 28px; font-weight: 700; }
.st-platform { font-size: 72px; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; }
.st-bay { display: inline-flex; align-items: center; justify-content: center; min-width: 104px; height: 100px; padding: 0 8px; border-radius: 14px; }
.st-platform.is-empty { color: #b5b5b5; }
.st-status { font-size: 22px; font-weight: 800; line-height: 1.1; }
.st-footer { display: flex; flex: none; align-items: center; gap: 20px; height: 76px; padding: 0 22px; border-top: 4px solid #ff2f34; font-size: 26px; font-weight: 600; cursor: auto; }
.pids .st-footer-bare { position: absolute; right: 0; bottom: 0; height: 56px; border: 0; font-size: 24px; }
.st-tip { flex: 1; min-width: 0; }

.pids-portrait .st-header::before { width: 46%; }
.pids-portrait .st-header-main { flex-wrap: wrap; justify-content: space-between; gap: 0; height: auto; padding-top: 26px; }
.pids-portrait .st-title-row { flex: 0 0 100%; order: 3; gap: 22px; padding: 26px 0 30px; }
.pids-portrait .st-title { font-size: 80px; }
.pids-portrait .st-bus-badge { width: 84px; height: 84px; }
.pids-portrait .st-logo-plate img { height: 66px; }
.pids-portrait .st-footer { font-size: 28px; line-height: 1.15; }

.pids-wide .st-header { padding: 0 20px; }
.pids-wide .st-header-main { height: 62px; gap: 20px; }
.pids-wide .st-logo-plate { padding: 6px 12px; border-radius: 8px; }
.pids-wide .st-logo-plate img { height: 38px; }
.pids-wide .st-title-row { gap: 14px; }
.pids-wide .st-bus-badge { width: 42px; height: 42px; border-radius: 10px; }
.pids-wide .st-bus-badge svg { width: 27px; height: 27px; }
.pids-wide .st-title { font-size: 34px; }
.pids-wide .st-clock-date { font-size: 13px; }
.pids-wide .st-clock-time { font-size: 28px; }
.pids-wide .st-grid { grid-template-columns: 80px 230px minmax(0, 1fr) 110px 140px; padding: 0 18px; }
.pids-wide.pids-bus .st-grid { grid-template-columns: 80px 230px 130px 120px minmax(0, 1fr) 110px 140px; }
.st-code { overflow: hidden; font-size: 19px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pids-wide .st-cols { height: 28px; font-size: 13px; }
.pids-wide .st-row { border-bottom-width: 1px; }
.pids-wide .st-time { font-size: 22px; }
.pids-wide .st-time-old { display: none; }
.pids-wide .st-company { flex-direction: row; gap: 10px; }
.pids-wide .st-company-logo { flex: none; width: 64px; height: 26px; padding: 2px 4px; border-radius: 4px; }
.pids-wide .st-company-name { font-size: 15px; color: #d0d0d0; }
.pids-wide .st-dest { --cube-h: 30px; font-size: 21px; }
.pids-wide .st-platform { font-size: 26px; }
.pids-wide .st-bay { min-width: 60px; height: 32px; border-radius: 6px; }
.pids-wide .st-status { font-size: 17px; }
.pids-wide .st-footer { height: 40px; font-size: 18px; }

.pids-blink { animation: pids-blink 1.2s ease-in-out infinite; }
@keyframes pids-blink { 50% { opacity: 0.45; } }
.pids-fade-enter-active, .pids-fade-leave-active { transition: opacity 0.35s ease; }
.pids-fade-enter-from, .pids-fade-leave-to { opacity: 0; }
.pids-row-move, .pids-row-enter-active, .pids-row-leave-active { transition: all 0.6s ease; }
.pids-row-enter-from { opacity: 0; transform: translateY(16px); }
.pids-row-leave-to { opacity: 0; transform: translateX(-40px); }
.pids-row-leave-active { position: absolute; width: 100%; }
</style>
