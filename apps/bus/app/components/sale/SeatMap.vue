<script setup lang="ts">
// The bus seat plan laid out as in ttklia-v2: seats on the layout's row × column grid (gaps are
// aisles), lower and upper deck side by side, with "Available" and "Remaining" above.
// `max` is how many seats may be picked (tickets in a booking, 1 in a collection).
// Each seat is v2's seat icon with its number on it (user, 10 Dec 2026: "Seat layout copies v2"). A collection's
// seats also carry `booked` (a ticket of ours) and `operator` (sold / free on the operator's system, null when it
// was not asked or would not answer): shown in a legend and on hover.
export interface SaleSeat {
    uuid: string; seat_no: string; deck: 'lower' | 'upper'; row: number; column: number; available: boolean
    booked?: boolean; operator?: 'sold' | 'free' | null
}

const props = defineProps<{ seats: SaleSeat[]; max: number; title?: string; loading?: boolean }>()
const selected = defineModel<string[]>({ default: () => [] })

function plan(deck: 'lower' | 'upper') {
    const list = props.seats.filter((s) => s.deck === deck)
    if (!list.length) return null
    const cols = Math.max(...list.map((s) => s.column)) + 1
    const rows = Math.max(...list.map((s) => s.row)) + 1
    const cells: (SaleSeat | null)[] = Array.from({ length: rows * cols }, () => null)
    for (const s of list) cells[s.row * cols + s.column] = s
    return { cols, cells }
}
const decks = computed(() => {
    const lower = plan('lower')
    const upper = plan('upper')
    return [
        lower && { name: upper ? 'Lower Deck' : '', ...lower },
        upper && { name: 'Upper Deck', ...upper },
    ].filter((d): d is NonNullable<typeof d> => !!d)
})
const available = computed(() => props.seats.filter((s) => s.available).length)
const remaining = computed(() => props.max - selected.value.length)

const isSelected = (seat: SaleSeat) => selected.value.includes(seat.seat_no)
const disabled = (seat: SaleSeat) => !isSelected(seat) && (!seat.available || remaining.value <= 0)

// As v2: available green, picked brand on a light brand tile, taken grey.
function seatClass(seat: SaleSeat) {
    if (isSelected(seat)) return 'text-primary bg-primary/10'
    if (seat.available) return 'text-success hover:text-success/80'
    return 'text-gray-300 dark:text-gray-600'
}

/** Collection details: whether the seat is booked here, and what the operator's system says. */
const detailed = computed(() => props.seats.some((s) => s.booked !== undefined))
const operatorAnswered = computed(() => props.seats.some((s) => s.operator))
function seatTitle(seat: SaleSeat) {
    if (!detailed.value) return `Seat ${seat.seat_no}${seat.available ? '' : ' (taken)'}`
    const parts = [`Seat ${seat.seat_no}`]
    if (seat.booked) parts.push('booked here')
    if (seat.operator === 'sold') parts.push('sold on the operator\'s system')
    else if (seat.operator === 'free') parts.push('not sold on the operator\'s system')
    else parts.push('operator\'s system not checked')
    return parts.join(' · ')
}

function toggle(seat: SaleSeat) {
    if (isSelected(seat)) selected.value = selected.value.filter((s) => s !== seat.seat_no)
    else if (!disabled(seat)) selected.value = [...selected.value, seat.seat_no]
}
</script>

<template>
    <div>
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white">{{ props.title ?? 'Select Seats' }}<span class="ms-0.5 text-error">*</span></h3>
            <div v-if="!props.loading" class="flex gap-4 text-sm text-gray-500 dark:text-gray-400">
                <span>Available: <span class="font-semibold text-success">{{ available }}</span></span>
                <span>Remaining: <span class="font-semibold text-primary">{{ remaining }}</span></span>
            </div>
        </div>
        <div v-if="props.loading" class="flex justify-center py-6">
            <UIcon name="i-bx-loader-lines" class="size-6 animate-spin text-gray-400" />
        </div>
        <template v-else>
            <div class="grid max-h-[50vh] gap-4 overflow-y-auto" :class="decks.length > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'">
                <div v-for="deck in decks" :key="deck.name">
                    <h5 v-if="deck.name" class="mb-2 text-center text-sm font-semibold text-gray-700 dark:text-gray-300">{{ deck.name }}</h5>
                    <div class="flex justify-center">
                        <div class="inline-grid gap-2" :style="{ gridTemplateColumns: `repeat(${deck.cols}, minmax(0, 1fr))` }">
                            <template v-for="(seat, i) in deck.cells" :key="seat?.uuid ?? `gap-${i}`">
                                <button
                                    v-if="seat"
                                    type="button"
                                    :disabled="disabled(seat)"
                                    :title="seatTitle(seat)"
                                    class="relative flex items-center justify-center rounded-lg p-0.5 transition disabled:cursor-not-allowed"
                                    :class="seatClass(seat)"
                                    @click="toggle(seat)"
                                >
                                    <svg class="size-11 rotate-90" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                                        <rect x="4" y="4" width="28" height="32" rx="4" fill="currentColor" opacity="0.25" />
                                        <rect x="6" y="6" width="22" height="28" rx="3" fill="currentColor" opacity="0.35" />
                                        <rect x="28" y="10" width="8" height="20" rx="3" fill="currentColor" opacity="0.5" />
                                    </svg>
                                    <span class="absolute inset-0 flex items-center justify-center text-xs font-bold">{{ seat.seat_no }}</span>
                                    <span v-if="seat.booked" class="absolute right-0.5 top-0.5 size-2 rounded-full bg-warning" />
                                </button>
                                <div v-else class="size-12" />
                            </template>
                        </div>
                    </div>
                </div>
            </div>
            <div v-if="detailed && props.seats.length" class="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                <span><span class="me-1 inline-block size-2.5 rounded-sm bg-success" />Can collect<template v-if="operatorAnswered"> (sold on the operator's system)</template></span>
                <span><span class="me-1 inline-block size-2.5 rounded-sm bg-gray-300 dark:bg-gray-600" />Booked here<template v-if="operatorAnswered"> or not sold on the operator's system</template></span>
                <span><span class="me-1 inline-block size-2 rounded-full bg-warning" />Ticket here</span>
                <span v-if="!operatorAnswered">The operator's system did not answer: every seat not booked here can be picked.</span>
            </div>
            <p v-if="props.seats.length === 0" class="text-sm text-gray-500">No seat map for this trip yet.</p>
        </template>
    </div>
</template>
