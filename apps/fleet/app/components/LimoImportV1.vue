<script setup lang="ts">
import { readXlsx } from '~/utils/xlsxRead'
import { LIMO_V1_COLUMNS, parseLimoV1, type LimoV1File } from '~/utils/limoV1'
import type { LimoImportFile } from '~/utils/limoImport'

// Import the v1 system's booking export (Reports, bookings.xlsx; user, 29 Dec 2026) into limo bookings, with v1's own
// charges. Only this format: the daily trip sheet has its own (LimoImportSheet.vue).
const v1 = ref<LimoV1File | null>(null)
async function read(file: File): Promise<LimoImportFile> {
    v1.value = null
    v1.value = parseLimoV1(await readXlsx(file, () => true, LIMO_V1_COLUMNS))
    if (!v1.value) return { days: [], problem: { title: 'Not a v1 export', description: 'No Refn and Total Charges headings. For DAILY TRIP SYSTEM files, use Import daily trip sheet above.' } }
    return {
        days: v1.value.days,
        problem: v1.value.count ? undefined : { title: 'This v1 export has no bookings in it', description: 'Export it again from v1 with the dates and vehicle type you need.' },
    }
}
const ringgit = (n: number) => `RM ${n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** The rows read do not add up to the export's own Grand Total: a row was lost or changed. */
const v1Off = computed(() => !!v1.value && v1.value.grandTotal !== null && Math.abs(v1.value.grandTotal - v1.value.total) >= 0.01)
</script>

<template>
    <LimoImport title="Import v1 export" endpoint="/fleet/bookings/import-v1" ref-label="Refn" :read="read">
        <template #help>
            <p class="text-sm text-gray-500">bookings.xlsx from v1's Reports: one booking a row, with v1's own charges.</p>
        </template>
        <template #alerts>
            <UAlert
                v-if="v1?.count" color="warning" variant="soft" icon="i-bx-alert-circle" class="mb-4"
                :title="`v1 export: ${v1.count} bookings, ${ringgit(v1.total)}`"
                description="v1's export does not say which bookings were cancelled, or the vehicle type. Cancelled ones come in like the others, and vans too if the export was for all types: choose the limo type in v1 before exporting."
            />
            <UAlert v-if="v1Off" color="error" variant="soft" icon="i-bx-alert-triangle" class="mb-4" :title="`The rows add up to ${ringgit(v1!.total)} but the file's Grand Total is ${ringgit(v1!.grandTotal!)}. Check the file before importing.`" />
            <UAlert v-if="v1?.undated.length" color="error" variant="soft" icon="i-bx-alert-triangle" class="mb-4" :title="`${v1.undated.length} row${v1.undated.length === 1 ? '' : 's'} with no readable date, left out`" :description="v1.undated.slice(0, 10).map(u => `Row ${u.line}: ${u.text}`).join('; ')" />
        </template>
        <template #legend>
            <p class="text-xs text-gray-500">Already here: that Refn is booked on that day, so it is left as it is. New: a limo booking with v1's total, the zones, car and driver found, and v1's commission as the driver's pay.</p>
        </template>
    </LimoImport>
</template>
