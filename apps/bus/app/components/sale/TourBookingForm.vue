<script setup lang="ts">
import type { PaymentMethod, SalePassenger } from '~/types/sale'

// "Tour Booking" tab, laid out like today's TourBookingForm.vue: tour, package, date or
// schedule and tickets on the left, Summary and payment on the right, passengers below.
// Tours are catalog items of type tour; POST /orders type tour, then POST /orders/{uuid}/pay.
// The first passenger is the contact. A tour with departures coming up (Tour Schedules) is sold for one of them: date,
// route (the departure's destination), then time (user, 29 Dec 2026: the Airport Transfer to KLIA T1 and T2).
const emit = defineEmits<{ created: [] }>()
// Printed right after payment, as the bus booking's passes (user, 19 Dec 2026): the tour receipt on the 80 mm roll.
const printer = useBoardingPassPrint()

interface Tour { id: number; name: string; price_sen: number; is_active: boolean }
interface TourInfo { id: number; catalog_item_id: number | null; adult_price_rm: number | null; child_price_rm: number | null; senior_price_rm: number | null; upcoming_schedules_count: number | null }
interface Schedule {
    id: number
    date: string
    time: string | null
    /** The last minute it can be bought, Malaysian time ("2026-12-31 09:30"). */
    sales_close_at?: string | null
    origin: string | null
    destination: string | null
    available_seats: number
    effective_adult_price_rm: number | null
    effective_child_price_rm: number | null
    effective_senior_price_rm: number | null
}

const tours = useApiAll<Tour>({ path: '/catalog-items', workspaceScoped: true, query: { type: 'tour', is_active: 1 } })
// The tours behind the catalog items: fares by age group, and whether departures are coming up.
const infos = useApiAll<TourInfo>({ path: '/tours', workspaceScoped: true })
onMounted(() => { tours.load(); infos.load() })
const schedules = ref<Schedule[]>([])
const schedulesLoading = ref(false)

const tour = ref<Tour | undefined>()
const date = ref('')
const route = ref<string | null>(null)
const schedule = ref<Schedule | undefined>()
const tickets = reactive({ adult: 0, child: 0, senior: 0 })
const passengers = ref<Record<string, SalePassenger>>({})
const payment = ref<PaymentMethod | null>(null)
const paid = ref<number | null>(null)
const busy = ref(false)
const error = ref<string | null>(null)
// The order made by the last Confirm whose payment did not go through (cash short, no session, network). A retry
// pays this order instead of making another one: two tour orders on prod were doubles (user, 19 Dec 2026). A
// change to the tour, tickets or contact makes a new order.
const pending = ref<{ uuid: string; key: string } | null>(null)
// The API's warning that this phone number bought the same tour in the last 30 minutes (possible_duplicate).
const duplicate = ref<string | null>(null)

