<script setup lang="ts">
import type { CostSection } from '~/types/reports'
import { costColumns } from '~/utils/commissionWorkbook'

// Full Complete Report: every amount split into the operator's share, commission, terminal fee, QR fee and SST
// (CommissionReportController::costs), one table per section: channel, payment, counter / kiosk, session, day…
const props = defineProps<{ sections: CostSection[]; commercial: boolean }>()
const cols = computed(() => costColumns(props.commercial))
const show = (v: number, key: string) => (key === 'pax' ? v.toLocaleString('en-MY') : (v / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const sum = (s: CostSection, key: (typeof cols.value)[number]['key']) => s.rows.reduce((a, r) => a + r[key], 0)
const sumExtra = (s: CostSection, i: number) => s.rows.reduce((a, r) => a + (r.extra[i] ?? 0), 0)

const th = 'border border-accented bg-elevated px-3 py-2 text-center font-bold text-highlighted'
const td = 'border border-default px-3 py-2 text-right tabular-nums text-toned whitespace-nowrap'
const tdL = 'border border-default px-3 py-2 text-left text-toned whitespace-nowrap'
const tdTotal = 'border border-default px-3 py-2 text-right tabular-nums font-semibold text-highlighted whitespace-nowrap'
</script>

<template>
    <div>
        <div v-for="(s, i) in props.sections" :key="s.key" class="mb-6 rounded-xl border border-(--ops-border) bg-(--ops-card) p-4">
            <h3 class="mb-3 text-lg font-semibold text-highlighted">{{ s.title }}</h3>
            <p v-if="i === 0" class="mb-3 text-sm text-muted">
                Amount = Operator Share + Commission{{ props.commercial ? ' + Commercial Charge' : '' }} + Terminal Fee + QR Fee + SST. TTKLIA Total is what TTKLIA keeps: everything except the Operator Share and SST.
                A collection is one payment that holds both the terminal fee and the QR fee.
            </p>
            <p v-if="s.key === 'session'" class="mb-3 text-sm text-muted">
                Counter sales in this period. The last five columns are the session's closing form, for the whole session; empty when it was closed without one.
            </p>
            <p v-if="!s.rows.length" class="text-sm text-muted">No sales in this period.</p>
            <div v-else class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr>
                            <th v-for="h in s.heads" :key="h" :class="th">{{ h }}</th>
                            <th v-for="c in cols" :key="c.key" :class="th">{{ c.key === 'pax' ? c.label : `${c.label} (RM)` }}</th>
                            <th v-for="h in s.extra_heads" :key="h" :class="th">{{ h }} (RM)</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="r in s.rows" :key="r.labels.join('|')">
                            <td v-for="(l, j) in r.labels" :key="j" :class="tdL">{{ l }}</td>
                            <td v-for="c in cols" :key="c.key" :class="[td, c.key === 'ttklia_sen' ? 'font-medium text-highlighted' : '']">{{ show(r[c.key], c.key) }}</td>
                            <td v-for="(v, j) in r.extra" :key="j" :class="td">{{ v === null ? '' : show(v, 'sen') }}</td>
                        </tr>
                    </tbody>
                    <tfoot>
                        <tr>
                            <td :class="tdTotal" class="!text-left" :colspan="s.heads.length">Total</td>
                            <td v-for="c in cols" :key="c.key" :class="tdTotal">{{ show(sum(s, c.key), c.key) }}</td>
                            <td v-for="(h, j) in s.extra_heads" :key="h" :class="tdTotal">{{ show(sumExtra(s, j), 'sen') }}</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    </div>
</template>
