<script setup lang="ts">
// The Bus Operator Payout Report's bus entry table: every gate entry with its time, in the columns of ttklia-v2's
// Bus Entry Report (admin/bus/reports/bus-entry, Lalaport layout); Created At is the entry's time.
import type { BusEntryRow } from '~/types/reports'

defineProps<{ title: string; entries: BusEntryRow[] }>()

const statusClass = (status: string) =>
    status === 'Success'
        ? 'bg-success/10 text-success'
        : 'bg-error/10 text-error'
const th = 'border border-accented px-4 py-3 text-left font-bold text-highlighted whitespace-nowrap'
const td = 'px-4 py-3 text-highlighted whitespace-nowrap'
</script>

<template>
    <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card)">
        <h3 class="border-b border-default px-4 py-3 text-sm font-semibold text-highlighted">
            {{ title }}
            <span class="ml-2 text-xs font-normal text-dimmed">{{ entries.length.toLocaleString('en-MY') }} {{ entries.length === 1 ? 'entry' : 'entries' }}</span>
        </h3>
        <div class="overflow-x-auto">
            <table class="min-w-full text-sm">
                <thead>
                    <tr class="border-b border-default bg-elevated">
                        <th :class="th">#</th>
                        <th :class="th">Input</th>
                        <th :class="th">Plate Number</th>
                        <th :class="th">Company</th>
                        <th :class="th">Status</th>
                        <th :class="th">Message</th>
                        <th :class="th">Trip Time</th>
                        <th :class="th">Express Type</th>
                        <th :class="th" class="text-right">Platform Charges</th>
                        <th :class="th">Payment Status</th>
                        <th :class="th">Created At</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(e, i) in entries" :key="e.id" class="border-b border-default">
                        <td :class="td">{{ i + 1 }}</td>
                        <td :class="td">{{ e.input ?? '' }}</td>
                        <td :class="td" class="font-medium">{{ e.plate_number ?? e.input ?? '' }}</td>
                        <td :class="td">{{ e.company_name ?? '' }}</td>
                        <td :class="td">
                            <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="statusClass(e.status)">{{ e.status }}</span>
                        </td>
                        <td class="px-4 py-3 text-toned">{{ e.message }}</td>
                        <td :class="td">{{ e.trip_time ?? '' }}</td>
                        <td :class="td">{{ e.express_type ?? '' }}</td>
                        <td :class="td" class="text-right tabular-nums">{{ e.platform_charges ?? '' }}</td>
                        <td :class="td">{{ e.payment_status ?? '' }}</td>
                        <td :class="td" class="tabular-nums">{{ e.created_at }}</td>
                    </tr>
                    <tr v-if="!entries.length">
                        <td colspan="11" class="px-4 py-6 text-center text-dimmed">No bus entries in this period.</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
