<script setup lang="ts">
// Prints one form as on paper (?id={uuid}&form=collection|return|do), on one A4 page. Signature lines stay empty when the
// form was not signed on screen. GET /fleet/handovers/{uuid}. Permission: fleet.drivers_today.read.
definePageMeta({ layout: 'blank' })
const route = useRoute()
const api = useFleetApi()
const data = ref<Handover | null>(null)
const error = ref('')
const form = computed(() => (['return', 'do'].includes(String(route.query.form)) ? String(route.query.form) : 'collection') as 'collection' | 'return' | 'do')
const report = computed(() => (form.value === 'return' ? data.value?.return_report : data.value?.collection) ?? null)
const at = computed(() => (form.value === 'return' ? data.value?.returned_at : data.value?.collected_at) ?? null)
const items = computed(() => (form.value === 'return' ? RETURN_ITEMS : COLLECTION_ITEMS))
const order = computed(() => data.value?.delivery_order ?? { checks: [] })
const line = (key: string) => (order.value[key] as string | null | undefined) ?? ''
useHead({ title: () => (data.value ? `${form.value === 'do' ? data.value.do_no : data.value.vehicle.plate_no} ${form.value === 'do' ? 'Delivery order' : form.value === 'return' ? 'Return report' : 'Collection report'}` : 'Print') })
onMounted(async () => {
    try {
        data.value = (await api.get<{ data: Handover }>(`/fleet/handovers/${String(route.query.id ?? '')}`)).data
        if (form.value !== 'collection' && !data.value.returned_at) error.value = 'This vehicle has not been returned yet.'
    } catch (e) {
        error.value = fleetError(e, 'Unable to load the form.')
    }
})
const van = computed(() => form.value !== 'do' && report.value?.form === 'van')
const time = (iso: string | null | undefined) => (iso ? formatTime(iso, { seconds: false }) : '')
const printPage = () => window.print()
</script>

