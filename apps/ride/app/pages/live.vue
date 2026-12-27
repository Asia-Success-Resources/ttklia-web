<script setup lang="ts">
// Live (user, 8 Dec 2026): a map of the drivers, coloured by status, beside the orders under way and the drivers
// list, so staff can follow every ongoing order and where each driver is. Teeko drivers still work in the old
// Teeko system, so most of it comes from its replica (positions every 30 s / 50 m at best); v3 rides are added.
// Refreshes every 15 s while the tab is visible. GET /ops/w/{workspace}/ride/live (RideLiveController).
// Permission: ride.dispatch.read or ride.dashboard.read; phones with ride.riders.pii.read.
import { DRIVER_STATUS, ORDER_PHASES, SOURCE_LABEL, type LiveData, type LiveDriver, type LiveOrder, type OrderPhase } from '~/utils/rideLive'

useHead({ title: 'Live' })

const REFRESH_MS = 15_000

const api = useRideApi()
const data = ref<LiveData | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

async function load() {
    if (loading.value) return
    loading.value = true
    try {
        data.value = (await api.get<{ data: LiveData }>('/ride/live')).data
        error.value = null
    } catch (e) {
        error.value = rideError(e, 'Unable to load the live view.')
    } finally {
        loading.value = false
    }
}

let timer: ReturnType<typeof setInterval> | undefined
function onVisible() {
    if (document.visibilityState === 'visible') load()
}
onMounted(() => {
    load()
    timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
})

