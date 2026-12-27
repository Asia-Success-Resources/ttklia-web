<script setup lang="ts">
import { dmyTime, incidentSheets, type IncidentReport } from '~/utils/incidentWorkbook'

// Incident Report (user, 19 Dec 2026): the bus incident reports of a period, by type, status and operator, then every
// report (opens it). Excel and PDF with the same sheets.
// GET /bus/reports/incidents?from&to&company_id&category&status. Permission: bus.reports.read or bus.incidents.read.
useHead({ title: 'Incident Report' })

const api = useApi()
const { slug } = useWorkspace()
const { resolveTo } = useOpsShell()
const today = isoDateKL()
const from = ref(`${today.slice(0, 8)}01`)
const to = ref(today)
const companyId = ref<number | undefined>(undefined)
const category = ref<string | undefined>(undefined)
const status = ref<string | undefined>(undefined)
const data = ref<IncidentReport | null>(null)
const companies = ref<{ id: number; name: string }[]>([])
const categories = ref<{ value: string; label: string }[]>([])
const error = ref<string | null>(null)
const loading = ref(false)

async function run() {
    if (!slug.value || !from.value || !to.value) return
    loading.value = true
    error.value = null
    try {
        data.value = (await api.get<{ data: IncidentReport }>(api.workspacePath(slug.value, '/bus/reports/incidents'), {
            from: from.value, to: to.value,
            ...(companyId.value ? { company_id: companyId.value } : {}),
            ...(category.value ? { category: category.value } : {}),
            ...(status.value ? { status: status.value } : {}),
        })).data
        companies.value = data.value.companies
        categories.value = data.value.categories
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to run the report.'
    } finally {
        loading.value = false
    }
}
onMounted(run)

const companyItems = computed(() => [{ label: 'All', value: undefined }, ...companies.value.map((c) => ({ label: c.name, value: c.id }))])
const categoryItems = computed(() => [{ label: 'All', value: undefined }, ...categories.value])
const statusItems = [{ label: 'All', value: undefined }, { label: 'Open', value: 'open' }, { label: 'Under review', value: 'under_review' }, { label: 'Closed', value: 'closed' }]
const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
const fileName = (ext: string) => `Incident Report${data.value?.company ? ` ${data.value.company}` : ''} ${data.value?.from} to ${data.value?.to}.${ext}`
function saveExcel() { if (data.value) downloadXlsx(fileName('xlsx'), incidentSheets(data.value)) }
function savePdf() { if (data.value) downloadPdf(fileName('pdf'), incidentSheets(data.value)) }
const statusTone = (s: string) => (s === 'Open' ? 'error' : s === 'Under review' ? 'warning' : 'success') as 'error' | 'warning' | 'success'

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)'
const cardTitle = 'border-b border-default px-4 py-3 text-sm font-semibold text-highlighted'
const thLeft = 'border border-accented bg-elevated px-4 py-3 text-left font-bold text-highlighted whitespace-nowrap'
const th = 'border border-accented bg-elevated px-4 py-3 text-right font-bold text-highlighted whitespace-nowrap'
const tdLeft = 'px-4 py-2.5 text-highlighted whitespace-nowrap'
const td = 'px-4 py-2.5 text-right tabular-nums text-toned whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="Incident Report" />

        <div :class="card" class="print:hidden">
            <div class="flex flex-wrap items-end gap-3 px-4 py-4">
                <UFormField label="Start date">
                    <AppDateInput v-model="from" :max="to" class="w-40" />
                </UFormField>
                <UFormField label="End date">
                    <AppDateInput v-model="to" :min="from" class="w-40" />
                </UFormField>
                <UFormField label="Bus operator">
                    <USelectMenu v-model="companyId" :items="companyItems" placeholder="All" value-key="value" class="w-56" />
                </UFormField>
                <UFormField label="Type">
                    <USelect v-model="category" :items="categoryItems" placeholder="All" value-key="value" class="w-56" />
                </UFormField>
                <UFormField label="Status">
                    <USelect v-model="status" :items="statusItems" placeholder="All" value-key="value" class="w-36" />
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
                    <div><span class="text-muted">Incidents:</span> <span class="font-semibold text-highlighted">{{ data.total.toLocaleString() }}</span></div>
                    <div v-for="(n, s) in data.by_status" :key="s"><span class="text-muted">{{ s }}:</span> <span class="font-semibold text-highlighted">{{ n.toLocaleString() }}</span></div>
                </div>
            </div>

            <div v-if="!data.total" :class="card" class="px-4 py-6 text-center text-dimmed">No incident reports found for this period.</div>

            <template v-else>
                <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div :class="card">
                        <h3 :class="cardTitle">By type</h3>
                        <table class="min-w-full text-sm">
                            <thead><tr><th :class="thLeft">Type</th><th :class="th">Incidents</th></tr></thead>
                            <tbody>
                                <tr v-for="(n, k) in data.by_category" :key="k" class="border-b border-default"><td :class="tdLeft">{{ k }}</td><td :class="td">{{ n }}</td></tr>
                            </tbody>
                        </table>
                    </div>
                    <div :class="card">
                        <h3 :class="cardTitle">By operator</h3>
                        <div class="max-h-72 overflow-auto">
                            <table class="min-w-full text-sm">
                                <thead><tr><th :class="thLeft">Bus Operator</th><th :class="th">Incidents</th></tr></thead>
                                <tbody>
                                    <tr v-for="c in data.by_company" :key="c.company" class="border-b border-default"><td :class="tdLeft">{{ c.company }}</td><td :class="td">{{ c.incidents }}</td></tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <div :class="card">
                    <h3 :class="cardTitle">Incidents <span class="ml-2 text-xs font-normal text-dimmed">{{ data.total.toLocaleString() }}</span></h3>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead>
                                <tr>
                                    <th :class="thLeft">Reference</th>
                                    <th :class="thLeft">Date &amp; Time</th>
                                    <th :class="thLeft">Plate</th>
                                    <th :class="thLeft">Bus Operator</th>
                                    <th :class="thLeft">Type</th>
                                    <th :class="thLeft">Location</th>
                                    <th :class="thLeft">Details</th>
                                    <th :class="thLeft">Status</th>
                                    <th :class="thLeft">Action Taken</th>
                                    <th :class="thLeft">Reported By</th>
                                    <th :class="th">Files</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="r in data.incidents" :key="r.uuid" class="border-b border-default align-top">
                                    <td :class="tdLeft"><NuxtLink :to="resolveTo(`/incidents/${r.uuid}`)" class="font-medium text-primary hover:underline">{{ r.reference }}</NuxtLink></td>
                                    <td :class="tdLeft" class="tabular-nums">{{ dmyTime(r.occurred_at) }}</td>
                                    <td :class="tdLeft" class="font-mono">{{ r.plate_no }}</td>
                                    <td :class="tdLeft">{{ r.company ?? '—' }}</td>
                                    <td :class="tdLeft">{{ r.category }}</td>
                                    <td :class="tdLeft">{{ r.location ?? '—' }}</td>
                                    <td class="min-w-72 max-w-md px-4 py-2.5 text-toned">{{ r.description }}</td>
                                    <td :class="tdLeft"><UBadge :color="statusTone(r.status)" variant="subtle" :label="r.status" /></td>
                                    <td class="min-w-48 px-4 py-2.5 text-toned">{{ r.action_taken ?? '—' }}</td>
                                    <td :class="tdLeft">{{ r.reporter_name ?? r.reported_by ?? '—' }}</td>
                                    <td :class="td">{{ r.media_count }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </template>
        </template>
    </div>
</template>
