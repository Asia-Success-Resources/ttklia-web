<script setup lang="ts">
// The Transportation Hub INCIDENT REPORT form (user, 19 Dec 2026, Research/INCIDENT REPORT.docx), filled from one
// incident report, for window.print(): the ttklia.com / Asia Success Resources header, the label-value table of the
// paper form, and an empty Signature box to sign by hand. Teleported as #ir-print (the approach of
// SessionSummaryReceipt.vue): mounted only while printing.
const props = defineProps<{
    incident: {
        reference: string; occurred_at: string; plate_no: string; company: string | null; driver_name: string | null; category_label: string
        location: string | null; description: string; reported_to: string | null; police_report_date: string | null; police_report_no: string | null
        reporter_name: string | null; reported_by_name: string | null; reporter_position: string | null; reporter_ic: string | null; reporter_phone: string | null
    }
}>()

const parts = computed(() => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(props.incident.occurred_at)).map((x) => [x.type, x.value])))
const i = computed(() => props.incident)
const date = computed(() => `${parts.value.weekday?.toUpperCase()} ${parts.value.day}/${parts.value.month}/${parts.value.year}`)
const time = computed(() => `${parts.value.hour}:${parts.value.minute}`)
const dmy = (ymd: string | null) => (ymd ? ymd.slice(0, 10).split('-').reverse().join('/') : '')
</script>

<template>
    <Teleport to="body">
        <div id="ir-print">
            <img src="/img/incident-report-logo.jpg" alt="ttklia.com — Asia Success Resources Sdn Bhd" class="ir-logo">
            <h1 class="ir-title">TRANSPORTATION HUB<br>INCIDENT REPORT</h1>
            <p class="ir-ref">{{ i.reference }}</p>
            <table class="ir-table">
                <tbody>
                    <tr><th>Date Of Incident</th><td colspan="2">{{ date }}</td></tr>
                    <tr><th>Time Of Incident</th><td colspan="2">{{ time }}</td></tr>
                    <tr><th>Location Of Incident</th><td colspan="2">{{ (i.location ?? '').toUpperCase() }}</td></tr>
                    <tr><th>Bus</th><td colspan="2">{{ i.plate_no }}{{ i.company ? ` · ${i.company}` : '' }}{{ i.driver_name ? ` · Driver: ${i.driver_name}` : '' }}</td></tr>
                    <tr><th>Type Of Incident</th><td colspan="2">{{ i.category_label }}</td></tr>
                    <tr><th colspan="3" class="ir-head">Details Of Incident</th></tr>
                    <tr><td colspan="3" class="ir-details">{{ i.description }}</td></tr>
                    <tr><th colspan="3" class="ir-head">Incident Report To</th></tr>
                    <tr><td colspan="3" class="ir-line">{{ i.reported_to ?? '' }}</td></tr>
                    <tr><th colspan="3" class="ir-head">Police Report Detail</th></tr>
                    <tr><th class="ir-sub">Date Report Made</th><th colspan="2" class="ir-sub">Report Number</th></tr>
                    <tr><td class="ir-line">{{ dmy(i.police_report_date) }}</td><td colspan="2" class="ir-line">{{ i.police_report_no ?? '' }}</td></tr>
                    <tr><th>Reported By</th><td colspan="2">{{ i.reporter_name ?? i.reported_by_name ?? '' }}</td></tr>
                    <tr><th>Position</th><td colspan="2">{{ i.reporter_position ?? '' }}</td></tr>
                    <tr><th>Ic Number</th><td colspan="2">{{ i.reporter_ic ?? '' }}</td></tr>
                    <tr><th>Phone Number</th><td colspan="2">{{ i.reporter_phone ?? '' }}</td></tr>
                    <tr><th>Signature</th><td colspan="2" class="ir-sign" /></tr>
                </tbody>
            </table>
        </div>
    </Teleport>
</template>

<style>
#ir-print { display: none; }
@media print {
    @page { size: A4 portrait; margin: 15mm; }
    body:has(#ir-print) > *:not(#ir-print) { display: none !important; }
    body:has(#ir-print) { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    #ir-print { display: block !important; font-family: Arial, sans-serif; font-size: 12pt; color: #000; }
    #ir-print .ir-logo { display: block; width: 70mm; margin: 0 auto 4mm; }
    #ir-print .ir-title { text-align: center; font-size: 15pt; font-weight: bold; margin: 0 0 1mm; line-height: 1.3; }
    #ir-print .ir-ref { text-align: center; font-size: 9pt; margin: 0 0 5mm; }
    #ir-print .ir-table { width: 100%; border-collapse: collapse; }
    #ir-print .ir-table th, #ir-print .ir-table td { border: 1px solid #000; padding: 2.5mm 3mm; text-align: left; vertical-align: top; }
    #ir-print .ir-table th { width: 32%; font-weight: bold; }
    #ir-print .ir-table .ir-head { width: auto; background: #e7e6e6 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #ir-print .ir-table .ir-sub { width: auto; }
    #ir-print .ir-details { height: 45mm; white-space: pre-line; }
    #ir-print .ir-line { height: 9mm; }
    #ir-print .ir-sign { height: 22mm; }
}
</style>
