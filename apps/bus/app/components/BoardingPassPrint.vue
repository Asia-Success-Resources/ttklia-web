<script setup lang="ts">
import type { PrintedTicket } from '~/composables/useBoardingPassPrint'

// The boarding passes in the kiosk's layout (user, 3 Dec 2026: "v3 system will use the kiosk style layout"): the TBS
// boarding pass the kiosk agent prints, drawn by utils/boardingPass.ts (a port of hardware-config/ticket-print).
// `preview` shows the given tickets inside the page upright, as they come out of the printer (the booking page's
// right column; user, 3 Dec 2026: vertical, not horizontal). Without it the component is the print-only area that
// useBoardingPassPrint() fills: each pass turned a quarter, 72 mm wide on the 80 mm roll (the printer's printable
// width), one per page.
const props = defineProps<{ tickets?: PrintedTicket[]; preview?: boolean }>()

const { images } = useBoardingPassPrint()
const previews = ref<string[]>([])

watch(
    () => (props.preview ? props.tickets : null),
    async (tickets) => {
        previews.value = tickets?.length ? await boardingPassImages(tickets) : []
    },
    { immediate: true, deep: true },
)
</script>

<template>
    <div v-if="preview" class="space-y-4">
        <template v-if="previews.length">
            <img v-for="(src, i) in previews" :key="i" :src="src" alt="Boarding pass" class="bp-preview">
        </template>
        <USkeleton v-else-if="tickets?.length" class="mx-auto aspect-[222/577] w-full max-w-72" />
    </div>
    <Teleport v-else to="body">
        <div id="bp-print">
            <img v-for="(src, i) in images" :key="i" :src="src" alt="" class="bp-page">
        </div>
    </Teleport>
</template>

<style>
.bp-preview { display: block; width: 100%; max-width: 18rem; height: auto; margin: 0 auto; background: #fff; border-radius: 4px; box-shadow: 0 1px 2px rgb(0 0 0 / 0.15); }

#bp-print { display: none; }
@media print {
    @page { margin: 0; size: 80mm auto; }
    body:has(#bp-print) > *:not(#bp-print) { display: none !important; }
    body:has(#bp-print) { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    #bp-print { display: block !important; width: 80mm; }
    /* 576 dots = 72 mm, centred on the 80 mm roll as the printer centres its printable width. */
    /* pixelated: no new greys when the browser fits the dots to the printer. */
    #bp-print .bp-page { image-rendering: pixelated; display: block; width: 72mm; height: auto; margin: 0 4mm; break-after: page; page-break-after: always; }
    #bp-print .bp-page:last-child { break-after: auto; page-break-after: auto; }
}
</style>
