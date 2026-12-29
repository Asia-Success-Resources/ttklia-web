<script setup lang="ts">
import { readXlsx } from '~/utils/xlsxRead'
import { ggmSheetDate, underBodyLimit } from '~/utils/ggmSheet'
import { LIMO_V1_COLUMNS, parseLimoV1, type LimoV1File } from '~/utils/limoV1'
import { LIMO_SHEET_COLUMNS, parseLimoSheets, type LimoSheetDay, type LimoSheetRow } from '~/utils/limoSheet'

// Import the limo daily trip sheet into limo bookings (user, 9 Dec 2026: "Same sheet as GGM Daily but different
// columns"). 1. Choose the .xlsx: each sheet named DDMMYYYY is one day, read in the browser (utils/limoSheet.ts).
// 2. Preview: each day is worked out without saving (POST …/fleet/bookings/import, dry_run): RSVNs already booked that
// day are left alone, the rest become Genting bookings with the zones, fare, status (the RSVN cell's colour) and the
// car and driver found. 3. Import saves it, one day at a time. Permission: fleet.limo.write
// The v1 system's booking export (Reports, bookings.xlsx; user, 29 Dec 2026) goes the same way: told apart by its
// headings (utils/limoV1.ts), and sent to POST …/fleet/bookings/import-v1, which keeps v1's charges.
useHead({ title: 'Import limo sheet' })

interface RowResult {
    i: number
    action: 'exists' | 'create'
    reference: string | null
    status?: string | null
    booking_status?: string
    price_sen?: number
    vehicle?: string | null
    driver?: string | null
    notes: string[]
}
interface DayResult { rows: (RowResult & { row: LimoSheetRow })[]; error: string | null }

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.limo.write'))

const step = ref<'pick' | 'preview' | 'done'>('pick')
const busy = ref(false)
const progress = ref('')
const fileName = ref('')
const days = ref<LimoSheetDay[]>([])
const otherSheets = ref<string[]>([])
/** Set when the file is a v1 export. */
const v1 = ref<LimoV1File | null>(null)
const chosen = ref<Record<string, boolean>>({})
const preview = ref<Record<string, DayResult>>({})
const saved = ref<Record<string, DayResult>>({})
const open = ref<Record<string, boolean>>({})
const chosenDays = computed(() => days.value.filter(d => chosen.value[d.date]))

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
        }, LIMO_SHEET_COLUMNS, true)
        v1.value = sheets.length ? null : parseLimoV1(await readXlsx(file, () => true, LIMO_V1_COLUMNS))
        days.value = v1.value?.days ?? parseLimoSheets(sheets)
        otherSheets.value = v1.value ? [] : names.filter(n => !ggmSheetDate(n))
        chosen.value = Object.fromEntries(days.value.map(d => [d.date, d.rows.length > 0]))
        fileName.value = file.name
        preview.value = {}
        saved.value = {}
        step.value = 'pick'
        if (v1.value && !v1.value.count) toast.add({ title: 'This v1 export has no bookings in it', description: 'Export it again from v1 with the dates and vehicle type you need.', color: 'warning', icon: 'i-bx-alert-circle' })
        else if (!v1.value && !days.value.length) toast.add({ title: 'Not a daily sheet or a v1 export', description: 'No sheet named DDMMYYYY, and no Refn and Total Charges headings.', color: 'warning', icon: 'i-bx-alert-circle' })
    } catch (err) {
        toast.add({ title: 'Cannot read this file', description: err instanceof Error ? err.message : String(err), color: 'error', icon: 'i-bx-alert-circle' })
    } finally {
        busy.value = false
    }
}

