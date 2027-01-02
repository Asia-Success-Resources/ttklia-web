<script setup lang="ts">
import type { CashSessionDetail } from '~/types/sale'

// The paper FORM CLOSING BUS (user, 26 Dec 2026), filled from a closed session, for window.print() on A4 landscape and
// signing by hand. Teleported as #cf-print and mounted only while printing. A named page, so the 80 mm slip's @page
// rule does not apply to it.
const props = defineProps<{ session: CashSessionDetail }>()
const s = computed(() => props.session)

const amount = (sen: number | null) => ((sen ?? 0) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const kl = (iso: string | null, opts: Intl.DateTimeFormatOptions) => (iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', ...opts }).format(new Date(iso)) : '')
const day = (iso: string | null) => kl(iso, { day: 'numeric', month: 'long', year: 'numeric' })
const time = (iso: string | null) => kl(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const date = computed(() => {
    const [from, to] = [day(s.value.opened_at), day(s.value.closed_at)]
    return from === to ? from : `${from} - ${to}`
})
/** The cashier's note, and who last corrected an amount after closing. */
const note = computed(() => {
    const f = s.value.closing_fixes?.at(-1)
    return [s.value.closing_note, f ? `Amount fixed by ${f.name ?? '-'}, ${kl(f.at, { day: '2-digit', month: '2-digit', year: 'numeric' })} ${time(f.at)}` : null].filter(Boolean).join('\n')
})
const totalA = computed(() => (s.value.card_system_sen ?? 0) + (s.value.ewallet_system_sen ?? 0))
const totalB = computed(() => (s.value.card_settled_sen ?? 0) + (s.value.ewallet_settled_sen ?? 0))
</script>

<template>
    <Teleport to="body">
        <div id="cf-print">
            <img src="/img/incident-report-logo.jpg" alt="ttklia.com — Asia Success Resources Sdn Bhd" class="cf-logo">
            <h1 class="cf-title">FORM CLOSING BUS</h1>
            <div class="cf-frame">
                <div class="cf-grid">
                    <span>Counter</span><span class="cf-line">: {{ s.counter_name }}</span><span>Date</span><span class="cf-line">: {{ date }}</span>
                    <span>Shift</span><span class="cf-line">: {{ time(s.opened_at) }} - {{ time(s.closed_at) }}</span><span>Session ID</span><span class="cf-line">: {{ s.id }}</span>
                    <span>Cashier Name</span><span class="cf-line">: {{ s.user_name }}</span><span /><span />
                    <span>Supervisor</span><span class="cf-line">: {{ s.supervisor_name }}</span><span /><span />
                </div>
                <div class="cf-grid cf-sums">
                    <b class="cf-col">A</b><span /><b class="cf-col">B</b><span />
                    <b>Sales Credit Card System</b><span class="cf-box">{{ amount(s.card_system_sen) }}</span><b>Sales Credit Card By Settlement</b><span class="cf-box">{{ amount(s.card_settled_sen) }}</span>
                    <b>Sales E-Wallet by System</b><span class="cf-box">{{ amount(s.ewallet_system_sen) }}</span><b>Sales E-Wallet by Merchant</b><span class="cf-box">{{ amount(s.ewallet_settled_sen) }}</span>
                    <b>Total</b><span class="cf-box">{{ amount(totalA) }}</span><b>Total</b><span class="cf-box">{{ amount(totalB) }}</span>
                    <b>Total B - A</b><span class="cf-box">{{ amount(totalB - totalA) }}</span><span class="cf-note">{{ note }}</span>
                </div>
                <div class="cf-signs">
                    <div>Cashier<div class="cf-sign" />Nama: {{ s.user_name }}</div>
                    <div>Supervisor<div class="cf-sign" />Nama: {{ s.supervisor_name }}</div>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<style>
#cf-print { display: none; }
@page closing-form { size: A4 landscape; margin: 10mm; }
@media print {
    body:has(#cf-print) > *:not(#cf-print) { display: none !important; }
    body:has(#cf-print) { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    #cf-print { display: block !important; page: closing-form; font-family: Arial, sans-serif; font-size: 11pt; color: #000; }
    #cf-print .cf-logo { display: block; width: 55mm; margin: 0 auto 3mm; }
    #cf-print .cf-title { text-align: center; font-size: 14pt; font-weight: bold; margin: 0 0 3mm; }
    #cf-print .cf-frame { border: 1px solid #000; padding: 5mm 7mm; }
    #cf-print .cf-grid { display: grid; grid-template-columns: 52mm 1fr 62mm 1fr; gap: 2.5mm 5mm; align-items: center; }
    #cf-print .cf-line { border-bottom: 1px dotted #000; }
    #cf-print .cf-sums { margin-top: 5mm; }
    #cf-print .cf-col { text-align: center; }
    #cf-print .cf-box { border: 1px solid #000; padding: 1.5mm 3mm; text-align: right; }
    #cf-print .cf-note { grid-column: span 2; white-space: pre-line; overflow-wrap: anywhere; font-size: 10pt; }
    #cf-print .cf-signs { display: grid; grid-template-columns: 1fr 1fr; gap: 40mm; margin-top: 6mm; }
    #cf-print .cf-sign { height: 14mm; border-bottom: 1px solid #000; margin-bottom: 1.5mm; }
}
</style>
