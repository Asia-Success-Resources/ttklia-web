<script setup lang="ts" generic="T">
// A booking report's list, as ttklia-v2's: the figures in cards, then the bookings with the `columns` given
// and a total row. Fifty rows a page on screen; Excel has every row.
import { listTotal, type ListColumn } from '~/utils/fleetReports'

const props = defineProps<{ title: string; cards: { label: string; value: string }[]; columns: ListColumn<T>[]; rows: T[] }>()
const PAGE = 50
const page = ref(1)
watch(() => props.rows, () => { page.value = 1 })
const pageRows = computed(() => props.rows.slice((page.value - 1) * PAGE, page.value * PAGE))

const text = (c: ListColumn<T>, v: string | number | null) => (c.kind === 'sen'
    ? (Number(v ?? 0) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : c.kind === 'int' ? Number(v ?? 0).toLocaleString('en-MY') : v || '—')
const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const cell = (c: ListColumn<T>) => (c.kind ? 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap' : 'border border-default px-3 py-2 text-left text-toned')
</script>

<template>
    <div>
        <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
            <div v-for="c in props.cards" :key="c.label" class="rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
                <span class="text-xs text-muted">{{ c.label }}</span>
                <p class="mt-2 text-lg font-semibold tabular-nums text-highlighted">{{ c.value }}</p>
            </div>
        </div>
        <div class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
            <h3 class="mb-3 text-lg font-semibold text-highlighted">{{ props.title }} ({{ props.rows.length.toLocaleString('en-MY') }})</h3>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead><tr><th v-for="c in props.columns" :key="c.key" :class="th">{{ c.label }}</th></tr></thead>
                    <tbody>
                        <tr v-for="(r, i) in pageRows" :key="i"><td v-for="c in props.columns" :key="c.key" :class="cell(c)">{{ text(c, c.value(r)) }}</td></tr>
                        <tr v-if="!props.rows.length"><td :colspan="props.columns.length" class="px-4 py-8 text-center text-muted">Nothing in this period.</td></tr>
                        <tr v-else class="font-semibold">
                            <td v-for="(c, i) in props.columns" :key="c.key" :class="cell(c)">{{ c.kind ? text(c, listTotal(props.rows, c)) : i ? '' : 'Total' }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <UPagination v-if="props.rows.length > PAGE" v-model:page="page" :total="props.rows.length" :items-per-page="PAGE" class="mt-3 print:hidden" />
        </div>
    </div>
</template>