const send = (r: LimoSheetRow) => [r.no, r.time, r.rsvn, r.from, r.to, r.plate, r.driver, r.flight.slice(0, 20), r.remark.slice(0, 255), r.color]
async function runDay(day: LimoSheetDay, dryRun: boolean): Promise<DayResult> {
    const out: DayResult = { rows: [], error: null }
    try {
        if (day.v1) {
            for (const part of underBodyLimit(day.rows, p => ({ date: day.date, dry_run: dryRun, rows: p.map(r => r.v1) }), 6500)) {
                const res = await api.post<{ data: { rows: RowResult[] } }>('/fleet/bookings/import-v1', { date: day.date, dry_run: dryRun, rows: part.map(r => r.v1) })
                out.rows.push(...res.data.rows.map(r => ({ ...r, row: part[r.i]! })))
            }
            return out
        }
        for (const part of underBodyLimit(day.rows, p => ({ date: day.date, dry_run: dryRun, rows: p.map(send) }), 6500)) {
            const res = await api.post<{ data: { rows: RowResult[] } }>('/fleet/bookings/import', { date: day.date, dry_run: dryRun, rows: part.map(send) })
            out.rows.push(...res.data.rows.map(r => ({ ...r, row: part[r.i]! })))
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
    } finally {
        busy.value = false
        progress.value = ''
    }
}

const shown = computed(() => (step.value === 'done' ? saved.value : preview.value))
function summary(r: DayResult | undefined) {
    const rows = r?.rows ?? []
    return {
        exists: rows.filter(x => x.action === 'exists').length,
        create: rows.filter(x => x.action === 'create').length,
        cars: rows.filter(x => x.action === 'create' && x.vehicle).length,
        notes: rows.filter(x => x.notes.length).length,
    }
}
const totals = computed(() => chosenDays.value.reduce((t, d) => {
    const s = summary(shown.value[d.date])
    return { exists: t.exists + s.exists, create: t.create + s.create, cars: t.cars + s.cars }
}, { exists: 0, create: 0, cars: 0 }))
const ringgit = (n: number) => `RM ${n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** The rows read do not add up to the export's own Grand Total: a row was lost or changed. */
const v1Off = computed(() => !!v1.value && v1.value.grandTotal !== null && Math.abs(v1.value.grandTotal - v1.value.total) >= 0.01)
const rm = (sen: number | undefined) => (sen ? `RM ${(sen / 100).toFixed(2)}` : '')
const dayLabel = (ymdStr: string) => new Date(`${ymdStr}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
</script>

<template>
    <div>
        <OpsBreadcrumb title="Import limo sheet" />
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--ops-border) bg-(--ops-card) px-5 py-4">
            <div>
                <h3 class="text-base font-medium text-gray-800 dark:text-white/90">Import limo bookings</h3>
                <p class="text-sm text-gray-500"><b>v1 export</b> (bookings.xlsx from v1's Reports): one booking a row, with v1's own charges.</p>
                <p class="text-sm text-gray-500"><b>Daily trip sheet</b>: each sheet named DDMMYYYY is one day. Read by the header row: time, RSVN, from, to, vehicle no, driver, flight no and remark; the RSVN cell's colour is the status.</p>
            </div>
            <div class="flex items-center gap-2">
                <UButton to="/limo" label="Limo bookings" icon="i-bx-car" color="neutral" variant="outline" />
                <label v-if="canWrite" class="cursor-pointer">
                    <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="hidden" :disabled="busy" @change="pickFile">
                    <span class="inline-flex h-8 items-center gap-1.5 rounded-md bg-(--ui-primary) px-3 text-sm font-medium text-white hover:opacity-90"><UIcon name="i-bx-arrow-out-up-square-half" class="size-4" />{{ fileName ? 'Choose another file' : 'Choose .xlsx file' }}</span>
                </label>
            </div>
        </div>

        <UAlert v-if="!canWrite" color="warning" variant="soft" icon="i-bx-lock" title="You need limo bookings (write) to import." class="mb-4" />
        <UAlert v-if="busy && progress" color="info" variant="soft" icon="i-bx-loader-lines" :title="progress" class="mb-4" />

        <UAlert
            v-if="v1?.count" color="warning" variant="soft" icon="i-bx-alert-circle" class="mb-4"
            :title="`v1 export: ${v1.count} bookings, ${ringgit(v1.total)}`"
            description="v1's export does not say which bookings were cancelled, or the vehicle type. Cancelled ones come in like the others, and vans too if the export was for all types: choose the limo type in v1 before exporting."
        />
        <UAlert v-if="v1Off" color="error" variant="soft" icon="i-bx-error" class="mb-4" :title="`The rows add up to ${ringgit(v1!.total)} but the file's Grand Total is ${ringgit(v1!.grandTotal!)}. Check the file before importing.`" />
        <UAlert v-if="v1?.undated.length" color="error" variant="soft" icon="i-bx-error" class="mb-4" :title="`${v1.undated.length} row${v1.undated.length === 1 ? '' : 's'} with no readable date, left out`" :description="v1.undated.slice(0, 10).map(u => `Row ${u.line}: ${u.text}`).join('; ')" />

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
                    <UButton v-if="step === 'pick'" label="Preview" icon="i-bx-eye" :loading="busy" :disabled="!chosenDays.length || !canWrite" @click="runAll(true)" />
                    <UButton v-else-if="step !== 'done'" label="Change days" color="neutral" variant="outline" :disabled="busy" @click="step = 'pick'" />
                </div>
            </div>
            <div class="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                <label v-for="d in days" :key="d.date" class="flex cursor-pointer items-start gap-2 rounded-lg border border-(--ops-border) px-3 py-2" :class="chosen[d.date] ? 'bg-primary/5' : 'opacity-60'">
                    <UCheckbox v-model="chosen[d.date]" :disabled="step !== 'pick'" />
                    <span class="min-w-0 text-sm">
                        <span class="block font-medium">{{ dayLabel(d.date) }}</span>
                        <span class="block text-xs text-gray-500">{{ d.rows.length }} bookings<template v-if="d.skipped.length"> · {{ d.skipped.length }} skipped</template></span>
                    </span>
                </label>
            </div>
        </div>

        <!-- 2. Preview / 3. Done -->
        <div v-if="step === 'preview' || step === 'done'" class="rounded-xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-(--ops-border) px-5 py-3">
                <div>
                    <p class="text-sm font-medium text-gray-800 dark:text-white">
                        {{ step === 'done' ? 'Imported' : 'Preview, nothing saved yet' }}: {{ totals.create }} new bookings · {{ totals.cars }} cars assigned · {{ totals.exists }} already here
                    </p>
                    <p v-if="v1" class="text-xs text-gray-500">Already here: that Refn is booked on that day, so it is left as it is. New: a limo booking with v1's total, the zones, car and driver found, and v1's commission as the driver's pay.</p>
                    <p v-else class="text-xs text-gray-500">Already here: that RSVN is booked on that day, so it is left as it is. New: a Genting booking with the zones, fare, status and car found.</p>
                </div>
                <UButton v-if="step === 'preview'" :label="`Import ${chosenDays.length} day${chosenDays.length === 1 ? '' : 's'}`" icon="i-bx-check" :loading="busy" :disabled="!totals.create" @click="runAll(false)" />
                <UButton v-else to="/limo" label="Open limo bookings" icon="i-bx-arrow-right" />
            </div>
            <div class="divide-y divide-(--ops-border)">
                <div v-for="d in chosenDays" :key="d.date">
                    <button type="button" class="flex w-full flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-white/5" @click="open[d.date] = !open[d.date]">
                        <span class="flex items-center gap-2 text-sm font-medium">
                            <UIcon :name="open[d.date] ? 'i-bx-chevron-down' : 'i-bx-chevron-right'" class="size-4" />
                            {{ dayLabel(d.date) }} <span v-if="!d.v1" class="text-xs font-normal text-gray-500">sheet {{ d.sheet }}</span>
                        </span>
                        <span v-if="shown[d.date]?.error" class="text-sm text-red-600">{{ shown[d.date]!.error }}</span>
                        <span v-else class="text-xs text-gray-500">
                            {{ summary(shown[d.date]).create }} new · {{ summary(shown[d.date]).cars }} cars · {{ summary(shown[d.date]).exists }} already here
                            <template v-if="summary(shown[d.date]).notes"> · <span class="text-amber-600">{{ summary(shown[d.date]).notes }} with notes</span></template>
                            <template v-if="d.skipped.length"> · {{ d.skipped.length }} skipped</template>
                        </span>
                    </button>
                    <div v-if="open[d.date]" class="overflow-x-auto px-5 pb-4">
                        <table class="w-full text-xs">
                            <thead class="text-left uppercase text-gray-500">
                                <tr><th class="py-1 pr-2">Row</th><th class="pr-2">Time</th><th class="pr-2">RSVN</th><th class="pr-2">From → To</th><th class="pr-2">Vehicle</th><th class="pr-2">Driver</th><th class="pr-2">Flight</th><th class="pr-2">Remark</th><th class="pr-2">Result</th><th>Notes</th></tr>
                            </thead>
                            <tbody class="divide-y divide-(--ops-border)">
                                <tr v-for="r in shown[d.date]?.rows ?? []" :key="r.row.line" :class="r.action === 'exists' ? 'text-gray-500' : ''">
                                    <td class="py-1 pr-2 tabular-nums text-gray-500">{{ r.row.line }}</td>
                                    <td class="pr-2 tabular-nums">{{ r.row.time }}</td>
                                    <td class="pr-2"><span class="inline-flex items-center gap-1.5"><span v-if="r.row.color" class="size-2.5 rounded-sm" :style="{ background: r.row.color }" />{{ r.row.rsvn || '-' }}</span></td>
                                    <td class="pr-2">{{ r.row.from || '-' }} → {{ r.row.to || '-' }}</td>
                                    <td class="pr-2">{{ r.row.plate || '-' }}</td>
                                    <td class="pr-2">{{ r.row.driver || '-' }}</td>
                                    <td class="pr-2">{{ r.row.flight }}</td>
                                    <td class="pr-2">{{ r.row.remark }}</td>
                                    <td class="pr-2">
                                        <template v-if="r.action === 'exists'">Already here <b>{{ r.reference }}</b></template>
                                        <template v-else>
                                            <b>New</b><span v-if="r.reference"> {{ r.reference }}</span>
                                            <span class="block text-gray-500">{{ [r.status ?? (r.booking_status ?? '').replace('_', ' '), rm(r.price_sen)].filter(Boolean).join(' · ') }}</span>
                                            <span v-if="r.vehicle" class="block text-gray-500">car {{ r.vehicle }} · {{ r.driver }}</span>
                                        </template>
                                    </td>
                                    <td class="text-amber-600">{{ r.notes.join('; ') }}</td>
                                </tr>
                                <tr v-for="s in d.skipped" :key="`s${s.line}`" class="text-gray-500">
                                    <td class="py-1 pr-2 tabular-nums">{{ s.line || '-' }}</td>
                                    <td colspan="7">{{ s.text }}</td>
                                    <td colspan="2" class="text-amber-600">Skipped: {{ s.reason }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>
