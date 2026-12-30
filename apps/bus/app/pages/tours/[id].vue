<script setup lang="ts">
// View Tour, as ttklia-v2's admin/bus/tours show page (Tour $showFields + tours/show-body; user, 30 Dec 2026): the
// Information card, the tour's Schedules in the order the booking lists show them, then its latest 20 orders.
// GET /tours/{id}, /tour-schedules?tour_id, /orders?kind=tour&tour_id. Permission: bus.tours.read; the schedules need
// bus.tour_schedules.read and the orders bus.tour_orders.read (doc 27).
interface Tour {
    id: number; name: string; description: string | null; trip_type_label: string
    adult_price_rm: number | null; child_price_rm: number | null; senior_price_rm: number | null
    total_available: number | null; total_sold: number; daily_limit: number | null
    start_date: string | null; end_date: string | null
    packages: { id: number }[]
}
interface Schedule extends Record<string, unknown> {
    id: number; date: string; time: string | null; origin: string | null; destination: string | null; package_name: string | null
    effective_adult_price_rm: number | null; effective_child_price_rm: number | null; effective_senior_price_rm: number | null; effective_return_adult_price_rm: number | null
    available_seats: number; total_seats: number; is_return_leg: boolean; is_active: boolean
}
interface TourOrder extends Record<string, unknown> {
    uuid: string; created_at: string; contact_name: string | null; channel: string; total_pax: number | null; total_sen: number; status: string
    departure: { date: string; time: string | null } | null
}

const route = useRoute()
const id = computed(() => Number(route.params.id))
const api = useApi()
const { slug } = useWorkspace()
const { can } = useMe()
const { resolveTo } = useOpsShell()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const canSchedules = computed(() => can('bus.tour_schedules.read'))
const canWriteSchedules = computed(() => can('bus.tour_schedules.write'))
const canOrders = computed(() => can('bus.tour_orders.read'))

const tour = ref<Tour | null>(null)
const error = ref<string | null>(null)
useHead({ title: () => tour.value?.name ?? 'View Tour' })
async function load() {
    try {
        tour.value = (await api.get<{ data: Tour }>(path(`/tours/${id.value}`))).data
        error.value = null
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load this tour.'
    }
}
// Past departures too, as v2; without a date the list would start today.
const schedules = useApiList<Schedule>({ path: '/tour-schedules', workspaceScoped: true, pageSize: 15, query: () => ({ tour_id: id.value, date_from: '2000-01-01' }) })
const orders = useApiList<TourOrder>({ path: '/orders', workspaceScoped: true, pageSize: 20, query: () => ({ kind: 'tour', tour_id: id.value }) })
onMounted(() => {
    load()
    if (canSchedules.value) schedules.load()
    if (canOrders.value) orders.load()
})

const fields = computed(() => {
    const t = tour.value
    if (!t) return []
    const n = (v: number | null) => (v === null ? '—' : v.toLocaleString('en-MY'))
    return [
        { label: 'Name', value: t.name }, { label: 'Description', value: t.description || '—' }, { label: 'Trip Type', value: t.trip_type_label },
        { label: 'Adult Price', value: formatRm(t.adult_price_rm) }, { label: 'Child Price', value: formatRm(t.child_price_rm) }, { label: 'Senior Price', value: formatRm(t.senior_price_rm) },
        { label: 'Total Available', value: n(t.total_available) }, { label: 'Total Sold', value: n(t.total_sold) }, { label: 'Daily Limit', value: n(t.daily_limit) },
        { label: 'Start Date', value: formatDate(t.start_date) }, { label: 'End Date', value: formatDate(t.end_date) },
    ]
})
const scheduleState = (s: Schedule) => (!s.is_active
    ? { label: 'Inactive', color: 'neutral' as const }
    : s.available_seats < 1 ? { label: 'Sold Out', color: 'error' as const } : { label: 'Available', color: 'success' as const })
const schedulesPage = (query: Record<string, string | number> = {}) => ({ path: resolveTo('/tour-schedules'), query: { tour_id: id.value, ...query } })

const editor = useTemplateRef('editor')
const del = useDeleteAction()
const askDelete = () => del.ask({
    title: `Delete ${tour.value?.name}`,
    message: 'Its packages and schedules go too, and it stops selling. Past orders stay.',
    done: `${tour.value?.name} deleted`,
    run: async () => {
        await api.del(path(`/tours/${id.value}`))
        await navigateTo(resolveTo('/tours'))
    },
})

const card = 'mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-5'
const th = 'px-3 py-3 text-left font-medium text-muted whitespace-nowrap'
const td = 'px-3 py-3 text-toned whitespace-nowrap'
</script>

