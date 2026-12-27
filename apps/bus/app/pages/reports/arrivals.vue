<script setup lang="ts">
import { ARRIVAL_NOTE, arrivalSheets, dmyTime, type ArrivalReport } from '~/utils/arrivalWorkbook'

// Arrival Report (user, 19 Dec 2026: "arrival report. There are logs entry for arrivals right? Try to apply in the
// report"): the buses that came into the terminal, from the bus entry logs: how each came in (credit, paid at the
// terminal, season pass, drop-off, free entry), per operator, per hour and per day. Excel and PDF with the same sheets.
// GET /bus/reports/arrivals?from&to&company_id. Permission: bus.reports.read or bus.logs_entries.read.
useHead({ title: 'Arrival Report' })

const api = useApi()
const { slug } = useWorkspace()
const from = ref(isoDateKL())
const to = ref(isoDateKL())
const companyId = ref<number | undefined>(undefined)
const data = ref<ArrivalReport | null>(null)
const companies = ref<{ id: number; name: string }[]>([])
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: ArrivalReport }>(api.workspacePath(slug.value, '/bus/reports/arrivals'),
            { from: from.value, to: to.value, ...(companyId.value ? { company_id: companyId.value } : {}) })).data
        companies.value = data.value.companies
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const companyItems = computed(() => [{ label: 'All', value: undefined }, ...companies.value.map((c) => ({ label: c.name, value: c.id }))])
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const fileName = (ext: string) => `Arrival Report${data.value?.company ? ` ${data.value.company}` : ''} ${data.value?.from} to ${data.value?.to}.${ext}`
function saveExcel() { if (data.value) downloadXlsx(fileName('xlsx'), arrivalSheets(data.value)) }
function savePdf() { if (data.value) downloadPdf(fileName('pdf'), arrivalSheets(data.value)) }

