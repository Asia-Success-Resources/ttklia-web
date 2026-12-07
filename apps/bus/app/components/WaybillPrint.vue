<script setup lang="ts">
// A trip's waybill on 80 mm paper, laid out as ttklia-v2's admin/bus/trips/receipt.blade.php: terminal, date,
// departure, platform, operator, trip no, plate, driver, total pax, then every paid seat with its booking code, the
// passenger's own destination and ticket type ([B] = boarded). One waybill covers every leg of the bus, so there is
// no single destination at the top: each seat says where its passenger gets off. Filled from POST …/bus/trips/{uuid}/waybill and printed with window.print().
// Hidden on screen; shares the print-only approach of BoardingPassPrint.vue (#bp-print).
export interface Waybill {
    terminal_name: string
    date: string
    time: string
    platform: string
    operator: string
    trip_no: string
    plate_no: string
    driver: string
    total_pax: number
    seats: { seat_no: string; code: string; zone: string; ticket_type: string; boarded: boolean }[]
    printed_by: string | null
    printed_at: string
}

// `inline`: shown in place on the page (the trip page's preview, as v2), not the print-only copy.
defineProps<{ waybill: Waybill | null; inline?: boolean }>()
</script>

<template>
    <Teleport to="body" :disabled="inline">
        <div v-if="waybill" :id="inline ? undefined : 'wb-print'">
            <div class="wb">
                <div class="wb-center">
                    <img src="/img/logo.png" alt="" class="wb-logo">
                    <h2 class="wb-title">WAYBILL</h2>
                    <p class="wb-strong">{{ waybill.terminal_name }}</p>
                    <p class="wb-strong wb-mt">Date: {{ waybill.date }}</p>
                </div>
                <div class="wb-rule" />
                <div class="wb-row"><span>Departure Time</span><span>{{ waybill.time }}</span></div>
                <div class="wb-row"><span>Platform / Gate</span><span>{{ waybill.platform }}</span></div>
                <div class="wb-row"><span>Operator</span><span>{{ waybill.operator }}</span></div>
                <div class="wb-row"><span>Trip No</span><span>{{ waybill.trip_no }}</span></div>
                <div class="wb-row"><span>Bus Plate No</span><span>{{ waybill.plate_no }}</span></div>
                <div class="wb-row"><span>Driver</span><span>{{ waybill.driver }}</span></div>
                <div class="wb-row"><span>Total Pax</span><span class="wb-b">{{ waybill.total_pax }}</span></div>
                <div class="wb-rule" />
                <div class="wb-center wb-b">SEAT TICKETS</div>
                <div class="wb-rule" />
                <div v-for="(s, i) in waybill.seats" :key="i" class="wb-seat">
                    <div class="wb-seat-no">{{ s.seat_no }}</div>
                    <div class="wb-seat-body">
                        <div>{{ s.code }}<span v-if="s.boarded" class="wb-flag">[B]</span></div>
                        <div class="wb-small"><span class="wb-b">{{ s.zone }}</span> ({{ s.ticket_type }})</div>
                    </div>
                </div>
                <div class="wb-rule" />
                <div v-if="waybill.printed_by" class="wb-row"><span>Printed By</span><span>{{ waybill.printed_by }}</span></div>
                <div class="wb-row"><span>Printed At</span><span>{{ waybill.printed_at }}</span></div>
                <div class="wb-rule" />
            </div>
        </div>
    </Teleport>
</template>

<style>
.wb {
    width: 100%;
    max-width: 80mm;
    margin: 0 auto;
    padding: 5mm;
    box-sizing: border-box;
    background: #fff;
    color: #000;
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.4;
}
.wb-center { text-align: center; }
.wb-logo { display: block; height: 25px; max-width: 60%; margin: 0 auto; object-fit: contain; }
.wb-title { margin: 10px 0 3px; font-size: 16px; font-weight: 700; }
.wb-strong { margin: 0; font-size: 14px; font-weight: 700; }
.wb-mt { margin-top: 8px; }
.wb-rule { border-top: 1px dashed #000; margin: 10px 0; }
.wb-row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 5px; }
.wb-row > span:last-child { text-align: right; }
.wb-b { font-weight: 700; }
.wb-seat { display: flex; margin-bottom: 8px; }
.wb-seat-no { width: 30px; font-weight: 700; }
.wb-seat-body { flex: 1; }
.wb-flag { float: right; font-weight: 700; }
.wb-small { font-size: 11px; }

#wb-print { display: none; }
@media print {
    @page { margin: 0; size: 80mm auto; }
    body:has(#wb-print) > *:not(#wb-print) { display: none !important; }
    body:has(#wb-print) { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    #wb-print { display: block !important; width: 80mm; }
}
</style>
