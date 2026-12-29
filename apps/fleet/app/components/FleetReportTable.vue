<script setup lang="ts">
// One breakdown of a fleet report, with a total row, as the bus reports' tables.
import { columnTotal, type FleetTable } from '~/utils/fleetReports'

const props = defineProps<{ table: FleetTable }>()
const show = (v: number, money?: boolean) => (money ? (v / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v.toLocaleString('en-MY'))

const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap'
const tdL = 'border border-default px-3 py-2 text-left text-toned'
</script>

<template>
    <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
        <h3 class="mb-3 text-lg font-semibold text-highlighted">{{ props.table.title }}</h3>
        <p v-if="!props.table.rows.length" class="text-sm text-muted">Nothing in this period.</p>
        <div v-else class="max-h-[32rem] overflow-auto print:max-h-none">
            <table class="min-w-full text-sm">
                <thead class="sticky top-0"><tr><th v-for="h in [...props.table.heads, ...props.table.columns.map((c) => c.label)]" :key="h" :class="th">{{ h }}</th></tr></thead>
                <tbody>
                    <tr v-for="(r, i) in props.table.rows" :key="i">
                        <td v-for="(v, j) in r.cells" :key="j" :class="tdL">{{ v || '—' }}</td>
                        <td v-for="c in props.table.columns" :key="c.key" :class="td">{{ show(r.figures[c.key] ?? 0, c.money) }}</td>
                    </tr>
                    <tr class="font-semibold">
                        <td :class="tdL" :colspan="props.table.heads.length">Total</td>
                        <td v-for="c in props.table.columns" :key="c.key" :class="td">{{ show(columnTotal(props.table, c.key), c.money) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
