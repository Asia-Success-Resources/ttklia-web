<script setup lang="ts">
import { readXlsx } from '~/utils/xlsxRead'
import { GGM_COLUMNS, ggmSheetDate, parseGgmSheets, underBodyLimit, type GgmDay, type GgmRow } from '~/utils/ggmSheet'

// Import the GGM daily trip sheet into van trips (user, 9 Dec 2026: "Allow import until Column J as that's the column
// for total pax. Do it for van booking to allow import data, every sheet has a date DDMMYYYY").
// 1. Choose the .xlsx: it is read here, in the browser (columns A to J of every DDMMYYYY sheet).
// 2. Routes: each pick up point is matched to a van route (POST …/van-trips/import/routes); staff check the guesses,
//    pick a route for the rest, make a new route, or skip the point. The choices are remembered for the next import
//    (…/import/aliases).
// 3. Preview: each day is worked out without saving (…/van-trips/import, dry_run): which trip each row fills in (v2's
//    trips have no pickup point or pax) and which rows become new trips. 4. Import saves it, one day at a time.
// Calls stay under the WAF's 8 KB body limit: a day is sent in parts when it is long. Permission: fleet.van_trips.write
useHead({ title: 'Import GGM sheet' })

interface RouteOption { id: number; name: string; code: string; status: string }
interface PointMatch { key: string; area: string; point: string; rows: number; choice: number | 'new' | 'skip' | undefined; how: string | null }
interface RowResult { i: number; action: 'update' | 'create'; matched_by: string | null; changed: string[]; trip_id: number; trip_no: string; car: string; vehicle: string | null; driver: string | null; notes: string[] }
interface DayResult { rows: (RowResult & { row: GgmRow })[]; error: string | null }

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.van_trips.write'))
const routes = useApiAll<RouteOption>({ path: '/fleet/van-routes', workspaceScoped: true, query: { status: 'active' } })
onMounted(() => routes.load())

const step = ref<'pick' | 'routes' | 'preview' | 'done'>('pick')
const busy = ref(false)
const progress = ref('')
const fileName = ref('')
const days = ref<GgmDay[]>([])
const otherSheets = ref<string[]>([])
const chosen = ref<Record<string, boolean>>({})
const points = ref<PointMatch[]>([])
const preview = ref<Record<string, DayResult>>({})
const saved = ref<Record<string, DayResult>>({})
const open = ref<Record<string, boolean>>({})

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
const chosenDays = computed(() => days.value.filter(d => chosen.value[d.date]))

// ---------------------------------------------------------------- 1. the file
async function pickFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0]
    ;(e.target as HTMLInputElement).value = ''
    if (!file) return
    busy.value = true
    try {
        const names: string[] = []
        const sheets = await readXlsx(file, (name) => {
            names.push(name)
            return ggmSheetDate(name) !== null
        }, GGM_COLUMNS)
        days.value = parseGgmSheets(sheets)
        otherSheets.value = names.filter(n => !ggmSheetDate(n))
        chosen.value = Object.fromEntries(days.value.map(d => [d.date, d.rows.length > 0]))
        fileName.value = file.name
        points.value = []
        preview.value = {}
        saved.value = {}
        step.value = 'pick'
        if (!days.value.length) toast.add({ title: 'No sheet named DDMMYYYY in this file', color: 'warning', icon: 'i-bx-alert-circle' })
    } catch (err) {
        toast.add({ title: 'Cannot read this file', description: err instanceof Error ? err.message : String(err), color: 'error', icon: 'i-bx-alert-circle' })
    } finally {
        busy.value = false
    }
}

