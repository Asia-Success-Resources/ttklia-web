<script setup lang="ts">
// One breakdown of a fleet report, with a total row, as the bus reports' tables.
import { columnTotal, type FleetTable } from '~/utils/fleetReports'

// `open`: the rows opened (by index) to show the `detail` slot under them; without it rows do not open.
const props = defineProps<{ table: FleetTable; open?: Set<number> }>()
const emit = defineEmits<{ toggle: [row: number] }>()
const show = (v: number, money?: boolean) => (money ? (v / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v.toLocaleString('en-MY'))

const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap'
const tdL = 'border border-default px-3 py-2 text-left text-toned'
</script>

<template>
    <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-lg font-semibold text-highlighted">{{ props.table.title }}</h3>
            <slot name="actions" />
        </div>
        <p v-if="!props.table.rows.length" class="text-sm text-muted">Nothing in this period.</p>
        <div v-else :class="props.open ? 'overflow-x-auto' : 'max-h-[32rem] overflow-auto print:max-h-none'">
            <table class="min-w-full text-sm">
                <thead :class="props.open ? '' : 'sticky top-0'"><tr><th v-for="h in [...props.table.heads, ...props.table.columns.map((c) => c.label)]" :key="h" :class="th">{{ h }}</th></tr></thead>
                <tbody>
                    <template v-for="(r, i) in props.table.rows" :key="i">
                        <tr :class="props.open ? 'cursor-pointer hover:bg-elevated/50' : ''" @click="props.open && emit('toggle', i)">
                            <td v-for="(v, j) in r.cells" :key="j" :class="tdL">
                                <button v-if="props.open && !j" type="button" class="flex cursor-pointer items-center gap-1 whitespace-nowrap font-medium text-primary" :aria-expanded="props.open.has(i)" @click.stop="emit('toggle', i)">
                                    <UIcon :name="props.open.has(i) ? 'i-bx-chevron-down' : 'i-bx-chevron-right'" class="size-4 print:hidden" />{{ v || '—' }}
                                </button>
                                <template v-else>{{ v || '—' }}</template>
                            </td>
                            <td v-for="c in props.table.columns" :key="c.key" :class="td">{{ show(r.figures[c.key] ?? 0, c.money) }}</td>
                        </tr>
                        <tr v-if="props.open?.has(i)">
                            <td :colspan="props.table.heads.length + props.table.columns.length" class="border border-default bg-elevated/40 p-3"><slot name="detail" :row="i" /></td>
                        </tr>
                    </template>
                    <tr class="font-semibold">
                        <td :class="tdL" :colspan="props.table.heads.length">Total</td>
                        <td v-for="c in props.table.columns" :key="c.key" :class="td">{{ show(columnTotal(props.table, c.key), c.money) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
