<script setup lang="ts">
// The Bus Operator Payout Report's bus entry table: every gate entry with its time, in v2's Bus Entry Logs columns.
import type { BusEntryRow } from '~/types/reports'

defineProps<{ title: string; entries: BusEntryRow[] }>()

const statusClass = (status: string) =>
    status === 'Success'
        ? 'bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-400'
        : 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-400'
const th = 'px-4 py-3 text-left font-medium text-gray-600 dark:text-gray-400 whitespace-nowrap'
const td = 'px-4 py-3 text-gray-800 dark:text-white/80 whitespace-nowrap'
</script>

<template>
    <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)">
        <h3 class="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">
            {{ title }}
            <span class="ml-2 text-xs font-normal text-gray-400">{{ entries.length.toLocaleString('en-MY') }} {{ entries.length === 1 ? 'entry' : 'entries' }}</span>
        </h3>
        <div class="overflow-x-auto">
            <table class="min-w-full text-sm">
                <thead>
                    <tr class="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/50">
                        <th :class="th">#</th>
                        <th :class="th">Entry Time</th>
                        <th :class="th">Plate Number</th>
                        <th :class="th">Input</th>
                        <th :class="th">Trip No</th>
                        <th :class="th">Trip Time</th>
                        <th :class="th">Express Type</th>
                        <th :class="th">Status</th>
                        <th :class="th">Message</th>
                        <th :class="th" class="text-right">Platform Charges (RM)</th>
                        <th :class="th">Payment Status</th>
                        <th :class="th">Gate</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(e, i) in entries" :key="e.id" class="border-b border-gray-100 dark:border-gray-800">
                        <td :class="td">{{ i + 1 }}</td>
                        <td :class="td" class="tabular-nums">{{ e.created_at }}</td>
                        <td :class="td" class="font-medium">{{ e.plate_number ?? '—' }}</td>
                        <td :class="td">{{ e.input ?? '—' }}</td>
                        <td :class="td">{{ e.trip_no ?? '—' }}</td>
                        <td :class="td">{{ e.trip_time ?? '—' }}</td>
                        <td :class="td">{{ e.express_type ?? 'N/A' }}</td>
                        <td :class="td">
                            <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="statusClass(e.status)">{{ e.status }}</span>
                        </td>
                        <td class="px-4 py-3 text-gray-700 dark:text-gray-300">{{ e.message }}</td>
                        <td :class="td" class="text-right tabular-nums">{{ e.platform_charges === null ? '—' : e.platform_charges.toFixed(2) }}</td>
                        <td :class="td" class="capitalize">{{ e.payment_status ?? '—' }}</td>
                        <td :class="td">{{ e.gate ?? '—' }}</td>
                    </tr>
                    <tr v-if="!entries.length">
                        <td colspan="12" class="px-4 py-6 text-center text-gray-400">No bus entries in this period.</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
