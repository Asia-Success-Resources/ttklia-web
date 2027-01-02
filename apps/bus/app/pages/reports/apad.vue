<script setup lang="ts">
import type { XlsxRow } from '../../../../../layers/bus-common/app/utils/xlsx'

// APAD Report (user, 17/12/2026: "This report covers for check in for trips not approved by APAD. For Lalaport, only
// through Singapore is valid, rest is not"): every ticket collection (check-in) on a trip APAD has not approved.
// Also the incident reports of the kind Terminal Rule Violation (user, 29/12/2026), by the day they happened.
// GET /bus/reports/apad?from&to&company_id. Permission: bus.reports.read.
useHead({ title: 'APAD Report' })

interface Row {
    checked_in_at: string | null; company_id: number | null; operator: string | null; reference: string | null; trip_no: string | null
    departs_at: string | null; route: string | null; destination: string | null; seat_no: string | null; passenger: string | null
    channel: string | null; counter: string | null; checked_in_by: string | null; reason: string
}
interface Operator { company_id: number | null; operator: string; check_ins: number; trips: number }
interface Violation {
    occurred_at: string; reference: string; uuid: string; company_id: number | null; operator: string | null; plate_no: string
    driver_name: string | null; location: string | null; description: string; action_taken: string | null; status: string
}
interface Report { from: string; to: string; rule: string; rows: Row[]; operators: Operator[]; companies: { id: number; name: string }[]; total: number; violations: Violation[] }

const api = useApi()
const { slug } = useWorkspace()
const { resolveTo } = useOpsShell()
const from = ref(isoDateKL())
const to = ref(isoDateKL())
const companyId = ref<number | undefined>(undefined)
const data = ref<Report | null>(null)
const companies = ref<{ id: number; name: string }[]>([])
const error = ref<string | null>(null)
const loading = ref(false)
const picked = ref<number | null | undefined>(undefined)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: Report }>(api.workspacePath(slug.value, '/bus/reports/apad'),
            { from: from.value, to: to.value, ...(companyId.value ? { company_id: companyId.value } : {}) })).data
        companies.value = data.value.companies
        picked.value = undefined
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)
// Picking an operator filters at once; the dates wait for Generate.
watch(companyId, run)

const companyItems = computed(() => [{ label: 'All', value: undefined }, ...companies.value.map((c) => ({ label: c.name, value: c.id }))])
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const dmyTime = (v: string | null) => (v ? `${dmy(v.slice(0, 10))} ${v.slice(11, 16)}` : '—')
const statusLabels: Record<string, string> = { open: 'Open', under_review: 'Under review', closed: 'Closed' }
const shown = computed(() => (data.value?.rows ?? []).filter((r) => picked.value === undefined || r.company_id === picked.value))

