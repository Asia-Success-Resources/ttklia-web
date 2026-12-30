<script setup lang="ts">
// The printed van Checklist (user, 30 Dec 2026), laid out as on paper: equipment list, vehicle condition, drawings with
// their marks, jobs classification and symptoms. Time, location and "Checked by" are added, as both reports record them.
const props = defineProps<{ report: HandoverReport; at: string | null; plate: string; model: string; kind: 'collection' | 'return'; before?: HandoverMark[] }>()
const rows = [0, 1, 2, 3]
/** The needle: E on the left (180°), F on the right (0°). */
const needle = computed(() => {
    if (props.report.fuel === null) return ''
    const a = Math.PI * (1 - props.report.fuel / 8)
    return `M40 38 L${40 + 26 * Math.cos(a)} ${38 - 26 * Math.sin(a)}`
})
</script>

<template>
    <h1 class="mb-2 text-center text-base font-bold">VEHICLE CHECKLIST · {{ props.kind === 'return' ? 'RETURN' : 'COLLECTION' }}</h1>
    <p class="mb-1"><b>Name:</b> {{ props.report.person_name }} <span v-if="props.report.person_ic" class="ml-6"><b>NRIC no.:</b> {{ props.report.person_ic }}</span></p>
    <div class="flex items-stretch text-[11px]">
        <table class="sheet flex-1">
            <tbody>
                <tr><td><b>Date:</b> {{ formatDate(props.at) }} {{ props.at ? formatTime(props.at, { seconds: false }) : '' }}</td></tr>
                <tr><td><b>Vehicle Reg:</b> {{ props.plate }}</td></tr>
                <tr><td><b>Model:</b> {{ props.model }}</td></tr>
                <tr><td><b>Mileage:</b> {{ props.report.mileage ?? '' }} km</td></tr>
                <tr><td><b>Location:</b> {{ props.report.location }}</td></tr>
                <tr v-if="props.kind === 'collection'"><td><b>Purpose:</b> {{ props.report.purpose }}</td></tr>
            </tbody>
        </table>
        <table class="sheet flex-1">
            <tbody>
                <tr><th colspan="4">Equipment List</th></tr>
                <tr v-for="r in rows" :key="r">
                    <template v-for="(col, c) in VAN_ITEMS" :key="c"><td>{{ col[r]![1] }}</td><td class="w-6 text-center font-bold">{{ props.report.items[col[r]![0]] ? '✓' : '' }}</td></template>
                </tr>
            </tbody>
        </table>
        <table class="sheet flex-1">
            <tbody>
                <tr><th colspan="5">Vehicle Condition</th></tr>
                <tr v-for="[label, value] in [['Exterior', props.report.exterior], ['Interior', props.report.interior]]" :key="String(label)">
                    <td>{{ label }}</td><td>Clean</td><td class="w-6 text-center font-bold">{{ value === 'clean' ? '✓' : '' }}</td><td>Dirty</td><td class="w-6 text-center font-bold">{{ value === 'dirty' ? '✓' : '' }}</td>
                </tr>
                <tr>
                    <td>Fuel level</td>
                    <td colspan="4" class="text-center">
                        <svg viewBox="0 0 80 46" class="mx-auto h-11">
                            <path d="M8 38 A32 32 0 0 1 72 38 M40 6 V12 M8 38 H14 M72 38 H66" fill="none" stroke="black" stroke-width="1.5" />
                            <path :d="needle" stroke="#1d4ed8" stroke-width="2.5" />
                            <text x="4" y="46" font-size="8">E</text><text x="72" y="46" font-size="8">F</text>
                        </svg>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>

    <div class="mt-3"><HandoverDrawing form="van" :model-value="props.report.marks" :before="props.before" /></div>
    <div class="mt-1 flex border border-black text-[11px]">
        <p v-for="k in MARK_KINDS" :key="k.value" class="flex flex-1 items-center justify-center gap-2 border-r border-black py-0.5 last:border-r-0">
            {{ k.label }} <svg viewBox="-8 -8 16 16" class="size-3.5" stroke="black" stroke-width="2" :fill="k.solid ? 'black' : 'none'"><path :d="k.path" /></svg>
        </p>
    </div>
    <p v-if="props.before?.length" class="text-[11px] text-gray-600">Grey: already there at collection.</p>

    <div class="mt-3 grid grid-cols-[3fr_2fr] gap-4 text-[11px]">
        <table class="sheet w-full">
            <tbody>
                <tr><th colspan="6">Jobs Classification (✓)</th></tr>
                <tr v-for="r in [0, 1, 2]" :key="r">
                    <template v-for="(col, c) in VAN_JOBS" :key="c"><td>{{ col[r]![1] }}</td><td class="w-7 text-center font-bold">{{ (props.report.jobs ?? []).includes(col[r]![0]) ? '✓' : '' }}</td></template>
                </tr>
            </tbody>
        </table>
        <div class="border border-black p-1"><b>Remarks:</b> <span class="whitespace-pre-wrap">{{ props.report.remarks }}</span></div>
    </div>
    <div class="mt-3 min-h-24 border border-black p-1 text-[12px]"><b>Symptom description:</b><p class="whitespace-pre-wrap">{{ props.report.symptoms }}</p></div>

    <div class="mt-3 grid grid-cols-2 gap-4">
        <div v-for="s in [{ title: 'Checked by,', name: props.report.staff_name, image: props.report.staff_signature }, { title: 'Acknowledge by,', name: props.report.person_name, image: props.report.person_signature }]" :key="s.title" class="border border-black p-2">
            <p>{{ s.title }}</p>
            <div class="flex h-12 items-end border-b border-black"><img v-if="s.image" :src="s.image" alt="" class="h-12"></div>
            <p>Name: {{ s.name }}</p>
        </div>
    </div>
</template>

<style scoped>
.sheet td, .sheet th { border: 1px solid #000; padding: 2px 5px; }
</style>
