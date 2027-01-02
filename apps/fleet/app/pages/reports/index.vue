<script setup lang="ts">
// Reports: a card per report, as the bus app's page (user, 29 Dec 2026: "Export report on Fleet follows the Bus card
// style. First is Full Detail Report then Trips"). A card shows when the user may open its report (doc 27).
useHead({ title: 'Reports' })

const LIMO = 'fleet.reports_limo.read'
const VAN = 'fleet.reports_ggm_daily.read'
const DRIVERS = 'fleet.reports_drivers.read'
const RENTAL = 'fleet.rentals.read'
const { can } = useMe()
// One colour per report, full class names so Tailwind keeps them.
const all = [
    {
        to: '/reports/full', icon: 'i-bx-receipt', tint: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400', open: () => [LIMO, VAN, DRIVERS].every(can),
        name: 'Full Detail Report', desc: 'Everything in one: every limo booking and van trip with its charges and driver pay, by service, day, client, van route, driver and vehicle',
    },
    {
        to: '/reports/trips', icon: 'i-bx-trip', tint: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400', open: () => [LIMO, VAN].some(can),
        name: 'Trips', desc: 'Every car and driver sent, limo and van: pickup, places, passengers, the times the driver pressed and the odometer',
    },
    {
        to: '/reports/ggm-daily', icon: 'i-bx-calendar-check', tint: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400', open: () => can(VAN),
        name: 'GGM Daily', desc: 'Genting van trips and passengers per day, by region (the FOR GGM sheet)',
    },
    {
        to: '/reports/limo', icon: 'i-bx-chart-line', tint: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400', open: () => can(LIMO),
        name: 'Limo', desc: 'Limo jobs per day: completed, cancelled, cannot provide (lost revenue) and transferred, with revenue and driver payout',
    },
    {
        to: '/reports/drivers', icon: 'i-bx-chart-bar-rows', tint: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400', open: () => can(DRIVERS),
        name: 'Drivers', desc: 'Jobs per driver: days worked, limo and van, completed, taken off, and payout for limo and van',
    },
    // ttklia-v2's reports that were missing here (user, 30 Dec 2026).
    {
        to: '/reports/driver', icon: 'i-bx-user', tint: 'bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400', open: () => can(DRIVERS),
        name: 'Driver Report', desc: 'One driver\'s trips, limo and van: places, plate, booking amount and driver charges',
    },
    {
        to: '/reports/van-bookings', icon: 'i-bx-book', tint: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400', open: () => can(VAN),
        name: 'Van Bookings', desc: 'Every van seat booking: trip, customer, pickup, price, driver and plate',
    },
    {
        to: '/reports/rental-bookings', icon: 'i-bx-key', tint: 'bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-400', open: () => can(RENTAL),
        name: 'Rental Bookings', desc: 'Rentals by the day sold: period, vehicle, customer, fare, charges, discount, tax and total',
    },
    {
        to: '/reports/density', icon: 'i-bx-chart-bar-columns', tint: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:text-cyan-400', open: () => can(LIMO),
        name: 'Density', desc: 'Limo bookings per hour by vehicle type, from Genting, to Genting or others, with the peak hour of each day',
    },
]
const reports = computed(() => all.filter((r) => r.open()))
</script>

<template>
    <div>
        <OpsBreadcrumb title="Reports" />
        <p v-if="!reports.length" class="rounded-xl border border-dashed border-(--ops-border) px-6 py-8 text-center text-sm text-gray-500">No reports are shared with your role.</p>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <NuxtLink
                v-for="r in reports"
                :key="r.to"
                :to="r.to"
                class="flex gap-4 rounded-xl border border-(--ops-border) bg-(--ops-card) p-5 transition hover:border-primary"
            >
                <span class="flex size-11 shrink-0 items-center justify-center rounded-lg" :class="r.tint"><UIcon :name="r.icon" class="size-6" /></span>
                <span>
                    <span class="block font-medium text-highlighted">{{ r.name }}</span>
                    <span class="mt-1 block text-sm text-muted">{{ r.desc }}</span>
                </span>
            </NuxtLink>
        </div>
    </div>
</template>