<template>
    <div class="min-h-screen bg-gray-100 py-6 text-black print:bg-white print:py-0">
        <div class="mx-auto mb-4 max-w-[800px] px-4 print:hidden"><UButton label="Print" icon="i-bx-printer" :disabled="!data || !!error" @click="printPage" /></div>
        <p v-if="error" class="text-center text-sm text-red-600">{{ error }}</p>

        <article v-else-if="data" class="mx-auto max-w-[800px] bg-white px-10 py-8 text-[13px] leading-snug shadow print:max-w-none print:p-px print:shadow-none" :class="form === 'do' ? 'order' : ''">
            <!-- The delivery order as `global marque-do.pdf`: title and number on top, the GM seal behind the page. -->
            <template v-if="form === 'do'">
                <img src="/img/logo.png" alt="" class="seal">
                <div class="mb-2 grid grid-cols-3 items-end">
                    <h1 class="col-start-2 text-center text-base font-bold underline">DELIVERY ORDER</h1>
                    <p class="whitespace-nowrap text-right text-base font-bold">D/O No: <span class="text-red-600">{{ data.do_no }}</span></p>
                </div>
            </template>
            <header class="mb-4 flex items-center gap-5">
                <img src="/img/logo.png" alt="" class="size-20 object-contain">
                <div class="flex-1">
                    <p class="text-lg font-bold">{{ form === 'do' || van ? 'GLOBAL MARQUE AUTO SDN BHD' : 'GLOBAL MARQUE HOLIDAYS SDN BHD' }} <span class="text-[10px] font-normal">(609934-X)</span></p>
                    <p class="text-[11px] italic">Company with SPAD License for Hire and Drive Commercial Vehicle{{ form === 'do' || van ? ' / Imported Car Dealer' : '' }}</p>
                    <p class="text-[11px]">No. 10-G &amp; 10-2, Street Wing, Sunsuria Avenue, Persiaran Mahogany, Kota Damansara PJU 5, 47810 Petaling Jaya, Selangor, Malaysia</p>
                    <p class="text-[11px]">Tel: +603-6142 2036 · Fax: +603-6142 2568 · info@globalmarqueauto.com · www.gma.my</p>
                </div>
            </header>

            <HandoverVanSheet v-if="van && report" :report="report" :at="at" :plate="data.vehicle.plate_no" :model="data.vehicle.model" :kind="form === 'return' ? 'return' : 'collection'" :before="form === 'return' ? data.collection.marks : undefined" />

            <template v-else-if="form !== 'do' && report">
                <h1 class="mb-2 text-center text-base font-bold">{{ form === 'return' ? 'VEHICLE RETURN REPORT' : 'VEHICLE COLLECTION REPORT' }}</h1>
                <table class="boxed mb-3 w-full">
                    <tbody>
                        <tr><td><b>Vehicle Reg. No:</b> {{ data.vehicle.plate_no }}</td><td><b>Vehicle Model:</b> {{ data.vehicle.model }}</td></tr>
                        <tr><td><b>Mileage:</b> {{ report.mileage ?? '' }}</td><td><b>Location of {{ form === 'return' ? 'Return' : 'Collection' }}:</b> {{ report.location }}</td></tr>
                        <tr><td><b>Date of {{ form === 'return' ? 'Return' : 'Collection' }}:</b> {{ formatDate(at) }}</td><td><b>Time of {{ form === 'return' ? 'Return' : 'Collection' }}:</b> {{ time(at) }}</td></tr>
                        <tr v-if="form === 'collection'"><td colspan="2"><b>Purpose of Collection:</b> {{ report.purpose }}</td></tr>
                    </tbody>
                </table>
                <HandoverDrawing :model-value="report.marks" :before="form === 'return' ? data.collection.marks : undefined" />
                <p v-if="form === 'return' && data.collection.marks.length" class="text-[11px] text-gray-600">Grey: already there at collection.</p>

                <div class="mt-4 flex gap-6">
                    <div class="w-36 shrink-0 text-center">
                        <p class="text-[11px] font-semibold">FUEL TANK LEVEL</p>
                        <svg viewBox="0 0 120 40" class="w-full">
                            <path d="M10 26 V10 H110 V26 M60 10 V20" fill="none" stroke="black" />
                            <path v-if="report.fuel !== null" :d="`M${10 + report.fuel * 12.5} 2 V30`" stroke="#1d4ed8" stroke-width="3" />
                            <text x="10" y="38" font-size="10" text-anchor="middle">E</text><text x="60" y="38" font-size="10" text-anchor="middle">½</text><text x="110" y="38" font-size="10" text-anchor="middle">F</text>
                        </svg>
                    </div>
                    <div class="flex flex-1 items-start text-[11px]">
                        <table v-for="(col, c) in items" :key="c" class="boxed flex-1">
                            <tbody><tr v-for="[key, label] in col" :key="key"><td>{{ label }}</td><td class="w-8 text-center font-semibold">{{ report.items[key] ? 'Y' : 'N' }}</td></tr></tbody>
                        </table>
                    </div>
                </div>

                <div class="mt-6 grid grid-cols-2 gap-12">
                    <div>
                        <div class="sign"><img v-if="report.staff_signature" :src="report.staff_signature" alt=""></div>
                        <p><b>Signature</b> <i>for</i> <b>Global Marque Holidays Sdn Bhd</b></p>
                        <p>Name : {{ report.staff_name }}</p>
                        <p>Date : {{ formatDate(at) }}</p>
                    </div>
                    <div>
                        <div class="sign"><img v-if="report.person_signature" :src="report.person_signature" alt=""></div>
                        <p><b>Signature of {{ form === 'return' ? 'Leasing' : 'Lessee' }}</b></p>
                        <p>Name : {{ report.person_name }}</p>
                        <p>NRIC no. : {{ report.person_ic }}</p>
                        <p>Date : {{ formatDate(at) }}</p>
                    </div>
                </div>
                <p class="mt-4 border-t border-black pt-1"><b><i>Remarks:</i></b> {{ report.remarks }}</p>
            </template>

            <template v-else-if="form === 'do'">
                <div class="grid grid-cols-2 gap-x-10 gap-y-1">
                    <p class="fill"><b>To :</b><span>{{ line('to') }}</span></p><p class="fill">DATE :<span>{{ formatDate(data.collected_at) }}</span></p>
                    <p class="fill"><span /></p><p class="fill">TIME :<span>{{ time(data.collected_at) }}</span></p>
                    <p>Details of Vehicles Ordered :</p><p class="fill">VEHICLE NO :<span>{{ data.vehicle.plate_no }}</span></p>
                </div>
                <div class="my-3 flex justify-between border-t-2 border-black pt-3">
                    <p v-for="t in DO_TYPES" :key="t.value" class="flex items-center gap-2 uppercase">{{ t.label }} <span class="tick">{{ order.type === t.value ? '✓' : '' }}</span></p>
                </div>
                <div class="grid grid-cols-2 gap-x-10 gap-y-1">
                    <p class="fill">MODEL :<span>{{ line('model') }}</span></p><p class="fill">COLOR :<span>{{ line('colour') }}</span></p>
                    <p class="fill">CHASSIS NO. :<span>{{ line('chassis_no') }}</span></p><p class="fill">ENGINE NO. :<span>{{ line('engine_no') }}</span></p>
                    <p class="fill">REGN. NO. :<span>{{ data.vehicle.plate_no }}</span></p><p class="fill">YEAR MANUFACTURER :<span>{{ line('year') }}</span></p>
                </div>
                <div class="my-3 grid grid-cols-2 gap-x-10">
                    <div v-for="(col, c) in DO_CHECKS" :key="c" class="space-y-1">
                        <p v-for="[key, label] in col" :key="key" class="flex items-center justify-between">{{ label }} <span class="tick">{{ order.checks.includes(key) ? '✓' : '' }}</span></p>
                    </div>
                </div>
                <div class="grid grid-cols-2 gap-x-10 gap-y-1">
                    <p class="fill">Smart Tag No :<span>{{ line('smart_tag_no') }}</span></p><p class="fill">Other :<span>{{ line('other') }}</span></p>
                    <p class="fill">Touch N Go Card No :<span>{{ line('tng_card_no') }}</span></p><p class="fill">Petrol Card No. :<span>{{ line('petrol_card_no') }}</span></p>
                    <p class="fill">Card Balance :<span>{{ line('card_balance') }}</span></p><p />
                    <p class="fill col-span-2">Remarks :<span>{{ line('remarks') }}</span></p>
                </div>
                <div class="mt-4 w-64">
                    <div class="sign"><img v-if="data.collection.staff_signature" :src="data.collection.staff_signature" alt=""></div>
                    <p><i>for</i> <b>Global Marque Auto Sdn Bhd</b></p>
                </div>
                <div class="mt-3 border-2 border-black p-3">
                    <p class="mb-2 text-center font-bold">I hereby acknowledge received the following vehicle and the relevant accessories in good order.</p>
                    <div class="grid grid-cols-2 gap-x-10 gap-y-1">
                        <p class="fill">Name :<span>{{ data.collection.person_name }}</span></p><p class="fill">I/C No :<span>{{ data.collection.person_ic }}</span></p>
                        <p class="fill">Date :<span>{{ formatDate(data.collected_at) }}</span></p><p class="fill">Position :<span>{{ line('position') }}</span></p>
                        <p class="fill">Time :<span>{{ time(data.collected_at) }}</span></p>
                        <p class="fill">Signed :<span><img v-if="data.collection.person_signature" :src="data.collection.person_signature" alt="" class="-mt-6 h-10"></span></p>
                        <p /><p>Company's Chop :</p>
                    </div>
                </div>
                <div v-if="data.return_report" class="mt-4 border-t border-black pt-2">
                    <h2 class="text-center text-base font-bold underline">Vehicle Return Form</h2>
                    <div class="mt-2 grid grid-cols-2 gap-10">
                        <div>
                            <p class="font-bold">Chauffeur Driver &amp; Car Rental Only</p>
                            <p>Name : {{ data.return_report.person_name }}</p>
                            <p>I/C No : {{ data.return_report.person_ic }}</p>
                            <p>Date Returned : {{ formatDate(data.returned_at) }}</p>
                            <p>Time Returned : {{ time(data.returned_at) }}</p>
                            <p class="mt-1 text-[11px]">I/We shall be responsible for vehicle including all the stuff that I took and agreed to pay compensation if there is any lost / damaged items</p>
                            <div class="sign"><img v-if="data.return_report.person_signature" :src="data.return_report.person_signature" alt=""></div>
                            <p class="font-bold">Signature</p>
                        </div>
                        <div class="flex flex-col border border-black">
                            <div class="flex flex-1 items-center justify-center border-b border-black"><img v-if="data.return_report.staff_signature" :src="data.return_report.staff_signature" alt="" class="h-16"></div>
                            <div class="p-2"><p>Name : {{ data.return_report.staff_name }}</p><p>Date : {{ formatDate(data.returned_at) }}</p></div>
                        </div>
                    </div>
                </div>
            </template>
        </article>
    </div>
</template>

<style scoped>
@page { size: A4; margin: 10mm; }
.boxed td { border: 1px solid #000; padding: 2px 6px; }
/* Watermark: printed even when the browser leaves out backgrounds, as it is an image and not a background. */
.order { position: relative; }
.order > :not(.seal) { position: relative; }
.seal { position: absolute; left: 50%; top: 33%; width: 400px; transform: translate(-50%, -25%); opacity: 0.14; }
.fill { display: flex; gap: 6px; align-items: flex-end; min-height: 20px; }
.fill > span { flex: 1; border-bottom: 1px solid #000; min-height: 18px; }
.tick { display: inline-flex; width: 24px; height: 18px; border: 1px solid #000; align-items: center; justify-content: center; font-weight: 700; }
.sign { height: 56px; border-bottom: 1px solid #000; margin-bottom: 4px; display: flex; align-items: flex-end; }
.sign img { height: 54px; }
/* The delivery order is longer than the reports: a little smaller, so it stays on one page. */
@media print { .order { zoom: 0.88; } }
</style>