// ---------------------------------------------------------------- 2. routes
async function checkRoutes() {
    const byKey = new Map<string, PointMatch>()
    for (const day of chosenDays.value) {
        for (const row of day.rows) {
            const key = norm(row.point)
            const p = byKey.get(key)
            if (p) p.rows++
            else byKey.set(key, { key, area: row.area, point: row.point, rows: 1, choice: undefined, how: null })
        }
    }
    const list = [...byKey.values()]
    busy.value = true
    try {
        for (const part of underBodyLimit(list, p => ({ points: p.map(x => [x.area, x.point]) }))) {
            const res = await api.post<{ data: { van_route_id: number | null; how: string | null }[] }>('/fleet/van-trips/import/routes', { points: part.map(x => [x.area, x.point]) })
            res.data.forEach((m, i) => {
                part[i]!.choice = m.van_route_id ?? undefined
                part[i]!.how = m.how
            })
        }
        // The ones to look at first: no route, then guesses; then the busiest.
        const rank = (p: PointMatch) => (p.how === null ? 0 : p.how === 'guess' ? 1 : 2)
        points.value = list.sort((a, b) => rank(a) - rank(b) || b.rows - a.rows)
        step.value = 'routes'
    } catch (e) {
        toast.add({ title: 'Routes not checked', description: fleetError(e), color: 'error', icon: 'i-bx-alert-circle' })
    } finally {
        busy.value = false
    }
}
const routeItems = computed(() => [
    { label: '+ New route for this point', value: 'new' },
    { label: 'Skip these rows', value: 'skip' },
    ...routes.rows.value.map(r => ({ label: r.name, value: r.id })),
])
const unchosen = computed(() => points.value.filter(p => p.choice === undefined).length)
const HOW: Record<string, { label: string; color: 'success' | 'warning' | 'neutral' | 'error' }> = {
    alias: { label: 'Saved', color: 'success' },
    name: { label: 'Same name', color: 'success' },
    guess: { label: 'Guess: check', color: 'warning' },
}

// ---------------------------------------------------------------- 3 and 4. preview and import
function routeOf(row: GgmRow): number | null {
    const p = points.value.find(x => x.key === norm(row.point))
    return typeof p?.choice === 'number' ? p.choice : null
}
async function saveRoutes(): Promise<boolean> {
    const items = points.value.filter(p => p.choice !== 'skip' && p.choice !== undefined)
    for (const part of underBodyLimit(items, p => ({ items: p.map(x => [x.area, x.point, x.choice]) }))) {
        const res = await api.post<{ data: { van_route_id: number }[] }>('/fleet/van-trips/import/aliases', { items: part.map(x => [x.area, x.point, x.choice]) })
        res.data.forEach((m, i) => { part[i]!.choice = m.van_route_id })
    }
    if (items.some(p => p.how !== 'alias')) await routes.load()
    for (const p of items) p.how = 'alias'
    return true
}
async function runDay(day: GgmDay, dryRun: boolean): Promise<DayResult> {
    const rows = day.rows.filter(r => routeOf(r) !== null)
    const send = (r: GgmRow) => [r.no, r.phone, r.plate, r.pickup, r.ret, r.pax, r.remark, routeOf(r)]
    const out: DayResult = { rows: [], error: null }
    const exclude: number[] = []
    try {
        for (const part of underBodyLimit(rows, p => ({ date: day.date, dry_run: dryRun, exclude, rows: p.map(send) }), 6500)) {
            const res = await api.post<{ data: { rows: RowResult[]; taken: number[] } }>('/fleet/van-trips/import', {
                date: day.date, dry_run: dryRun, exclude: [...exclude], rows: part.map(send),
            })
            out.rows.push(...res.data.rows.map(r => ({ ...r, row: part[r.i]! })))
            exclude.push(...res.data.taken)
        }
    } catch (e) {
        out.error = fleetError(e, 'Not imported')
    }
    return out
}
async function runAll(dryRun: boolean) {
    busy.value = true
    const target = dryRun ? preview : saved
    target.value = {}
    try {
        if (dryRun) {
            progress.value = 'Saving the routes…'
            await saveRoutes()
        }
        for (const [n, day] of chosenDays.value.entries()) {
            progress.value = `${dryRun ? 'Checking' : 'Importing'} ${day.sheet} (${n + 1} of ${chosenDays.value.length})…`
            target.value[day.date] = await runDay(day, dryRun)
        }
        step.value = dryRun ? 'preview' : 'done'
        if (!dryRun) {
            const failed = Object.values(saved.value).filter(d => d.error).length
            toast.add(failed
                ? { title: `${failed} day${failed === 1 ? '' : 's'} not imported`, color: 'error', icon: 'i-bx-alert-circle' }
                : { title: 'Sheet imported', color: 'success' })
        }
    } catch (e) {
        toast.add({ title: dryRun ? 'Routes not saved' : 'Import stopped', description: fleetError(e), color: 'error', icon: 'i-bx-alert-circle' })
    } finally {
        busy.value = false
        progress.value = ''
    }
}

