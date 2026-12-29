<script setup lang="ts">
// The printed invoice of one limo booking (?booking={uuid}), for clients invoiced per booking: Teeko's Hire and Drive jobs
// (user, 29 Dec 2026). Print it, or save it as PDF, from the browser. GET /fleet/bookings/{uuid}/invoice.
// Permission: fleet.limo.read (doc 27).
definePageMeta({ layout: 'blank' })

interface InvoiceInfo {
    invoice: { invoice_no: string; issued_at: string; lines: { label: string; amount_sen: number }[]; total_sen: number } | null
    client: { name: string; ssm_no: string | null; tin: string | null; contact_email: string | null; contact_phone: string | null } | null
    booking: { reference: string; client_reference: string | null; guest_name: string | null; pickup_at: string; from_text: string; to_text: string | null; vehicle_class: string; vehicles_needed: number; hours: number | null }
}
const route = useRoute()
const api = useFleetApi()
const data = ref<InvoiceInfo | null>(null)
const error = ref('')
useHead({ title: () => data.value?.invoice?.invoice_no ?? 'Invoice' })
onMounted(async () => {
    try {
        data.value = (await api.get<{ data: InvoiceInfo }>(`/fleet/bookings/${String(route.query.booking ?? '')}/invoice`)).data
        if (!data.value.invoice) error.value = 'This booking has no invoice yet.'
    } catch (e) {
        error.value = fleetError(e, 'Unable to load the invoice.')
    }
})
const myt = (iso: string, time = false) => new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: '2-digit', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } as const : {}),
})
const printPage = () => window.print()
</script>

<template>
    <div class="min-h-screen bg-gray-100 py-6 text-black print:bg-white print:py-0">
        <div class="mx-auto mb-4 max-w-[800px] px-4 print:hidden"><UButton label="Print" icon="i-bx-printer" :disabled="!data?.invoice" @click="printPage" /></div>
        <p v-if="error" class="text-center text-sm text-red-600">{{ error }}</p>
        <div v-else-if="data?.invoice" class="mx-auto max-w-[800px] bg-white px-10 py-8 text-sm shadow print:max-w-none print:p-0 print:shadow-none">
            <div class="mb-8 flex items-start justify-between">
                <p class="text-lg font-bold">Global Marque Holidays Sdn Bhd</p>
                <div class="text-right">
                    <h1 class="text-2xl font-bold">INVOICE</h1>
                    <p>{{ data.invoice.invoice_no }}</p>
                    <p>{{ myt(data.invoice.issued_at) }}</p>
                </div>
            </div>
            <div class="mb-6 grid grid-cols-2 gap-6">
                <div>
                    <p class="text-xs uppercase text-gray-500">Bill to</p>
                    <p class="font-semibold">{{ data.client?.name }}</p>
                    <p v-if="data.client?.ssm_no">SSM: {{ data.client.ssm_no }}</p>
                    <p v-if="data.client?.tin">TIN: {{ data.client.tin }}</p>
                    <p>{{ [data.client?.contact_email, data.client?.contact_phone].filter(Boolean).join(' · ') }}</p>
                </div>
                <div>
                    <p class="text-xs uppercase text-gray-500">Booking</p>
                    <p>{{ [data.booking.reference, data.booking.client_reference].filter(Boolean).join(' · ') }}</p>
                    <p>{{ myt(data.booking.pickup_at, true) }}</p>
                    <p>{{ data.booking.from_text }}{{ data.booking.to_text ? ` → ${data.booking.to_text}` : '' }}</p>
                    <p>{{ data.booking.vehicle_class }}{{ data.booking.vehicles_needed > 1 ? ` × ${data.booking.vehicles_needed}` : '' }}{{ data.booking.hours ? ` · ${data.booking.hours} hours` : '' }}</p>
                    <p v-if="data.booking.guest_name">Guest: {{ data.booking.guest_name }}</p>
                </div>
            </div>
            <table class="w-full">
                <thead class="border-b border-black text-left"><tr><th class="py-2">Description</th><th class="text-right">Amount</th></tr></thead>
                <tbody>
                    <tr v-for="l in data.invoice.lines" :key="l.label" class="border-b border-gray-200"><td class="py-2">{{ l.label }}</td><td class="text-right">{{ formatSen(l.amount_sen) }}</td></tr>
                    <tr class="font-bold"><td class="py-3">Total</td><td class="text-right">{{ formatSen(data.invoice.total_sen) }}</td></tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
