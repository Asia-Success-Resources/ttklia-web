<script setup lang="ts">
// Reports (ttklia-v2 admin/bus/reports index: a card per report). Permission: bus.reports.read (doc 27).
// TODO(api): v2's other bus reports (sales, QR, system provider…) come one by one.
useHead({ title: 'Reports' })

const { slug } = useWorkspace()
// Only the reports shared with the user's role (Roles page, user 22 Dec 2026); the key is the last part of the path.
const { reportShared } = useMe()
// One colour per report (user, 17/12/2026: "Make all the report icon colorful like one icon, one color"). Full class
// names, so Tailwind keeps them.
const tints: Record<string, string> = {
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400',
    rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
    yellow: 'bg-yellow-50 text-yellow-600 dark:bg-yellow-500/10 dark:text-yellow-400',
    violet: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400',
    cyan: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:text-cyan-400',
    purple: 'bg-purple-50 text-purple-600 dark:bg-purple-500/10 dark:text-purple-400',
    orange: 'bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-400',
    teal: 'bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400',
    indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
    sky: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400',
}
const reports = computed(() => allReports.value.filter((r) => reportShared(r.to.split('/').pop() ?? '')))
const allReports = computed(() => [
    {
        to: '/reports/commissions',
        color: 'emerald',
        icon: 'i-bx-receipt',
        name: 'Full Complete Report',
        desc: 'Everything in one: sales per route, operator payout with or without the commercial charge, per-operator figures and the PnL',
    },
    {
        to: '/reports/bookings',
        color: 'sky',
        icon: 'i-bx-book-open',
        name: 'Booking Report',
        desc: 'Bookings by travel date: pax and amount per status, ticket type, amount and operator; Excel with every booking, as the Bookings Export',
    },
    {
        to: '/reports/density',
        color: 'indigo',
        icon: 'i-bx-time-five',
        name: 'Density Report',
        desc: 'Bookings made in each hour of the day by kiosk, counter, online and QR - OTA, with the peak hour; 2 days at most',
    },
    {
        to: '/reports/bus-entry',
        color: 'blue',
        icon: 'barrier',
        name: 'Bus Entry Report',
        desc: 'Bus entry logs of a period, per operator, status or day, with a count per status (v2 Bus Entry Report)',
    },
    {
        to: '/reports/arrivals',
        color: 'teal',
        icon: 'i-bx-bus',
        name: 'Arrival Report',
        desc: 'Buses that came into the terminal, from the entry logs: how each came in, per operator, per hour and per day',
    },
    {
        to: '/reports/incidents',
        color: 'rose',
        icon: 'i-bx-alert-circle',
        name: 'Incident Report',
        desc: 'Bus incident reports of a period by type, status and operator, with every report and its action taken',
    },
    {
        to: '/reports/apad',
        color: 'rose',
        icon: 'i-bx-alert-shield',
        name: 'APAD Report',
        desc: 'Check-ins (ticket collections) on trips APAD has not approved: at Lalaport, every trip not through Singapore. Also incidents marked Terminal Rule Violation',
    },
    {
        to: '/reports/ticket-overrides',
        color: 'amber',
        icon: 'i-bx-edit',
        name: 'Ticket Override Issuance',
        desc: 'Collections issued by override: operator, reference keyed in, trip no, who keyed it in and when the trip departed',
    },
    {
        to: '/reports/entry-ranking',
        color: 'yellow',
        icon: 'i-bx-trophy',
        name: 'Bus Entry Ranking',
        desc: 'Bus operators ranked by how many times their buses came in at the entry gate',
    },
    {
        to: '/reports/season-pass-tab',
        color: 'violet',
        icon: 'i-bx-badge-check',
        name: 'Season Pass Tab',
        desc: 'Season pass entries since 01/12/2026 at RM10 each: how much each operator owes (not deducted)',
    },
    {
        to: '/logs/entry-payments',
        color: 'cyan',
        icon: 'i-bx-credit-card',
        name: 'Bus Entry Payments',
        desc: 'Buses refused at the entry gate that paid at the terminal: card no, transaction date, operator, plate and amount',
    },
    {
        to: '/reports/bo-payout',
        color: 'purple',
        icon: 'i-bx-bus',
        name: 'Bus Operator Payout',
        desc: 'Per-operator daily trips & platform fees, ticket sales and payout summary, and every bus entry with its time',
    },
    {
        to: '/reports/credit-difference-daily',
        color: 'orange',
        icon: 'i-bx-git-compare',
        name: 'Credit Difference Daily',
        desc: 'Per day and operator: trips pushed vs platform entries, the difference, and the credit the entries took',
    },
    {
        to: '/reports/credit-deposits',
        color: 'teal',
        icon: 'i-bx-wallet-alt',
        name: 'Credit Deposits',
        desc: 'Every deposit into the operators\' credit: approved top-up requests, admin reloads and v2, per operator and source',
    },
    // Lalaport only, as v2.
    ...(slug.value === 'lalaport'
        ? [{
            to: '/reports/payment-advice',
            color: 'emerald',
            icon: 'i-bx-receipt',
            name: 'Payment Advice',
            desc: 'One operator at a time: every ticket sold per month, with commission, platform charges and the net amount to pay',
        }, {
            to: '/reports/lth-revenue',
            color: 'indigo',
            icon: 'i-bx-table',
            name: 'LTH Revenue',
            desc: 'Daily buses, pax, entry & platform fees and commission for Lalaport',
        }]
        : []),
])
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
                <span class="flex size-11 shrink-0 items-center justify-center rounded-lg" :class="tints[r.color] ?? 'bg-primary/10 text-primary'">
                    <!-- Boom gate (v2 reports index): Boxicons has none -->
                    <svg v-if="r.icon === 'barrier'" class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M1.5 21h10" />
                        <rect x="3" y="12" width="6.5" height="9" rx="1" />
                        <g transform="rotate(-22 6.25 12)">
                            <rect x="4.5" y="10.25" width="18" height="3.5" rx="1.75" />
                            <path d="M10.5 10.25h2.75v3.5H10.5zM16 10.25h2.75v3.5H16z" fill="currentColor" stroke="none" />
                        </g>
                        <circle cx="6.25" cy="12" r="1.2" fill="currentColor" stroke="none" />
                    </svg>
                    <UIcon v-else :name="r.icon" class="size-6" />
                </span>
                <span>
                    <span class="block font-medium text-highlighted">{{ r.name }}</span>
                    <span class="mt-1 block text-sm text-muted">{{ r.desc }}</span>
                </span>
            </NuxtLink>
        </div>
    </div>
</template>
