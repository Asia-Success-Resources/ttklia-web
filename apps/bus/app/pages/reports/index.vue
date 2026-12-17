<script setup lang="ts">
// Reports (ttklia-v2 admin/bus/reports index: a card per report). Permission: bus.reports.read (doc 27).
// TODO(api): v2's other bus reports (sales, QR, system provider…) come one by one.
useHead({ title: 'Reports' })

const { slug } = useWorkspace()
const reports = computed(() => [
    {
        to: '/reports/commissions',
        icon: 'i-bx-receipt',
        name: 'Full Complete Report',
        desc: 'Everything in one: sales per route, operator payout with or without the commercial charge, per-operator figures and the PnL',
    },
    {
        to: '/reports/bus-entry',
        icon: 'barrier',
        name: 'Bus Entry Report',
        desc: 'Bus entry logs of a period, per operator, status or day, with a count per status (v2 Bus Entry Report)',
    },
    {
        to: '/reports/apad',
        icon: 'i-bx-alert-shield',
        name: 'APAD Report',
        desc: 'Check-ins (ticket collections) on trips APAD has not approved: at Lalaport, every trip not through Singapore',
    },
    {
        to: '/reports/ticket-overrides',
        icon: 'i-bx-edit',
        name: 'Ticket Override Issuance',
        desc: 'Collections issued by override: operator, reference keyed in, trip no, who keyed it in and when the trip departed',
    },
    {
        to: '/reports/entry-ranking',
        icon: 'i-bx-trophy',
        name: 'Bus Entry Ranking',
        desc: 'Bus operators ranked by how many times their buses came in at the entry gate',
    },
    {
        to: '/reports/season-pass-tab',
        icon: 'i-bx-receipt',
        name: 'Season Pass Tab',
        desc: 'Season pass entries since 01/12/2026 at RM10 each: how much each operator owes (not deducted)',
    },
    {
        to: '/logs/entry-payments',
        icon: 'i-bx-credit-card',
        name: 'Bus Entry Payments',
        desc: 'Buses refused at the entry gate that paid at the terminal: card no, transaction date, operator, plate and amount',
    },
    {
        to: '/reports/bo-payout',
        icon: 'i-bx-bus',
        name: 'Bus Operator Payout',
        desc: 'Per-operator daily trips & platform fees, ticket sales and payout summary, and every bus entry with its time',
    },
    {
        to: '/reports/credit-difference-daily',
        icon: 'i-bx-git-compare',
        name: 'Credit Difference Daily',
        desc: 'Per day and operator: trips pushed vs platform entries, the difference, and the credit the entries took',
    },
    {
        to: '/reports/credit-deposits',
        icon: 'i-bx-wallet-alt',
        name: 'Credit Deposits',
        desc: 'Every deposit into the operators\' credit: approved top-up requests, admin reloads and v2, per operator and source',
    },
    // Lalaport only, as v2.
    ...(slug.value === 'lalaport'
        ? [{
            to: '/reports/lth-revenue',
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
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <NuxtLink
                v-for="r in reports"
                :key="r.to"
                :to="r.to"
                class="flex gap-4 rounded-xl border border-(--ops-border) bg-(--ops-card) p-5 transition hover:border-primary"
            >
                <span class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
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