const peak = computed(() => Math.max(1, ...(data.value?.by_hour ?? [0])))
const ENTERED_TONE: Record<string, string> = {
    'Credit': 'success', 'Paid at terminal': 'info', 'Season pass': 'primary', 'Drop-off': 'warning', 'Free entry': 'neutral', 'Other': 'neutral',
}
const tone = (e: string) => (ENTERED_TONE[e] ?? 'neutral') as 'success' | 'info' | 'primary' | 'warning' | 'neutral'
const rm = (v: number) => v.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const cardTitle = 'border-b border-default px-4 py-3 text-sm font-semibold text-highlighted'
const thLeft = 'border border-accented bg-elevated px-4 py-3 text-left font-bold text-highlighted whitespace-nowrap'
const th = 'border border-accented bg-elevated px-4 py-3 text-right font-bold text-highlighted whitespace-nowrap'
const tdLeft = 'px-4 py-2.5 text-highlighted whitespace-nowrap'
const td = 'px-4 py-2.5 text-right tabular-nums text-toned whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Arrival Report" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Bus operator">
                    <USelectMenu v-model="companyId" :items="companyItems" placeholder="All" value-key="value" class="w-64" />
                </UFormField>
                <UButton label="Generate" icon="i-bx-file-report" :loading="loading" @click="run" />
                <UButton label="Save as Excel" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :disabled="!data" @click="saveExcel" />
                <UButton label="Save as PDF" icon="i-bx-file" color="neutral" variant="outline" :disabled="!data" @click="savePdf" />
            </div>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <div :class="card">
                <h3 :class="cardTitle">Summary</h3>
                <div class="flex flex-wrap gap-6 px-4 py-4 text-sm">
                    <div><span class="text-muted">Bus Operator:</span> <span class="font-semibold text-highlighted">{{ data.company || 'All' }}</span></div>
                    <div><span class="text-muted">Period:</span> <span class="font-semibold text-highlighted">{{ dmy(data.from) }} – {{ dmy(data.to) }}</span></div>
                    <div><span class="text-muted">Arrivals:</span> <span class="font-semibold text-highlighted">{{ data.summary.arrivals.toLocaleString() }}</span></div>
                    <div v-for="(n, k) in data.by_entered" :key="k"><span class="text-muted">{{ k }}:</span> <span class="font-semibold text-highlighted">{{ n.toLocaleString() }}</span></div>
                    <div><span class="text-muted">Charges:</span> <span class="font-semibold text-highlighted">RM {{ rm(data.summary.charges) }}</span></div>
                </div>
                <p class="border-t border-default px-4 py-3 text-xs text-muted">
                    {{ ARRIVAL_NOTE }} In this period: {{ data.summary.repeat_reads.toLocaleString() }} repeat reads, {{ data.summary.refused_unpaid.toLocaleString() }} refused and not paid.
                </p>
            </div>

            <div v-if="!data.arrivals.length" :class="card" class="px-4 py-6 text-center text-dimmed">No arrivals found for this period.</div>

            <template v-else>
                <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div :class="card">
                        <h3 :class="cardTitle">Arrivals by hour</h3>
                        <div class="flex h-44 items-end gap-1 px-4 pb-2 pt-4">
                            <div v-for="(n, h) in data.by_hour" :key="h" class="flex flex-1 flex-col items-center justify-end gap-1" :title="`${String(h).padStart(2, '0')}:00 – ${n} arrivals`">
                                <span v-if="n" class="text-[10px] tabular-nums text-muted">{{ n }}</span>
                                <div class="w-full rounded-t bg-primary/70" :style="{ height: `${(n / peak) * 100}%`, minHeight: n ? '2px' : '0' }" />
                            </div>
                        </div>
                        <div class="flex gap-1 px-4 pb-3 text-[10px] text-dimmed">
                            <span v-for="h in 24" :key="h" class="flex-1 text-center">{{ (h - 1) % 3 === 0 ? String(h - 1).padStart(2, '0') : '' }}</span>
                        </div>
                    </div>

                    <div :class="card">
                        <h3 :class="cardTitle">By operator</h3>
                        <div class="max-h-60 overflow-auto">
                            <table class="min-w-full text-sm">
                                <thead><tr><th :class="thLeft">Bus Operator</th><th :class="th">Arrivals</th><th :class="th">Charges (RM)</th></tr></thead>
                                <tbody>
                                    <tr v-for="c in data.by_company" :key="c.company" class="border-b border-default">
                                        <td :class="tdLeft">{{ c.company }}</td><td :class="td">{{ c.arrivals.toLocaleString() }}</td><td :class="td">{{ rm(c.charges) }}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <div v-if="data.by_day.length > 1" :class="card">
                    <h3 :class="cardTitle">By day</h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead><tr><th :class="thLeft">Date</th><th :class="th">Arrivals</th><th :class="th">Charges (RM)</th></tr></thead>
                            <tbody>
                                <tr v-for="r in data.by_day" :key="r.date" class="border-b border-default">
                                    <td :class="tdLeft">{{ dmy(r.date) }}</td><td :class="td">{{ r.arrivals.toLocaleString() }}</td><td :class="td">{{ rm(r.charges) }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <div :class="card">
                    <h3 :class="cardTitle">
                        Arrivals
                        <span class="ml-2 text-xs font-normal text-dimmed">{{ data.arrivals.length.toLocaleString() }}</span>
                    </h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead>
                                <tr>
                                    <th :class="thLeft">#</th>
                                    <th :class="thLeft">Arrived at</th>
                                    <th :class="thLeft">Plate Number</th>
                                    <th :class="thLeft">Bus Operator</th>
                                    <th :class="thLeft">Express Type</th>
                                    <th :class="thLeft">Entered by</th>
                                    <th :class="thLeft">Platform</th>
                                    <th :class="thLeft">Trip Time</th>
                                    <th :class="th">Charge (RM)</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(a, i) in data.arrivals" :key="i" class="border-b border-default">
                                    <td :class="tdLeft">{{ i + 1 }}</td>
                                    <td :class="tdLeft" class="tabular-nums">{{ dmyTime(a.arrived_at) }}</td>
                                    <td :class="tdLeft" class="font-mono">{{ a.plate_number ?? '—' }}</td>
                                    <td :class="tdLeft">{{ a.company ?? '—' }}</td>
                                    <td :class="tdLeft">{{ a.express_type ?? '—' }}</td>
                                    <td :class="tdLeft"><UBadge :color="tone(a.entered_by)" variant="subtle" :label="a.entered_by" /></td>
                                    <td :class="tdLeft">{{ a.platform ?? '—' }}</td>
                                    <td :class="tdLeft">{{ a.trip_time ?? '—' }}</td>
                                    <td :class="td">{{ rm(a.charge) }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </template>
        </template>
    </div>
</template>