const info = computed(() => infos.rows.value.find((t) => t.catalog_item_id === tour.value?.id) ?? null)
const hasSchedules = computed(() => (info.value?.upcoming_schedules_count ?? 0) > 0)
const routeOf = (s: Schedule) => [s.origin, s.destination].filter(Boolean).join(' → ') || 'All routes'
const routes = computed(() => [...new Set(schedules.value.map(routeOf))].sort())
const times = computed(() => schedules.value.filter((s) => routeOf(s) === route.value))
/** 24 h "14:00" as "02:00 PM", as the print shows it. */
const timeText = (t: string | null) => {
    if (!t) return 'Any time'
    const [h = 0, m = 0] = t.split(':').map(Number)
    return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const nowKL = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')
const closedText = (s: Schedule) => {
    if (s.time && `${s.date} ${s.time}` < nowKL()) return 'Departed'
    if (s.sales_close_at && s.sales_close_at < nowKL()) return 'Sales closed'
    return s.available_seats <= 0 ? 'Full' : null
}

async function loadSchedules() {
    const id = info.value?.id
    const day = date.value
    schedules.value = []
    schedule.value = undefined
    if (!id || !day || !hasSchedules.value) return
    schedulesLoading.value = true
    try {
        const res = await api.get<{ data: Schedule[] }>(path('/tour-schedules'), { tour_id: id, is_active: 1, date_from: day, date_to: day, limit: 100 })
        // The tour or date was changed while this was loading.
        if (id !== info.value?.id || day !== date.value) return
        schedules.value = res?.data ?? []
        if (!route.value || !routes.value.includes(route.value)) route.value = routes.value.length === 1 ? routes.value[0]! : null
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load the departure times.'
    } finally {
        schedulesLoading.value = false
    }
}
watch([info, date], loadSchedules)
watch(route, () => { schedule.value = undefined })
watch(schedule, (s) => { if (s) error.value = null })
/** Sen per ticket: the departure's fare, else the tour's, else the item's own price, as TourCatalog::unitSen. */
const unitSen = (age: 'adult' | 'child' | 'senior') => {
    const from = schedule.value ?? times.value[0]
    const rm = from?.[`effective_${age}_price_rm`] ?? from?.effective_adult_price_rm ?? info.value?.[`${age}_price_rm`] ?? info.value?.adult_price_rm
    return rm == null ? tour.value?.price_sen ?? 0 : Math.round(rm * 100)
}
const paxSlots = computed(() => {
    const slots: { key: string; label: string; short?: string }[] = []
    for (const [type, label] of [['adult', 'Adult'], ['child', 'Child'], ['senior', 'Senior']] as const) {
        for (let i = 1; i <= tickets[type]; i++) slots.push({ key: `${type}-${i}`, label: `Passenger ${slots.length + 1} - ${label}`, short: `Passenger 1` })
    }
    return slots
})
const totalPax = computed(() => tickets.adult + tickets.child + tickets.senior)
// Shown before the order exists; the order's own total (from the API) is what gets charged.
const promoCode = ref<string | null>(null)
const promoDiscount = ref(0)
const promoBusy = ref(false)
const fareSen = computed(() => tickets.adult * unitSen('adult') + tickets.child * unitSen('child') + tickets.senior * unitSen('senior'))
const totalSen = computed(() => Math.max(0, fareSen.value - promoDiscount.value))
const contact = computed(() => passengers.value[paxSlots.value[0]?.key ?? ''] ?? null)

const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

async function createTourBooking(allowDuplicate = false) {
    if (busy.value || promoBusy.value || !tour.value || !totalPax.value || !payment.value) return
    if (hasSchedules.value && !schedule.value) {
        error.value = 'Select the route and departure time.'
        return
    }
    if (!contact.value?.name || !contact.value?.phone) {
        error.value = 'Enter the first passenger\'s name and phone.'
        return
    }
    busy.value = true
    error.value = null
    duplicate.value = null
    try {
        const body = {
            type: 'tour',
            catalog_item_id: tour.value.id,
            tour_schedule_id: schedule.value?.id,
            tickets: { ...tickets },
            contact_name: contact.value.name,
            contact_phone: contact.value.phone,
            contact_email: contact.value.email || undefined,
            promo_code: promoCode.value || undefined,
        }
        const key = JSON.stringify(body)
        if (pending.value?.key !== key) {
            const created = await api.post<{ data: { uuid: string; total_sen: number } }>(path('/orders'), { ...body, allow_duplicate: allowDuplicate || undefined })
            if (!created?.data) throw new Error('No order returned')
            pending.value = { uuid: created.data.uuid, key }
        }
        const uuid = pending.value!.uuid
        await api.post(path(`/orders/${uuid}/pay`), {
            method: payment.value,
            paid_sen: payment.value === 'cash' ? Math.round((paid.value ?? 0) * 100) : undefined,
        })
        pending.value = null
        tickets.adult = tickets.child = tickets.senior = 0
        passengers.value = {}
        payment.value = null
        paid.value = null
        promoCode.value = null
        promoDiscount.value = 0
        // The seats left have changed.
        loadSchedules()
        emit('created')
        // TODO(api): print through the counter agent (doc 08) once counters have one.
        await printer.print(uuid)
    } catch (e) {
        const problem = toProblem(e)
        // A cancelled or expired order cannot be paid: the next Confirm makes a new one.
        if (problem?.code === 'order_closed' || problem?.code === 'hold_expired') pending.value = null
        if (problem?.code === 'possible_duplicate') {
            duplicate.value = problem.detail ?? 'This customer already bought this tour.'
            return
        }
        const message = problem?.detail ?? problem?.title ?? 'Unable to create the tour booking.'
        // Someone else took the last seats, or the bus has left: show the times as they are now.
        if (problem?.code === 'departure_full' || problem?.code === 'departure_closed') await loadSchedules()
        error.value = message
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <div>
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div class="lg:col-span-7">
                <SalePanel title="Tour Booking Details">
                    <div class="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <UFormField label="Select Tour" class="lg:col-span-2" required>
                            <USelectMenu v-model="tour" :items="tours.rows.value" label-key="name" placeholder="Search Tour" size="lg" class="w-full" />
                        </UFormField>
                        <SaleDatePicker v-model="date" />
                        <template v-if="hasSchedules">
                            <!-- Fieldsets: a UFormField would give every button in it the same id. -->
                            <fieldset class="lg:col-span-2">
                                <legend class="mb-1 text-sm font-medium">Route <span class="text-error">*</span></legend>
                                <div class="flex flex-wrap gap-2">
                                    <UButton
                                        v-for="r in routes"
                                        :key="r"
                                        :label="r"
                                        size="lg"
                                        icon="i-bx-map"
                                        :variant="route === r ? 'solid' : 'outline'"
                                        :aria-pressed="route === r"
                                        @click="route = r"
                                    />
                                </div>
                                <p v-if="!schedulesLoading && !routes.length" class="text-sm text-gray-500 dark:text-gray-400">No departures on this date.</p>
                                <p v-else-if="schedulesLoading" class="text-sm text-gray-500 dark:text-gray-400">Loading departures…</p>
                            </fieldset>
                            <fieldset v-if="route && times.length" class="lg:col-span-2">
                                <legend class="mb-1 text-sm font-medium">Time <span class="text-error">*</span></legend>
                                <div class="flex flex-wrap gap-2">
                                    <UButton
                                        v-for="s in times"
                                        :key="s.id"
                                        size="lg"
                                        :variant="schedule?.id === s.id ? 'solid' : 'outline'"
                                        :aria-pressed="schedule?.id === s.id"
                                        :disabled="!!closedText(s)"
                                        @click="schedule = s"
                                    >
                                        <span class="font-semibold">{{ timeText(s.time) }}</span>
                                        <span class="text-xs opacity-80">{{ closedText(s) ?? `${s.available_seats} seats left` }}</span>
                                    </UButton>
                                </div>
                            </fieldset>
                        </template>
                    </div>

                    <div v-show="tour" class="mt-6 border-t border-(--ops-border) pt-6">
                        <h3 class="mb-4 text-lg font-semibold text-gray-800 dark:text-white">Tickets</h3>
                        <div class="mb-4 space-y-1 text-sm text-gray-600 dark:text-gray-400">
                            <div>Adult Ticket Price: {{ formatSen(unitSen('adult')) }}</div>
                            <div>Child Ticket Price: {{ formatSen(unitSen('child')) }}</div>
                            <div>Senior Ticket Price: {{ formatSen(unitSen('senior')) }}</div>
                        </div>
                        <div class="flex gap-3">
                            <SaleTicketCount v-model="tickets.adult" label="Adult" />
                            <SaleTicketCount v-model="tickets.child" label="Child" />
                            <SaleTicketCount v-model="tickets.senior" label="Senior" />
                        </div>
                    </div>

                    <!-- Passenger Details: one block per pax, as in the bus booking form -->
                    <SalePassengers v-if="tour" v-model="passengers" :slots="paxSlots" />
                </SalePanel>
            </div>

            <div class="lg:col-span-5">
                <SalePanel title="Summary">
                    <dl class="mb-6 space-y-3">
                        <div class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Tour</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ tour?.name ?? '-' }}</dd>
                        </div>
                        <div class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Date</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ formatDate(schedule?.date ?? date) }}</dd>
                        </div>
                        <template v-if="hasSchedules">
                        <div class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Route</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ route ?? '-' }}</dd>
                        </div>
                        <div class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Time</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ schedule ? timeText(schedule.time) : '-' }}</dd>
                        </div>
                        </template>
                        <div class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Adult Pax</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ tickets.adult }}</dd>
                        </div>
                        <div class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Child Pax</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ tickets.child }}</dd>
                        </div>
                        <div class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Senior Pax</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ tickets.senior }}</dd>
                        </div>
                        <SalePromoCode
                            v-model="promoCode"
                            v-model:discount="promoDiscount"
                            v-model:busy="promoBusy"
                            type="tour"
                            :amount-sen="fareSen"
                            :disabled="busy"
                        />
                        <div v-if="promoCode && promoDiscount" class="flex justify-between">
                            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Discount</dt>
                            <dd class="text-sm font-medium text-gray-900 dark:text-white">{{ formatSen(-promoDiscount) }}</dd>
                        </div>
                        <div class="flex justify-between border-t border-(--ops-border) pt-3">
                            <dt class="text-base font-medium text-gray-500 dark:text-gray-400">Total Price</dt>
                            <dd class="text-xl font-bold text-gray-900 dark:text-white">{{ formatSen(totalSen) }}</dd>
                        </div>
                    </dl>
                    <UAlert v-if="error" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />
                    <UAlert
                        v-if="duplicate"
                        class="mb-4"
                        color="warning"
                        variant="soft"
                        icon="i-bx-copy"
                        title="Possible double booking"
                        :description="duplicate"
                        :actions="[
                            { label: 'Sell again', color: 'warning', variant: 'solid', onClick: () => createTourBooking(true) },
                            { label: 'Cancel', color: 'neutral', variant: 'outline', onClick: () => { duplicate = null } },
                        ]"
                    />
                    <SalePaymentMethod v-model="payment" v-model:paid="paid" :total-sen="totalSen" />
                    <UButton block size="xl" label="Confirm Payment" :loading="busy" :disabled="!tour || totalPax === 0 || !payment || promoBusy" @click="createTourBooking()" />
                </SalePanel>
            </div>
        </div>
    </div>
</template>
