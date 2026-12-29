<script setup lang="ts">
import { readXlsx } from '~/utils/xlsxRead'
import { ggmSheetDate } from '~/utils/ggmSheet'
import { LIMO_SHEET_COLUMNS, parseLimoSheets } from '~/utils/limoSheet'
import type { LimoImportFile } from '~/utils/limoImport'

// Import the limo daily trip sheet into limo bookings (user, 9 Dec 2026: "Same sheet as GGM Daily but different
// columns"): each sheet named DDMMYYYY is one day. New rows become Genting bookings with the zones, fare, status (the
// RSVN cell's colour) and the car and driver found. Only this format: v1's export has its own (LimoImportV1.vue).
async function read(file: File): Promise<LimoImportFile> {
    const names: string[] = []
    const sheets = await readXlsx(file, (name) => {
        names.push(name)
        return ggmSheetDate(name) !== null
    }, LIMO_SHEET_COLUMNS, true)
    const days = parseLimoSheets(sheets)
    const other = names.filter(n => !ggmSheetDate(n))
    return {
        days,
        note: other.length ? `Not dates, left out: ${other.join(', ')}` : undefined,
        problem: days.length ? undefined : { title: 'Not a daily trip sheet', description: 'No sheet is named DDMMYYYY. For an export from v1, use Import v1 export below.' },
    }
}
</script>

<template>
    <LimoImport title="Import daily trip sheet" endpoint="/fleet/bookings/import" ref-label="RSVN" :read="read" back>
        <template #help>
            <p class="text-sm text-gray-500">Each sheet named DDMMYYYY is one day. Read by the header row: time, RSVN, from, to, vehicle no, driver, flight no and remark; the RSVN cell's colour is the status.</p>
        </template>
        <template #legend>
            <p class="text-xs text-gray-500">Already here: that RSVN is booked on that day, so it is left as it is. New: a Genting booking with the zones, fare, status and car found.</p>
        </template>
    </LimoImport>
</template>
