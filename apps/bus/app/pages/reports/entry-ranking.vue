<script setup lang="ts">
import type { EntryRankingReport, EntryRankingRow } from '~/types/reports'
import type { XlsxRow } from '../../../../../layers/bus-common/app/utils/xlsx'

// Bus Entry Ranking (user, 14/12/2026): operators ranked by how many times their buses came in at the entry gate, from
// the gate's entry log (v2's rows before the gate moved to v3, v3's after). A bus read twice within 5 minutes with the
// same result counts once. GET /bus/reports/entry-ranking?from&to. Permission: bus.reports.read.
useHead({ title: 'Bus Entry Ranking' })

const api = useApi()
const { slug } = useWorkspace()
const from = ref(isoDateKL().slice(0, 8) + '01')
const to = ref(isoDateKL())
const data = ref<EntryRankingReport | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: EntryRankingReport }>(api.workspacePath(slug.value, '/bus/reports/entry-ranking'),
            { from: from.value, to: to.value })).data
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const n = (v: number) => v.toLocaleString('en-MY')
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const dmyTime = (v: string | null) => (v ? `${dmy(v.slice(0, 10))} ${v.slice(11, 16)}` : '—')
const maxCameIn = computed(() => Math.max(1, ...(data.value?.operators ?? []).map((o) => o.came_in)))
const medal = (rank?: number) => (rank === 1 ? 'text-amber-500' : rank === 2 ? 'text-slate-400' : rank === 3 ? 'text-orange-700' : 'text-dimmed')

const HEADERS = ['Rank', 'Bus operator', 'Came in', 'Share %', 'Refused', 'Buses', 'Trips']
function saveExcel() {
    const d = data.value
    if (!d) return
    const H = (v: string) => ({ v, s: 'header' as const })
    const I = (v: number) => ({ v, s: 'int' as const })
    const TI = (v: number) => ({ v, s: 'totalInt' as const })
    const line = (o: EntryRankingRow): XlsxRow => [o.rank ?? '', o.name, I(o.came_in), o.share_percent ?? '', I(o.refused), I(o.buses), I(o.trips),
        o.last_entry_at ? dmyTime(o.last_entry_at) : '']
    const rows: XlsxRow[] = [
        [{ v: `Bus Entry Ranking — ${dmy(d.from)} – ${dmy(d.to)}`, s: 'title' }],
        ['Came in = gate entries let in; a bus read twice within 5 minutes counts once.'],
        [...HEADERS.map(H), H('Last entry')],
        ...d.operators.map(line),
    ]
    if (d.unmatched) rows.push(line(d.unmatched))
    rows.push([{ v: 'Total', s: 'total' }, { v: '', s: 'total' }, TI(d.totals.came_in), { v: '', s: 'total' }, TI(d.totals.refused),
        { v: '', s: 'total' }, TI(d.totals.trips), { v: '', s: 'total' }])
    downloadXlsx(`Bus Entry Ranking ${d.from} to ${d.to}.xlsx`, [{ name: 'Ranking', widths: [7, 28, 10, 9, 10, 9, 9, 18], rows }])
}
const printReport = () => window.print()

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
        <OpsBreadcrumb title="Bus Entry Ranking" />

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
                <UButton label="Print" icon="i-bx-printer" color="neutral" variant="outline" :disabled="!data" @click="printReport" />
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Came in = gate entries let in; Refused = entries turned away (no trip, not enough credit…). A bus read twice within 5 minutes counts once.
                Trips = the operator's departures in the period.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <div v-if="data" :class="card">
            <h3 :class="cardTitle">{{ dmy(data.from) }} – {{ dmy(data.to) }} — {{ n(data.totals.came_in) }} entries</h3>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr>
                            <th :class="thLeft">Rank</th>
                            <th :class="thLeft">Bus operator</th>
                            <th :class="th">Came in</th>
                            <th :class="thLeft" class="w-1/4">Share</th>
                            <th :class="th">Refused</th>
                            <th :class="th">Buses</th>
                            <th :class="th">Trips</th>
                            <th :class="th">Last entry</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="o in data.operators" :key="o.id ?? 0" class="border-b border-default">
                            <td :class="tdLeft" class="font-bold tabular-nums">
                                <UIcon v-if="(o.rank ?? 99) <= 3 && o.came_in" name="i-bx-trophy" :class="medal(o.rank)" class="mr-1 align-[-2px]" />{{ o.rank }}
                            </td>
                            <td :class="tdLeft" class="font-medium">{{ o.name }}</td>
                            <td :class="td" class="font-semibold text-highlighted">{{ n(o.came_in) }}</td>
                            <td class="px-4 py-2.5">
                                <div class="flex items-center gap-2">
                                    <div class="h-2 flex-1 rounded-full bg-elevated">
                                        <div class="h-2 rounded-full bg-primary" :style="{ width: `${(o.came_in / maxCameIn) * 100}%` }" />
                                    </div>
                                    <span class="w-12 text-right text-xs tabular-nums text-muted">{{ o.share_percent }}%</span>
                                </div>
                            </td>
                            <td :class="td" :style="o.refused ? '' : 'opacity:.5'">{{ n(o.refused) }}</td>
                            <td :class="td">{{ n(o.buses) }}</td>
                            <td :class="td">{{ n(o.trips) }}</td>
                            <td :class="td">{{ dmyTime(o.last_entry_at) }}</td>
                        </tr>
                        <tr v-if="data.unmatched" class="border-b border-default text-dimmed italic">
                            <td :class="tdLeft">—</td>
                            <td :class="tdLeft">{{ data.unmatched.name }}</td>
                            <td :class="td">{{ n(data.unmatched.came_in) }}</td>
                            <td />
                            <td :class="td">{{ n(data.unmatched.refused) }}</td>
                            <td :class="td">{{ n(data.unmatched.buses) }}</td>
                            <td :class="td">—</td>
                            <td :class="td">{{ dmyTime(data.unmatched.last_entry_at) }}</td>
                        </tr>
                        <tr v-if="!data.operators.length">
                            <td colspan="8" class="px-4 py-6 text-center text-dimmed">No entries in this period.</td>
                        </tr>
                    </tbody>
                    <tfoot>
                        <tr :class="footRow">
                            <td :class="tdLeft" colspan="2">Total</td>
                            <td :class="td">{{ n(data.totals.came_in) }}</td>
                            <td />
                            <td :class="td">{{ n(data.totals.refused) }}</td>
                            <td />
                            <td :class="td">{{ n(data.totals.trips) }}</td>
                            <td />
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    </div>
</template>
