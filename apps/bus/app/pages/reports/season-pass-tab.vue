<script setup lang="ts">
import type { XlsxRow } from '../../../../../layers/bus-common/app/utils/xlsx'

// Season Pass Tab (user, 17/12/2026: "Calculate back on bus entry with season pass for each and every operator and keep a
// tab on how much they owe. Don't deduct yet"): every entry a season pass let in free since v3's gate went live
// (01/12/2026), at RM10 each (or the company's own amount), per operator. Nothing is deducted from the credit. From
// 17/12/2026 season pass entries are charged like every other entry, so the tab stops growing.
// From 23/12/2026 (Lalaport's gate controller fault) it also holds entries let in by hand that the credit did not cover.
// GET /bus/reports/season-pass-tab?from&to. Permission: bus.reports.read or bus.logs_entries.read.
useHead({ title: 'Season Pass Tab' })

interface Operator { company_id: number | null; operator: string; entries: number; owed: number; first_at: string | null; last_at: string | null }
interface Entry { at: string | null; plate_number: string | null; company_id: number | null; operator: string | null; trip_time: string | null; gate: string | null; why: 'season_pass' | 'controller_fault'; owed: number }
interface Report { from: string; to: string; operators: Operator[]; entries: Entry[]; totals: { entries: number; owed: number } }

const api = useApi()
const { slug } = useWorkspace()
const from = ref('2026-12-01')
const to = ref(isoDateKL())
const data = ref<Report | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
const picked = ref<number | null | undefined>(undefined)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: Report }>(api.workspacePath(slug.value, '/bus/reports/season-pass-tab'), { from: from.value, to: to.value })).data
        picked.value = undefined
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const rm = (v: number) => `RM ${v.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const dmyTime = (v: string | null) => (v ? `${dmy(v.slice(0, 10))} ${v.slice(11, 16)}` : '—')
const whyText = (e: Entry) => (e.why === 'controller_fault' ? 'Not deducted (gate controller down)' : 'Season pass')
const shown = computed(() => (data.value?.entries ?? []).filter((e) => picked.value === undefined || e.company_id === picked.value))

function saveExcel() {
    const d = data.value
    if (!d) return
    const H = (v: string) => ({ v, s: 'header' as const })
    const title = `Season Pass Tab — ${dmy(d.from)} – ${dmy(d.to)} (not deducted)`
    const ops: XlsxRow[] = [
        [{ v: title, s: 'title' }],
        ['Bus operator', 'Entries', 'Owed (RM)', 'First entry', 'Last entry'].map(H),
        ...d.operators.map((o): XlsxRow => [o.operator, { v: o.entries, s: 'int' }, { v: o.owed, s: 'money' }, dmyTime(o.first_at), dmyTime(o.last_at)]),
        [{ v: 'Total', s: 'total' }, { v: d.totals.entries, s: 'totalInt' }, { v: d.totals.owed, s: 'totalMoney' }, { v: '', s: 'total' }, { v: '', s: 'total' }],
    ]
    const entries: XlsxRow[] = [
        [{ v: title, s: 'title' }],
        ['Entry time', 'Plate number', 'Bus operator', 'Trip time', 'Gate', 'Reason', 'Owed (RM)'].map(H),
        ...d.entries.map((e): XlsxRow => [dmyTime(e.at), e.plate_number ?? '', e.operator ?? '', e.trip_time ?? '', e.gate ?? '', whyText(e), { v: e.owed, s: 'money' }]),
    ]
    downloadXlsx(`Season Pass Tab ${d.from} to ${d.to}.xlsx`, [
        { name: 'By operator', widths: [32, 10, 12, 18, 18], rows: ops },
        { name: 'Entries', widths: [18, 14, 32, 10, 20, 34, 12], rows: entries },
    ])
}

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const cardTitle = 'border-b border-default px-4 py-3 text-sm font-semibold text-highlighted'
const thLeft = 'border border-accented bg-elevated px-4 py-3 text-left font-bold text-highlighted whitespace-nowrap'
const th = 'border border-accented bg-elevated px-4 py-3 text-right font-bold text-highlighted whitespace-nowrap'
const tdLeft = 'px-4 py-2.5 text-highlighted whitespace-nowrap'
const td = 'px-4 py-2.5 text-right tabular-nums text-toned whitespace-nowrap'
const footRow = 'border-t border-default bg-elevated font-semibold'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Season Pass Tab" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Entries a season pass let in free, at RM10 each (or the operator's own amount). This is a tab only: nothing is
                taken from the operators' credit. From 17/12/2026 season pass buses pay per entry like every other bus.
                Lalaport entries since the gate controller failed on 23/12/2026 that the credit did not cover, with no card
                payment, are added at the entry charge until the controller is replaced. Cash taken at the counter is not
                known here.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <div :class="card">
                <h3 :class="cardTitle">{{ dmy(data.from) }} – {{ dmy(data.to) }} — {{ data.totals.entries }} entries, {{ rm(data.totals.owed) }} owed</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="th">Entries</th>
                                <th :class="th">Owed</th>
                                <th :class="thLeft">First entry</th>
                                <th :class="thLeft">Last entry</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr
                                v-for="o in data.operators"
                                :key="o.company_id ?? 0"
                                class="cursor-pointer border-b border-default hover:bg-elevated/50"
                                :class="picked === o.company_id ? 'bg-primary/5' : ''"
                                @click="picked = picked === o.company_id ? undefined : o.company_id"
                            >
                                <td :class="tdLeft" class="font-medium">{{ o.operator }}</td>
                                <td :class="td">{{ o.entries }}</td>
                                <td :class="td" class="font-medium text-highlighted">{{ rm(o.owed) }}</td>
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(o.first_at) }}</td>
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(o.last_at) }}</td>
                            </tr>
                            <tr v-if="!data.operators.length">
                                <td colspan="5" class="px-4 py-6 text-center text-dimmed">No entries on the tab in this period.</td>
                            </tr>
                        </tbody>
                        <tfoot v-if="data.operators.length">
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="td">{{ data.totals.entries }}</td>
                                <td :class="td">{{ rm(data.totals.owed) }}</td>
                                <td colspan="2" />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <div :class="card">
                <h3 :class="cardTitle">
                    Entries{{ picked !== undefined ? ` — ${data.operators.find((o) => o.company_id === picked)?.operator ?? ''}` : '' }} ({{ shown.length }})
                    <span class="ml-2 font-normal text-muted">Click an operator above to see only theirs.</span>
                </h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Entry time</th>
                                <th :class="thLeft">Plate number</th>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="thLeft">Trip time</th>
                                <th :class="thLeft">Gate</th>
                                <th :class="thLeft">Reason</th>
                                <th :class="th">Owed</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(e, i) in shown" :key="i" class="border-b border-default">
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(e.at) }}</td>
                                <td :class="tdLeft" class="font-mono">{{ e.plate_number ?? '—' }}</td>
                                <td :class="tdLeft">{{ e.operator ?? '—' }}</td>
                                <td :class="tdLeft">{{ e.trip_time ?? '—' }}</td>
                                <td :class="tdLeft">{{ e.gate ?? '—' }}</td>
                                <td :class="tdLeft">{{ whyText(e) }}</td>
                                <td :class="td">{{ rm(e.owed) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