function saveExcel() {
    const d = data.value
    if (!d) return
    const H = (v: string) => ({ v, s: 'header' as const })
    const title = `APAD Report — check-ins on trips not approved by APAD ${dmy(d.from)} – ${dmy(d.to)}`
    const ops: XlsxRow[] = [
        [{ v: title, s: 'title' }], [d.rule],
        ['Bus operator', 'Check-ins', 'Trips'].map(H),
        ...d.operators.map((o): XlsxRow => [o.operator, { v: o.check_ins, s: 'int' }, { v: o.trips, s: 'int' }]),
        [{ v: 'Total', s: 'total' }, { v: d.total, s: 'totalInt' }, { v: '', s: 'total' }],
    ]
    const rows: XlsxRow[] = [
        [{ v: title, s: 'title' }],
        ['Checked in', 'Bus operator', 'Reference', 'Trip no', 'Departure', 'Route', 'Destination', 'Seat', 'Passenger', 'Counter', 'Checked in by', 'Reason'].map(H),
        ...d.rows.map((r): XlsxRow => [dmyTime(r.checked_in_at), r.operator ?? '', r.reference ?? '', r.trip_no ?? '', dmyTime(r.departs_at), r.route ?? '',
            r.destination ?? '', r.seat_no ?? '', r.passenger ?? '', r.counter ?? (r.channel === 'kiosk' ? 'Kiosk' : ''), r.checked_in_by ?? '', r.reason]),
    ]
    const violations: XlsxRow[] = [
        [{ v: `Terminal Rule Violations ${dmy(d.from)} – ${dmy(d.to)}`, s: 'title' }],
        ['Happened', 'Report no', 'Bus operator', 'Plate', 'Driver', 'Location', 'Details', 'Action taken', 'Status'].map(H),
        ...d.violations.map((v): XlsxRow => [dmyTime(v.occurred_at), v.reference, v.operator ?? '', v.plate_no, v.driver_name ?? '', v.location ?? '',
            v.description, v.action_taken ?? '', statusLabels[v.status] ?? v.status]),
    ]
    downloadXlsx(`APAD Report ${d.from} to ${d.to}.xlsx`, [
        { name: 'By operator', widths: [32, 12, 10], rows: ops },
        { name: 'Check-ins', widths: [17, 28, 18, 12, 17, 40, 18, 7, 24, 16, 22, 26], rows },
        { name: 'Terminal Rule Violations', widths: [17, 18, 28, 12, 22, 22, 60, 40, 14], rows: violations },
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
        <OpsBreadcrumb title="APAD Report" />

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
            </div>
            <p class="px-4 pb-4 text-xs text-muted">
                Check-ins (ticket collections at the counter or kiosk) on trips APAD has not approved. {{ data?.rule ?? '' }}
                Incident reports marked Terminal Rule Violation are listed too.
            </p>
            <UAlert v-if="error" class="mx-4 mb-4 w-auto" color="error" variant="soft" :title="error" />
        </div>

        <AppFetching v-if="loading && !data" />

        <template v-if="data">
            <div :class="card">
                <h3 :class="cardTitle">{{ dmy(data.from) }} – {{ dmy(data.to) }} — {{ data.total }} check-ins on trips not approved</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="th">Check-ins</th>
                                <th :class="th">Trips</th>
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
                                <td :class="td" class="font-medium text-highlighted">{{ o.check_ins }}</td>
                                <td :class="td">{{ o.trips }}</td>
                            </tr>
                            <tr v-if="!data.operators.length">
                                <td colspan="3" class="px-4 py-6 text-center text-dimmed">No check-ins on unapproved trips in this period.</td>
                            </tr>
                        </tbody>
                        <tfoot v-if="data.operators.length">
                            <tr :class="footRow">
                                <td :class="tdLeft">Total</td>
                                <td :class="td">{{ data.total }}</td>
                                <td />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            <div v-if="data.rows.length" :class="card">
                <h3 :class="cardTitle">
                    Check-ins{{ picked !== undefined ? ` — ${data.operators.find((o) => o.company_id === picked)?.operator ?? ''}` : '' }} ({{ shown.length }})
                    <span class="ml-2 font-normal text-muted">Click an operator above to see only theirs.</span>
                </h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Checked in</th>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="thLeft">Reference</th>
                                <th :class="thLeft">Trip no</th>
                                <th :class="thLeft">Departure</th>
                                <th :class="thLeft">Route</th>
                                <th :class="thLeft">Destination</th>
                                <th :class="thLeft">Seat</th>
                                <th :class="thLeft">Passenger</th>
                                <th :class="thLeft">Counter</th>
                                <th :class="thLeft">Checked in by</th>
                                <th :class="thLeft">Reason</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(r, i) in shown" :key="i" class="border-b border-default">
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(r.checked_in_at) }}</td>
                                <td :class="tdLeft">{{ r.operator ?? '—' }}</td>
                                <td :class="tdLeft" class="font-mono">{{ r.reference ?? '—' }}</td>
                                <td :class="tdLeft" class="font-mono">{{ r.trip_no ?? '—' }}</td>
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(r.departs_at) }}</td>
                                <td class="px-4 py-2.5 text-toned">{{ r.route ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.destination ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.seat_no ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.passenger ?? '—' }}</td>
                                <td :class="tdLeft">{{ r.counter ?? (r.channel === 'kiosk' ? 'Kiosk' : '—') }}</td>
                                <td :class="tdLeft">{{ r.checked_in_by ?? '—' }}</td>
                                <td :class="tdLeft"><UBadge color="warning" variant="subtle" :label="r.reason" /></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div :class="card">
                <h3 :class="cardTitle">Terminal Rule Violations ({{ data.violations.length }})</h3>
                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead>
                            <tr>
                                <th :class="thLeft">Happened</th>
                                <th :class="thLeft">Report no</th>
                                <th :class="thLeft">Bus operator</th>
                                <th :class="thLeft">Plate</th>
                                <th :class="thLeft">Driver</th>
                                <th :class="thLeft">Location</th>
                                <th :class="thLeft">Details</th>
                                <th :class="thLeft">Action taken</th>
                                <th :class="thLeft">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="v in data.violations" :key="v.uuid" class="border-b border-default">
                                <td :class="tdLeft" class="tabular-nums">{{ dmyTime(v.occurred_at) }}</td>
                                <td :class="tdLeft"><NuxtLink :to="resolveTo(`/incidents/${v.uuid}`)" class="font-medium text-primary hover:underline">{{ v.reference }}</NuxtLink></td>
                                <td :class="tdLeft">{{ v.operator ?? '—' }}</td>
                                <td :class="tdLeft" class="font-mono">{{ v.plate_no }}</td>
                                <td :class="tdLeft">{{ v.driver_name ?? '—' }}</td>
                                <td :class="tdLeft">{{ v.location ?? '—' }}</td>
                                <td class="min-w-64 px-4 py-2.5 whitespace-pre-line text-toned">{{ v.description }}</td>
                                <td class="min-w-48 px-4 py-2.5 whitespace-pre-line text-toned">{{ v.action_taken ?? '—' }}</td>
                                <td :class="tdLeft">{{ statusLabels[v.status] ?? v.status }}</td>
                            </tr>
                            <tr v-if="!data.violations.length">
                                <td colspan="9" class="px-4 py-6 text-center text-dimmed">No terminal rule violations reported in this period.</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
    </div>
</template>