// "Updated 10 s ago" ticks on its own.
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | undefined
onMounted(() => (tick = setInterval(() => (now.value = Date.now()), 1000)))
onBeforeUnmount(() => clearInterval(tick))
const updatedAgo = computed(() => {
    if (!data.value) return ''
    const s = Math.max(0, Math.round((now.value - new Date(data.value.generated_at).getTime()) / 1000))
    return s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`
})

const showOffline = ref(false)
const tab = ref<'orders' | 'drivers'>('orders')
const phase = ref<OrderPhase | undefined>(undefined)
const search = ref('')
const selectedOrder = ref<string | null>(null)
const selectedDriver = ref<string | null>(null)

const allDrivers = computed(() => data.value?.drivers ?? [])
const allOrders = computed(() => data.value?.orders ?? [])
const counts = computed(() => ({
    online: allDrivers.value.filter((d) => d.status === 'online').length,
    busy: allDrivers.value.filter((d) => d.status === 'busy').length,
    offline: allDrivers.value.filter((d) => d.status === 'offline').length,
    ongoing: allOrders.value.filter((o) => o.phase !== 'searching').length,
    searching: allOrders.value.filter((o) => o.phase === 'searching').length,
}))

const term = computed(() => search.value.trim().toLowerCase())
const matches = (...values: (string | null | undefined)[]) => !term.value || values.some((v) => v?.toLowerCase().includes(term.value))

const mapDrivers = computed(() => allDrivers.value.filter((d) => showOffline.value || d.status !== 'offline' || d.key === selectedDriver.value))
const listDrivers = computed(() => mapDrivers.value.filter((d) => matches(d.name, d.plate_no, d.driver_no, d.phone)))
const listOrders = computed(() =>
    allOrders.value.filter((o) => (!phase.value || o.phase === phase.value) && matches(o.reference, o.rider_name, o.driver_name, o.plate_no, o.pickup, o.dropoff)),
)

const driverByKey = computed(() => new Map(allDrivers.value.map((d) => [d.key, d])))
const orderByKey = computed(() => new Map(allOrders.value.map((o) => [o.key, o])))

function pickOrder(key: string) {
    selectedOrder.value = selectedOrder.value === key ? null : key
    selectedDriver.value = null
    tab.value = 'orders'
}
function pickDriver(key: string) {
    const driver = driverByKey.value.get(key)
    if (driver?.order_key && orderByKey.value.has(driver.order_key)) {
        selectedOrder.value = driver.order_key
        selectedDriver.value = null
        tab.value = 'orders'
        return
    }
    selectedDriver.value = selectedDriver.value === key ? null : key
    selectedOrder.value = null
    tab.value = 'drivers'
}
// A selection that left the data (order finished) is dropped.
watch(data, () => {
    if (selectedOrder.value && !orderByKey.value.has(selectedOrder.value)) selectedOrder.value = null
    if (selectedDriver.value && !driverByKey.value.has(selectedDriver.value)) selectedDriver.value = null
})

const ago = (iso: string | null) => (iso ? timeAgo(iso) : '—')
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }) : null)

function steps(o: LiveOrder): { label: string; at: string | null }[] {
    return [
        { label: 'Requested', at: time(o.requested_at) },
        { label: 'Accepted', at: time(o.accepted_at) },
        { label: 'Arrived', at: time(o.arrived_at) },
        { label: 'Picked up', at: time(o.picked_up_at) },
    ].filter((s) => s.at)
}

const phaseItems = [{ label: 'All stages', value: undefined }, ...Object.entries(ORDER_PHASES).map(([value, p]) => ({ label: p.label, value: value as OrderPhase }))]
const driverOf = (o: LiveOrder): LiveDriver | undefined => (o.driver_key ? driverByKey.value.get(o.driver_key) : undefined)
</script>

<template>
    <div>
        <OpsBreadcrumb title="Live" />
        <UAlert v-if="error" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />
        <UAlert v-if="data && !data.legacy.ok" class="mb-4" color="warning" variant="soft" icon="i-bx-alert-triangle" :title="data.legacy.error ?? 'The old Teeko system could not be read.'" description="Showing v3 only until it can be read again." />

        <div class="mb-4 flex flex-wrap items-center gap-2">
            <UBadge color="success" variant="soft" size="lg">{{ counts.online }} online</UBadge>
            <UBadge color="warning" variant="soft" size="lg">{{ counts.busy }} busy</UBadge>
            <UBadge color="neutral" variant="soft" size="lg">{{ counts.offline }} offline</UBadge>
            <UBadge color="primary" variant="soft" size="lg">{{ counts.ongoing }} orders under way</UBadge>
            <UBadge color="info" variant="soft" size="lg">{{ counts.searching }} finding a driver</UBadge>
            <div class="ml-auto flex items-center gap-3 text-sm text-gray-500">
                <UCheckbox v-model="showOffline" label="Show offline drivers" />
                <span v-if="data">Updated {{ updatedAgo }}</span>
                <UButton icon="i-bx-refresh-cw" color="neutral" variant="outline" size="sm" :loading="loading" @click="load">Refresh</UButton>
            </div>
        </div>

        <div class="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div class="h-[70vh] xl:col-span-2">
                <ClientOnly>
                    <RideLiveMap :drivers="mapDrivers" :orders="allOrders" :selected-order="selectedOrder" :selected-driver="selectedDriver" @driver="pickDriver" @order="pickOrder" />
                </ClientOnly>
            </div>

            <div class="flex h-[70vh] flex-col rounded-2xl border border-(--ops-border) bg-(--ops-card)">
                <div class="flex flex-col gap-2 border-b border-(--ops-border) p-3">
                    <div class="flex gap-1">
                        <UButton :variant="tab === 'orders' ? 'soft' : 'ghost'" color="primary" size="sm" @click="tab = 'orders'">Orders ({{ allOrders.length }})</UButton>
                        <UButton :variant="tab === 'drivers' ? 'soft' : 'ghost'" color="primary" size="sm" @click="tab = 'drivers'">Drivers ({{ mapDrivers.length }})</UButton>
                    </div>
                    <div class="flex gap-2">
                        <UInput v-model="search" icon="i-bx-search" placeholder="Search name, plate, place" size="sm" class="flex-1" />
                        <USelect v-if="tab === 'orders'" v-model="phase" :items="phaseItems" placeholder="All stages" size="sm" class="w-36" />
                    </div>
                </div>

                <div class="min-h-0 flex-1 overflow-y-auto">
                    <template v-if="tab === 'orders'">
                        <AppFetching v-if="!listOrders.length && !data" />
                        <p v-else-if="!listOrders.length" class="p-4 text-sm text-gray-500">No orders under way.</p>
                        <ul class="divide-y divide-(--ops-border)">
                            <li
                                v-for="o in listOrders"
                                :key="o.key"
                                class="cursor-pointer p-3 text-sm hover:bg-gray-50 dark:hover:bg-white/5"
                                :class="o.key === selectedOrder ? 'bg-primary-50 dark:bg-white/10' : ''"
                                @click="pickOrder(o.key)"
                            >
                                <div class="flex items-center justify-between gap-2">
                                    <span class="flex min-w-0 items-center gap-2">
                                        <span class="font-medium text-gray-800 dark:text-white/90">{{ o.reference }}</span>
                                        <UBadge :label="SOURCE_LABEL[o.source]" color="neutral" variant="outline" size="sm" />
                                    </span>
                                    <UBadge :label="o.status_label" :color="ORDER_PHASES[o.phase].badge" variant="soft" size="sm" />
                                </div>
                                <div class="mt-1 truncate text-gray-700 dark:text-white/80">{{ o.rider_name ?? 'Rider' }}<span v-if="o.rider_phone" class="text-gray-500"> · {{ o.rider_phone }}</span></div>
                                <div class="mt-0.5 truncate text-xs text-gray-500"><span class="text-blue-600">●</span> {{ o.pickup ?? '—' }}</div>
                                <div class="truncate text-xs text-gray-500"><span class="text-gray-900 dark:text-white">●</span> {{ o.dropoff ?? '—' }}</div>
                                <div class="mt-1 flex items-center justify-between gap-2 text-xs">
                                    <span class="truncate">
                                        <template v-if="o.driver_name">
                                            <span class="mr-1 inline-block size-2 rounded-full" :style="{ background: DRIVER_STATUS[driverOf(o)?.status ?? 'offline'].color }" />{{ o.driver_name }}<span v-if="o.plate_no" class="text-gray-500"> · {{ o.plate_no }}</span>
                                        </template>
                                        <span v-else class="text-gray-500">No driver yet</span>
                                    </span>
                                    <span class="shrink-0 text-gray-500">{{ o.fare_sen != null ? formatSen(o.fare_sen) : '' }}</span>
                                </div>
                                <div v-if="o.key === selectedOrder" class="mt-2 space-y-1 rounded-lg bg-gray-50 p-2 text-xs text-gray-600 dark:bg-white/5 dark:text-white/70">
                                    <div class="flex flex-wrap gap-x-3">
                                        <span v-for="s in steps(o)" :key="s.label">{{ s.label }} {{ s.at }}</span>
                                    </div>
                                    <div v-if="driverOf(o)">Driver position {{ ago(driverOf(o)!.located_at) }}<span v-if="driverOf(o)!.speed_kmh"> · {{ driverOf(o)!.speed_kmh }} km/h</span></div>
                                    <div v-else-if="o.driver_name">No recent position for this driver.</div>
                                    <div v-if="o.payment_method">Payment: {{ o.payment_method }}</div>
                                    <NuxtLink v-if="o.request_uuid" :to="`/requests/${o.request_uuid}`" class="text-primary hover:underline" @click.stop>Open request</NuxtLink>
                                </div>
                            </li>
                        </ul>
                    </template>

                    <template v-else>
                        <AppFetching v-if="!listDrivers.length && !data" />
                        <p v-else-if="!listDrivers.length" class="p-4 text-sm text-gray-500">No drivers to show.</p>
                        <ul class="divide-y divide-(--ops-border)">
                            <li
                                v-for="d in listDrivers"
                                :key="d.key"
                                class="cursor-pointer p-3 text-sm hover:bg-gray-50 dark:hover:bg-white/5"
                                :class="d.key === selectedDriver || (d.order_key && d.order_key === selectedOrder) ? 'bg-primary-50 dark:bg-white/10' : ''"
                                @click="pickDriver(d.key)"
                            >
                                <div class="flex items-center justify-between gap-2">
                                    <span class="min-w-0 truncate font-medium text-gray-800 dark:text-white/90">{{ d.name }}</span>
                                    <UBadge :label="DRIVER_STATUS[d.status].label" :color="DRIVER_STATUS[d.status].badge" variant="soft" size="sm" />
                                </div>
                                <div class="mt-1 flex justify-between gap-2 text-xs text-gray-500">
                                    <span class="truncate">{{ [d.plate_no, d.driver_no, d.phone].filter(Boolean).join(' · ') || '—' }}</span>
                                    <span class="shrink-0">{{ SOURCE_LABEL[d.source] }}</span>
                                </div>
                                <div class="mt-0.5 text-xs text-gray-500">
                                    Position {{ ago(d.located_at) }}<span v-if="d.status_at"> · {{ DRIVER_STATUS[d.status].label.toLowerCase() }} since {{ time(d.status_at) }}</span>
                                </div>
                                <div v-if="d.order_key && orderByKey.get(d.order_key)" class="mt-0.5 text-xs text-primary">
                                    On {{ orderByKey.get(d.order_key)!.reference }}: {{ orderByKey.get(d.order_key)!.status_label }}
                                </div>
                            </li>
                        </ul>
                    </template>
                </div>
            </div>
        </div>
    </div>
</template>