function summary(r: DayResult | undefined) {
    const rows = r?.rows ?? []
    return {
        update: rows.filter(x => x.action === 'update').length,
        create: rows.filter(x => x.action === 'create').length,
        cars: rows.filter(x => x.car === 'added').length,
        notes: rows.filter(x => x.notes.length).length,
    }
}
const totals = computed(() => {
    const src = step.value === 'done' ? saved.value : preview.value
    return chosenDays.value.reduce((t, d) => {
        const s = summary(src[d.date])
        return { update: t.update + s.update, create: t.create + s.create, cars: t.cars + s.cars, pax: t.pax + d.rows.filter(r => routeOf(r) !== null).reduce((a, r) => a + r.pax, 0) }
    }, { update: 0, create: 0, cars: 0, pax: 0 })
})
const skippedPointRows = computed(() => chosenDays.value.reduce((n, d) => n + d.rows.filter(r => routeOf(r) === null).length, 0))
const MATCH: Record<string, string> = {
    vehicle: 'same vehicle or driver and time', route: 'same route and time', vehicle_other_time: 'same vehicle or driver, other time',
    times: 'same pick up and return time', time: 'same pick up time',
}
const routeName = (id: number | null) => routes.rows.value.find(r => r.id === id)?.name.replace(/^GENTING HIGHLANDS? - /i, '') ?? '-'
const dayLabel = (ymdStr: string) => new Date(`${ymdStr}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
</script>

<template>
    <div>
        <OpsBreadcrumb title="Import GGM sheet" />
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--ops-border) bg-(--ops-card) px-5 py-4">
            <div>
                <h3 class="text-base font-medium text-gray-800 dark:text-white/90">Import GGM daily trip sheet</h3>
                <p class="text-sm text-gray-500">Each sheet named DDMMYYYY is one day. Columns A to J are read: driver phone, driver, vehicle, pick up and return time, route, pick up point, remark and pax.</p>
            </div>
            <div class="flex items-center gap-2">
                <UButton to="/van/trips" label="Van trips" icon="i-bx-bus" color="neutral" variant="outline" />
                <label v-if="canWrite" class="cursor-pointer">
                    <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="hidden" :disabled="busy" @change="pickFile">
                    <span class="inline-flex h-8 items-center gap-1.5 rounded-md bg-(--ui-primary) px-3 text-sm font-medium text-white hover:opacity-90"><UIcon name="i-bx-arrow-out-up-square-half" class="size-4" />{{ fileName ? 'Choose another file' : 'Choose .xlsx file' }}</span>
                </label>
            </div>
        </div>

        <UAlert v-if="!canWrite" color="warning" variant="soft" icon="i-bx-lock" title="You need van trips (write) to import." class="mb-4" />
        <UAlert v-if="busy && progress" color="info" variant="soft" icon="i-bx-loader-lines" :title="progress" class="mb-4" />

        <!-- 1. Days -->
        <div v-if="days.length" class="mb-4 rounded-xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-(--ops-border) px-5 py-3">
                <div>
                    <p class="text-sm font-medium text-gray-800 dark:text-white">{{ fileName }}: {{ days.length }} day{{ days.length === 1 ? '' : 's' }}</p>
                    <p v-if="otherSheets.length" class="text-xs text-gray-500">Not dates, left out: {{ otherSheets.join(', ') }}</p>
                </div>
                <div class="flex items-center gap-2">
                    <UButton size="sm" color="neutral" variant="ghost" label="All" :disabled="step !== 'pick'" @click="days.forEach(d => (chosen[d.date] = true))" />
                    <UButton size="sm" color="neutral" variant="ghost" label="None" :disabled="step !== 'pick'" @click="days.forEach(d => (chosen[d.date] = false))" />
                    <UButton v-if="step === 'pick'" label="Next: check routes" icon="i-bx-arrow-right" :loading="busy" :disabled="!chosenDays.length || !canWrite" @click="checkRoutes" />
                    <UButton v-else-if="step !== 'done'" label="Change days" color="neutral" variant="outline" :disabled="busy" @click="step = 'pick'" />
                </div>
            </div>
            <div class="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                <label v-for="d in days" :key="d.date" class="flex cursor-pointer items-start gap-2 rounded-lg border border-(--ops-border) px-3 py-2" :class="chosen[d.date] ? 'bg-primary/5' : 'opacity-60'">
                    <UCheckbox v-model="chosen[d.date]" :disabled="step !== 'pick'" />
                    <span class="min-w-0 text-sm">
                        <span class="block font-medium">{{ dayLabel(d.date) }}</span>
                        <span class="block text-xs text-gray-500">{{ d.rows.length }} trips · {{ d.rows.reduce((a, r) => a + r.pax, 0) }} pax<template v-if="d.skipped.length"> · {{ d.skipped.length }} skipped</template></span>
                    </span>
                </label>
            </div>
        </div>

        <!-- 2. Routes -->
        <div v-if="step !== 'pick' && points.length" class="mb-4 rounded-xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-(--ops-border) px-5 py-3">
                <div>
                    <p class="text-sm font-medium text-gray-800 dark:text-white">Pick up points: {{ points.length }}</p>
                    <p class="text-xs text-gray-500">Check the guesses and choose a route for the rest. Your choices are remembered for the next import.</p>
                </div>
                <UButton v-if="step === 'routes'" label="Save routes and preview" icon="i-bx-eye" :loading="busy" :disabled="unchosen > 0" @click="runAll(true)" />
            </div>
            <p v-if="unchosen" class="px-5 pt-3 text-sm text-amber-600">{{ unchosen }} point{{ unchosen === 1 ? ' has' : 's have' }} no route yet.</p>
            <div class="max-h-[50vh] overflow-y-auto">
                <table class="w-full text-sm">
                    <thead class="sticky top-0 z-10 bg-(--ops-card) text-left text-xs uppercase text-gray-500">
                        <tr><th class="px-5 py-2">Route (G)</th><th class="px-3 py-2">Pick up point (H)</th><th class="px-3 py-2 text-right">Rows</th><th class="px-3 py-2">Match</th><th class="px-3 py-2">Van route</th></tr>
                    </thead>
                    <tbody class="divide-y divide-(--ops-border)">
                        <tr v-for="p in points" :key="p.key">
                            <td class="px-5 py-1.5 text-gray-500">{{ p.area || '-' }}</td>
                            <td class="px-3 py-1.5 font-medium">{{ p.point }}</td>
                            <td class="px-3 py-1.5 text-right tabular-nums">{{ p.rows }}</td>
                            <td class="px-3 py-1.5">
                                <UBadge v-if="p.how && HOW[p.how]" :color="HOW[p.how]!.color" variant="soft" :label="HOW[p.how]!.label" />
                                <UBadge v-else-if="p.choice === undefined" color="error" variant="soft" label="Not found" />
                            </td>
                            <td class="px-3 py-1.5">
                                <USelectMenu v-model="p.choice" :items="routeItems" value-key="value" placeholder="Choose a route" class="w-full min-w-72" :disabled="step !== 'routes'" @update:model-value="p.how = null" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>

        <!-- 3. Preview / 4. Done -->
        <div v-if="step === 'preview' || step === 'done'" class="rounded-xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-(--ops-border) px-5 py-3">
                <div>
                    <p class="text-sm font-medium text-gray-800 dark:text-white">
                        {{ step === 'done' ? 'Imported' : 'Preview, nothing saved yet' }}: {{ totals.update }} trips filled in · {{ totals.create }} new trips · {{ totals.cars }} cars assigned · {{ totals.pax }} pax
                    </p>
                    <p class="text-xs text-gray-500">
                        Filled in: a trip already here (from v2) takes the sheet's pick up point, times, pax and remark; its car and driver stay. New: no trip matched, so one is made with the sheet's vehicle and driver.
                        <template v-if="skippedPointRows"> {{ skippedPointRows }} rows of skipped points are left out.</template>
                    </p>
                </div>
                <UButton v-if="step === 'preview'" :label="`Import ${chosenDays.length} day${chosenDays.length === 1 ? '' : 's'}`" icon="i-bx-check" :loading="busy" @click="runAll(false)" />
                <UButton v-else to="/van/trips" label="Open van trips" icon="i-bx-arrow-right" />
            </div>
            <div class="divide-y divide-(--ops-border)">
                <div v-for="d in chosenDays" :key="d.date">
                    <button type="button" class="flex w-full flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-white/5" @click="open[d.date] = !open[d.date]">
                        <span class="flex items-center gap-2 text-sm font-medium">
                            <UIcon :name="open[d.date] ? 'i-bx-chevron-down' : 'i-bx-chevron-right'" class="size-4" />
                            {{ dayLabel(d.date) }} <span class="text-xs font-normal text-gray-500">sheet {{ d.sheet }}</span>
                        </span>
                        <span v-if="(step === 'done' ? saved : preview)[d.date]?.error" class="text-sm text-red-600">{{ (step === 'done' ? saved : preview)[d.date]!.error }}</span>
                        <span v-else class="text-xs text-gray-500">
                            {{ summary((step === 'done' ? saved : preview)[d.date]).update }} filled in · {{ summary((step === 'done' ? saved : preview)[d.date]).create }} new · {{ summary((step === 'done' ? saved : preview)[d.date]).cars }} cars
                            <template v-if="summary((step === 'done' ? saved : preview)[d.date]).notes"> · <span class="text-amber-600">{{ summary((step === 'done' ? saved : preview)[d.date]).notes }} with notes</span></template>
                            <template v-if="d.skipped.length"> · {{ d.skipped.length }} skipped</template>
                        </span>
                    </button>
                    <div v-if="open[d.date]" class="overflow-x-auto px-5 pb-4">
                        <table class="w-full text-xs">
                            <thead class="text-left uppercase text-gray-500">
                                <tr><th class="py-1 pr-2">Row</th><th class="pr-2">Driver</th><th class="pr-2">Vehicle</th><th class="pr-2">Time</th><th class="pr-2">Pick up point</th><th class="pr-2 text-right">Pax</th><th class="pr-2">Remark</th><th class="pr-2">Result</th><th>Notes</th></tr>
                            </thead>
                            <tbody class="divide-y divide-(--ops-border)">
                                <tr v-for="r in (step === 'done' ? saved : preview)[d.date]?.rows ?? []" :key="r.row.line">
                                    <td class="py-1 pr-2 tabular-nums text-gray-500">{{ r.row.line }}</td>
                                    <td class="pr-2">{{ r.row.driver }}<span class="block text-gray-500">{{ r.row.phone }}</span></td>
                                    <td class="pr-2">{{ r.row.plate || '-' }}</td>
                                    <td class="pr-2 tabular-nums">{{ r.row.pickup }}–{{ r.row.ret ?? '?' }}</td>
                                    <td class="pr-2">{{ r.row.point }}<span class="block text-gray-500">{{ routeName(routeOf(r.row)) }}</span></td>
                                    <td class="pr-2 text-right tabular-nums">{{ r.row.pax }}</td>
                                    <td class="pr-2">{{ r.row.remark }}</td>
                                    <td class="pr-2">
                                        <template v-if="r.action === 'update'">Fills in <b>{{ r.trip_no }}</b><span class="block text-gray-500">{{ MATCH[r.matched_by ?? ''] ?? '' }}</span></template>
                                        <template v-else><b>New trip</b><span v-if="step === 'done'"> {{ r.trip_no }}</span></template>
                                        <span v-if="r.car === 'added'" class="block text-gray-500">car {{ r.vehicle }}{{ r.driver ? ` · ${r.driver}` : '' }}</span>
                                    </td>
                                    <td class="text-amber-600">{{ r.notes.join('; ') }}</td>
                                </tr>
                                <tr v-for="s in d.skipped" :key="`s${s.line}`" class="text-gray-500">
                                    <td class="py-1 pr-2 tabular-nums">{{ s.line }}</td>
                                    <td colspan="6">{{ s.text }}</td>
                                    <td colspan="2">Skipped: {{ s.reason }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>

        <div v-if="!days.length" class="rounded-xl border border-dashed border-(--ops-border) p-10 text-center text-sm text-gray-500">
            Choose the GGM daily trip sheet (.xlsx). Trips are not changed until you press Import.
        </div>
    </div>
</template>
