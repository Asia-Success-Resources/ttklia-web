<script setup lang="ts">
import type { CashSessionDetail } from '~/types/sale'

// ttklia-v2 admin/bus/sessions/summary.blade.php: the 80 mm SESSION SUMMARY slip, line for line. Shown on the Session
// page and, with `print`, teleported as #ss-print for window.print() (the print-only approach of BoardingPassPrint.vue).
const props = defineProps<{ session: CashSessionDetail; generatedAt: string; print?: boolean }>()

const rm = (sen: number | null | undefined) => `RM ${((sen ?? 0) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** Hidden by the API while a booking session is open. */
const sales = (sen: number | null | undefined) => (sen === null || sen === undefined ? 'After closing' : rm(sen))
const dmyHm = (iso: string | null) => {
    if (!iso) return '-'
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}
const s = computed(() => props.session)
const fixedBy = computed(() => s.value.closing_fixes?.at(-1) ?? null)
// v2: cash sales = current cash − opening cash; closing cash is 0.00 until the session is ended.
const cashSales = computed(() => (s.value.current_cash_sen ?? 0) - s.value.opening_float_sen)
const rows = computed(() => [
    [['Session ID', String(s.value.id)], ['Counter', s.value.counter_name ?? '-'], ['Staff', s.value.user_name ?? '-']],
    [['Started', dmyHm(s.value.opened_at)], ['Ended', dmyHm(s.value.closed_at)]],
    [['Bookings', String(s.value.total_bookings ?? 0)], ['Collections', String(s.value.total_collections ?? 0)], ['Codes Sold', String(s.value.total_codes ?? 0)]],
    [['Opening Cash', rm(s.value.opening_float_sen)], ['Cash Sales', rm(cashSales.value)], ['Card Sales', sales(s.value.card_sales_sen)],
        ['e-Wallet Sales', sales(s.value.ewallet_sales_sen)]],
])
// The closing form's figures, once the session is closed with them.
const settled = computed<[string, string][]>(() => {
    const x = s.value
    if (x.card_settled_sen === null || x.card_settled_sen === undefined) return []
    const difference = x.card_settled_sen + (x.ewallet_settled_sen ?? 0) - (x.card_system_sen ?? 0) - (x.ewallet_system_sen ?? 0)
    return [['Card Settlement', rm(x.card_settled_sen)], ['e-Wallet Merchant', rm(x.ewallet_settled_sen)], ['Settled - System', rm(difference)]]
})
</script>

<template>
    <!-- A real Teleport, off when not printing: `<component :is="'Teleport'">` never moved the slip to body, so the
         print rule hid it with the rest of the page and the closing print preview was blank. -->
    <Teleport to="body" :disabled="!props.print">
        <div :id="props.print ? 'ss-print' : undefined" class="ss-receipt">
            <div class="ss-center">
                <h2 class="ss-title">SESSION SUMMARY</h2>
                <p class="ss-small">Report Generated At<br>{{ props.generatedAt }}</p>
            </div>
            <template v-for="(group, g) in rows" :key="g">
                <div class="ss-rule" />
                <div v-for="[label, value] in group" :key="label" class="ss-row"><span>{{ label }}</span><span>{{ value }}</span></div>
            </template>
            <div class="ss-rule" />
            <div class="ss-row ss-total"><span>TOTAL SALES</span><span>{{ sales(s.total_sales_sen) }}</span></div>
            <div class="ss-rule" />
            <div class="ss-row ss-bold"><span>CURRENT CASH</span><span>{{ rm(s.current_cash_sen) }}</span></div>
            <div class="ss-row ss-bold"><span>CLOSING CASH</span><span>{{ rm(s.counted_sen) }}</span></div>
            <template v-if="settled.length">
                <div class="ss-rule" />
                <div v-for="[label, value] in settled" :key="label" class="ss-row"><span>{{ label }}</span><span>{{ value }}</span></div>
                <p v-if="s.closing_note" class="ss-small">{{ s.closing_note }}</p>
            </template>
            <p v-if="fixedBy" class="ss-small">Closing amount fixed by {{ fixedBy.name ?? '-' }}<br>{{ dmyHm(fixedBy.at) }}</p>
            <div class="ss-rule" />
            <div class="ss-center ss-small ss-end">*** END OF REPORT ***</div>
        </div>
    </Teleport>
</template>

<style>
.ss-receipt { width: 100%; max-width: 80mm; margin: 0 auto; font-family: 'Segoe UI', sans-serif; font-size: 14px; line-height: 1.4; color: #000; padding: 5mm; box-sizing: border-box; background: #fff; }
.ss-receipt .ss-center { text-align: center; }
.ss-receipt .ss-title { font-size: 18px; margin: 0 0 5px; font-weight: bold; }
.ss-receipt .ss-small { margin: 0; font-size: 12px; }
.ss-receipt .ss-rule { border-top: 1px dashed #000; margin: 10px 0; }
.ss-receipt .ss-row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 5px; }
.ss-receipt .ss-row > span:last-child { text-align: right; }
.ss-receipt .ss-bold { font-weight: bold; }
.ss-receipt .ss-total { font-weight: bold; font-size: 16px; }
.ss-receipt .ss-end { margin-top: 15px; }
#ss-print { display: none; }
@media print {
    @page { margin: 0; size: 80mm auto; }
    body:has(#ss-print) > *:not(#ss-print) { display: none !important; }
    body:has(#ss-print) { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    #ss-print { display: block !important; width: 80mm; max-width: 80mm; }
}
</style>
