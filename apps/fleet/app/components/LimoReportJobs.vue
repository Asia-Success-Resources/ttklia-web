<script setup lang="ts">
// The trips of one day of the Limo report, under that day.
import { carsText, FLEET_OUTCOME, type LimoReportJob } from '~/utils/fleetReports'

const props = defineProps<{ jobs: LimoReportJob[] | undefined }>()
const { can } = useMe()
/** Driver pay comes only for those who may see it (fleet.reports_drivers.read). */
const showPay = computed(() => !!props.jobs?.some((j) => j.driver_pay_sen !== null))
const rm = (sen: number) => (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const tint: Record<string, string> = { completed: 'text-success', cancelled: 'text-error', cannot_provide: 'text-error', transferred: 'text-warning' }

const th = 'border border-accented bg-elevated px-2 py-1.5 text-left font-semibold text-highlighted'
const td = 'border border-default bg-(--ops-card) px-2 py-1.5 text-left text-toned'
const tdR = 'border border-default bg-(--ops-card) px-2 py-1.5 text-right tabular-nums text-toned whitespace-nowrap'
</script>

<template>
    <AppFetching v-if="!props.jobs" />
    <p v-else-if="!props.jobs.length" class="text-sm text-muted">No trips on this day.</p>
    <table v-else class="min-w-full text-xs">
        <thead><tr><th v-for="h in ['Pickup', 'Reference', 'Client', 'Guest', 'From', 'To', 'Pax', 'Plate', 'Driver', 'Result', 'SST (RM)', 'Total (RM)', 'Revenue (RM)', 'Cancellation (RM)', 'Third party (RM)', ...(showPay ? ['Driver payout (RM)'] : [])]" :key="h" :class="th">{{ h }}</th></tr></thead>
        <tbody>
            <tr v-for="j in props.jobs" :key="j.id">
                <td :class="td" class="tabular-nums">{{ j.time }}</td>
                <td :class="td" class="whitespace-nowrap">
                    <NuxtLink v-if="can('fleet.limo.read')" :to="`/limo/${j.uuid}`" class="text-primary hover:underline">{{ j.reference }}</NuxtLink>
                    <template v-else>{{ j.reference }}</template>
                </td>
                <td :class="td">{{ j.client ?? '—' }}</td>
                <td :class="td">{{ j.guest_name ?? '—' }}</td>
                <td :class="td">{{ j.from ?? '—' }}</td>
                <td :class="td">{{ j.to ?? '—' }}</td>
                <td :class="tdR">{{ j.pax }}</td>
                <td :class="td">{{ carsText(j, 'plate_no') || '—' }}</td>
                <td :class="td">{{ carsText(j, 'driver_name') || '—' }}</td>
                <td :class="[td, tint[j.outcome]]" :title="j.reason ?? undefined">{{ FLEET_OUTCOME[j.outcome] }}</td>
                <td :class="tdR">{{ rm(j.sst_sen) }}</td>
                <td :class="tdR">{{ rm(j.amount_sen) }}</td>
                <td :class="tdR">{{ rm(j.revenue_sen) }}</td>
                <td :class="tdR">{{ rm(j.cancellation_sen) }}</td>
                <td :class="tdR">{{ rm(j.third_party_sen) }}</td>
                <td v-if="showPay" :class="tdR">{{ rm(j.driver_pay_sen ?? 0) }}</td>
            </tr>
        </tbody>
    </table>
</template>