<template>
    <div>
        <OpsBreadcrumb title="View Tour" :parent="{ label: 'Tours', to: resolveTo('/tours') }" />
        <UAlert v-if="error" class="mb-4" color="error" variant="soft" :title="error" />
        <AppFetching v-if="!tour && !error" />
        <template v-if="tour">
            <div :class="card">
                <h5 class="text-lg font-semibold text-highlighted">Information</h5>
                <div class="my-4 border-t border-(--ops-border)" />
                <dl class="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-[12rem_1fr]">
                    <template v-for="f in fields" :key="f.label">
                        <dt class="font-medium text-muted">{{ f.label }}</dt>
                        <dd class="whitespace-pre-line text-highlighted">{{ f.value }}</dd>
                    </template>
                </dl>
                <div class="mt-6 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap gap-2">
                        <UButton v-if="can('bus.tours.write')" label="Edit" icon="i-bx-edit" @click="editor?.open(tour.id)" />
                        <UButton v-if="can('bus.tour_packages.read')" :label="`Packages (${tour.packages.length})`" icon="i-bx-package" color="neutral" variant="outline" :to="{ path: resolveTo('/tour-packages'), query: { tour_id: tour.id } }" />
                        <UButton label="Back" color="neutral" variant="outline" :to="resolveTo('/tours')" />
                    </div>
                    <UButton v-if="can('bus.tours.delete')" label="Delete" icon="i-bx-trash" color="error" variant="soft" @click="askDelete" />
                </div>
            </div>

            <div v-if="canSchedules" :class="card">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="flex items-center gap-3">
                        <h5 class="text-lg font-semibold text-highlighted">Schedules</h5>
                        <span v-if="schedules.pagination.value" class="text-sm text-muted">{{ schedules.pagination.value.total }} total</span>
                    </div>
                    <div class="flex gap-2">
                        <UButton label="Manage Schedules" size="sm" color="neutral" variant="outline" :to="schedulesPage()" />
                        <UButton v-if="canWriteSchedules" label="Add Schedule" size="sm" :to="schedulesPage({ add: 1 })" />
                    </div>
                </div>
                <div class="my-4 border-t border-(--ops-border)" />
                <UAlert v-if="schedules.error.value" color="error" variant="soft" title="Unable to load the schedules." />
                <AppFetching v-else-if="schedules.pending.value && !schedules.rows.value.length" />
                <p v-else-if="!schedules.rows.value.length" class="text-sm text-muted">No schedules yet. This tour uses its own date range and seat count until a schedule is added.</p>
                <template v-else>
                    <div class="overflow-x-auto">
                        <table class="min-w-full text-sm">
                            <thead class="border-b border-(--ops-border)"><tr><th v-for="h in ['Date', 'Time', 'Route', 'Adult', 'Child', 'Senior', 'Return Adult', 'Seats', 'Type', 'Status', '']" :key="h" :class="th">{{ h }}</th></tr></thead>
                            <tbody>
                                <tr v-for="s in schedules.rows.value" :key="s.id" class="border-b border-(--ops-border) last:border-0">
                                    <td :class="td">{{ formatDate(s.date) }}</td>
                                    <td :class="td">{{ s.time ?? '—' }}</td>
                                    <td :class="td">{{ s.origin ?? '—' }} → {{ s.destination ?? '—' }}<span v-if="s.package_name" class="block text-xs text-muted">{{ s.package_name }}</span></td>
                                    <td :class="td">{{ formatRm(s.effective_adult_price_rm) }}</td>
                                    <td :class="td">{{ formatRm(s.effective_child_price_rm) }}</td>
                                    <td :class="td">{{ formatRm(s.effective_senior_price_rm) }}</td>
                                    <td :class="td">{{ formatRm(s.effective_return_adult_price_rm) }}</td>
                                    <td :class="td">{{ s.available_seats }} / {{ s.total_seats }}</td>
                                    <td :class="td"><UBadge :label="s.is_return_leg ? 'Return Leg' : 'Outbound'" :color="s.is_return_leg ? 'warning' : 'info'" variant="soft" /></td>
                                    <td :class="td"><UBadge v-bind="scheduleState(s)" variant="soft" /></td>
                                    <td :class="td"><NuxtLink v-if="canWriteSchedules" :to="schedulesPage({ edit: s.id })" class="text-primary hover:underline">Edit</NuxtLink></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <OpsPagination v-if="schedules.pagination.value && schedules.pagination.value.last_page > 1" :meta="schedules.pagination.value" :loading="schedules.pending.value" class="mt-4" @page="schedules.load" />
                </template>
            </div>

            <div v-if="canOrders" :class="card">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="flex items-center gap-3">
                        <h5 class="text-lg font-semibold text-highlighted">Recent Tour Orders</h5>
                        <span class="text-sm text-muted">Latest 20</span>
                    </div>
                    <UButton label="View All Orders" size="sm" color="neutral" variant="outline" :to="resolveTo('/tour-orders')" />
                </div>
                <div class="my-4 border-t border-(--ops-border)" />
                <UAlert v-if="orders.error.value" color="error" variant="soft" title="Unable to load the orders." />
                <AppFetching v-else-if="orders.pending.value && !orders.rows.value.length" />
                <p v-else-if="!orders.rows.value.length" class="text-sm text-muted">No tour orders yet.</p>
                <div v-else class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead class="border-b border-(--ops-border)"><tr><th v-for="h in ['Code', 'Channel', 'Ordered', 'Customer', 'Travel Date', 'Pax', 'Grand Total', 'Status', '']" :key="h" :class="th">{{ h }}</th></tr></thead>
                        <tbody>
                            <tr v-for="o in orders.rows.value" :key="o.uuid" class="border-b border-(--ops-border) last:border-0">
                                <td :class="td" class="font-medium">{{ o.uuid.slice(0, 8).toUpperCase() }}</td>
                                <td :class="td">{{ statusLabel(o.channel) }}</td>
                                <td :class="td">{{ formatDateTime(o.created_at) }}</td>
                                <td :class="td">{{ o.contact_name ?? '—' }}</td>
                                <td :class="td">{{ o.departure ? `${formatDate(o.departure.date)} ${o.departure.time ?? ''}` : '—' }}</td>
                                <td :class="td">{{ o.total_pax ?? '—' }}</td>
                                <td :class="td">{{ formatSen(o.total_sen) }}</td>
                                <td :class="td"><UBadge :label="orderStatusLabel(o)" :color="orderStatusColor(o.status)" variant="soft" /></td>
                                <td :class="td"><NuxtLink :to="resolveTo(`/bookings/${o.uuid}`)" class="text-primary hover:underline">View</NuxtLink></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>

        <TourFormModal ref="editor" @saved="load" />
        <OpsDeleteModal :action="del" />
    </div>
</template>
