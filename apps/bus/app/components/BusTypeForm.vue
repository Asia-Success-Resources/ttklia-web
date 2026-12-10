<script setup lang="ts">
// ttklia-v2's BusTypeForm.vue (admin/bus/bus-types create and edit), copied as it looks (user, 10 Dec 2026: "Seat
// layout details make it identical to v2"): Basic Info, Configuration (Double Decker, 4 or 5 columns per row) and
// Summary cards, then each deck's rows of seat-name boxes (R1, R2 …, Add Row, a trash per row; an empty box is an
// aisle or gap), the Legend, and Delete / Create-Update at the bottom. Seats go to the API row by row, `columns` to a row.

export interface BusTypeDraft {
    name: string
    code: string
    is_double_deck: boolean
    columns_per_row: 4 | 5
    seats: string[]
    seats_upper: string[]
}

const props = defineProps<{ isEdit: boolean; busy?: boolean; errors?: Record<string, string[]> }>()
const emit = defineEmits<{ submit: []; delete: [] }>()
const draft = defineModel<BusTypeDraft>({ required: true })

/** For a 5-column layout, column index 2 is the aisle; a 4-column one has none. */
const isAisleColumn = (col: number) => draft.value.columns_per_row === 5 && col === 2

function rowsOf(seats: string[]): number[][] {
    const cols = draft.value.columns_per_row
    const rows: number[][] = []
    for (let i = 0; i < seats.length; i += cols) rows.push(Array.from({ length: Math.min(cols, seats.length - i) }, (_, c) => i + c))
    return rows
}
const lowerRows = computed(() => rowsOf(draft.value.seats))
const upperRows = computed(() => rowsOf(draft.value.seats_upper))
const named = (seats: string[]) => seats.filter((s) => !!s.trim()).length
const lowerSeatCount = computed(() => named(draft.value.seats))
const upperSeatCount = computed(() => (draft.value.is_double_deck ? named(draft.value.seats_upper) : 0))
const totalSeatCount = computed(() => lowerSeatCount.value + upperSeatCount.value)

const deckOf = (deck: 'lower' | 'upper') => (deck === 'upper' ? draft.value.seats_upper : draft.value.seats)
function addRow(deck: 'lower' | 'upper') {
    deckOf(deck).push(...Array.from({ length: draft.value.columns_per_row }, () => ''))
}
function removeRow(deck: 'lower' | 'upper', row: number) {
    deckOf(deck).splice(row * draft.value.columns_per_row, draft.value.columns_per_row)
}

/** v2 changeColumns: 4 → 5 puts an empty aisle at column 2, 5 → 4 drops column 2; names are kept row by row. */
function changeColumns(next: 4 | 5) {
    const old = draft.value.columns_per_row
    if (next === old) return
    const rebuild = (seats: string[]) => {
        const out: string[] = []
        for (let i = 0; i < seats.length; i += old) {
            const row = seats.slice(i, i + old)
            if (next === 5 && old === 4) out.push(row[0] ?? '', row[1] ?? '', '', row[2] ?? '', row[3] ?? '')
            else if (next === 4 && old === 5) out.push(row[0] ?? '', row[1] ?? '', row[3] ?? '', row[4] ?? '')
            else for (let c = 0; c < next; c++) out.push(row[c] ?? '')
        }
        return out
    }
    draft.value.seats = rebuild(draft.value.seats)
    draft.value.seats_upper = rebuild(draft.value.seats_upper)
    draft.value.columns_per_row = next
}

const err = (key: string) => props.errors?.[key]?.[0]
const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900'
const colButton = (n: 4 | 5) => draft.value.columns_per_row === n
    ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary/20'
    : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:border-gray-600'
const input = 'h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 placeholder:text-gray-400 focus:border-primary focus:ring-3 focus:ring-primary/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30'
const seatInput = (name: string) => [
    'h-9 w-full rounded-lg border px-2 py-1.5 text-center text-xs font-medium text-gray-800 placeholder:text-gray-300 transition focus:border-primary focus:ring-2 focus:ring-primary/10 focus:outline-hidden dark:text-white/90 dark:placeholder:text-gray-600',
    name.trim() ? 'border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-800' : 'border-dashed border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/50',
]
</script>

<template>
    <div class="space-y-6">
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <!-- Basic Info -->
            <div :class="card">
                <h3 class="mb-4 flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
                    <UIcon name="i-bx-bus" class="text-primary" /> Basic Info
                </h3>
                <div class="space-y-4">
                    <div>
                        <label class="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-400">Name <span class="text-red-500">*</span></label>
                        <input v-model="draft.name" :class="input" type="text" placeholder="e.g. Economy 44-Seater" autofocus required>
                        <p v-if="err('name')" class="mt-1 text-xs text-error">{{ err('name') }}</p>
                    </div>
                    <div>
                        <label class="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-400">Code</label>
                        <input v-model="draft.code" :class="input" type="text" placeholder="e.g. ECO44">
                        <p v-if="err('code')" class="mt-1 text-xs text-error">{{ err('code') }}</p>
                    </div>
                </div>
            </div>

            <!-- Configuration -->
            <div :class="card">
                <h3 class="mb-4 flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
                    <UIcon name="i-bx-cog" class="text-indigo-500" /> Configuration
                </h3>
                <div class="space-y-4">
                    <div>
                        <label class="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-400">Double Decker</label>
                        <select :value="draft.is_double_deck ? '1' : '0'" :class="input" @change="draft.is_double_deck = ($event.target as HTMLSelectElement).value === '1'">
                            <option value="0">No</option>
                            <option value="1">Yes</option>
                        </select>
                    </div>
                    <div>
                        <label class="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-400">Columns Per Row</label>
                        <div class="flex gap-2">
                            <button v-for="n in ([4, 5] as const)" :key="n" type="button" class="flex-1 rounded-lg border px-3 py-2.5 text-xs font-semibold transition" :class="colButton(n)" @click="changeColumns(n)">
                                {{ n }} Columns
                            </button>
                        </div>
                        <p class="mt-1.5 text-[10px] text-gray-400 dark:text-gray-500">Typical: 4 = 2+2 layout, 5 = 2+aisle+2 layout</p>
                    </div>
                </div>
            </div>

            <!-- Summary -->
            <div :class="card">
                <h3 class="mb-4 flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
                    <UIcon name="i-bx-bar-chart-alt-2" class="text-emerald-500" /> Summary
                </h3>
                <div class="space-y-3">
                    <div class="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3 dark:bg-gray-800">
                        <span class="text-xs font-medium text-gray-500 dark:text-gray-400">Lower Deck Seats</span>
                        <span class="text-sm font-bold text-gray-900 dark:text-white">{{ lowerSeatCount }}</span>
                    </div>
                    <div v-if="draft.is_double_deck" class="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3 dark:bg-gray-800">
                        <span class="text-xs font-medium text-gray-500 dark:text-gray-400">Upper Deck Seats</span>
                        <span class="text-sm font-bold text-gray-900 dark:text-white">{{ upperSeatCount }}</span>
                    </div>
                    <div class="flex items-center justify-between rounded-lg bg-primary/10 px-4 py-3">
                        <span class="text-xs font-semibold text-primary">Total Seats</span>
                        <span class="text-lg font-bold text-primary">{{ totalSeatCount }}</span>
                    </div>
                    <div class="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3 dark:bg-gray-800">
                        <span class="text-xs font-medium text-gray-500 dark:text-gray-400">Lower Rows</span>
                        <span class="text-sm font-bold text-gray-900 dark:text-white">{{ lowerRows.length }}</span>
                    </div>
                    <div v-if="draft.is_double_deck" class="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3 dark:bg-gray-800">
                        <span class="text-xs font-medium text-gray-500 dark:text-gray-400">Upper Rows</span>
                        <span class="text-sm font-bold text-gray-900 dark:text-white">{{ upperRows.length }}</span>
                    </div>
                </div>
            </div>
        </div>

        <!-- Lower and upper deck layouts -->
        <template v-for="deck in (draft.is_double_deck ? ['lower', 'upper'] : ['lower']) as ('lower' | 'upper')[]" :key="deck">
            <div class="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                <div class="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
                    <div class="flex items-center gap-2">
                        <UIcon :name="deck === 'lower' ? 'i-bx-chair' : 'i-bx-up-arrow-alt'" class="text-lg" :class="deck === 'lower' ? 'text-purple-500' : 'text-amber-500'" />
                        <h3 class="text-sm font-semibold text-gray-900 dark:text-white">{{ deck === 'lower' ? 'Lower' : 'Upper' }} Deck Layout</h3>
                        <span
                            class="rounded-full px-2 py-0.5 text-xs font-medium"
                            :class="deck === 'lower' ? 'bg-purple-100 text-purple-700 dark:bg-purple-500/10 dark:text-purple-400' : 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'"
                        >{{ deck === 'lower' ? lowerSeatCount : upperSeatCount }} seats</span>
                    </div>
                    <button type="button" class="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700" @click="addRow(deck)">
                        <UIcon name="i-bx-plus" class="text-sm" /> Add Row
                    </button>
                </div>
                <div class="p-5">
                    <div v-if="deckOf(deck).length === 0" class="flex flex-col items-center justify-center py-10 text-center">
                        <div class="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-gray-400 dark:bg-gray-800">
                            <UIcon name="i-bx-chair" class="text-2xl" />
                        </div>
                        <p class="text-sm text-gray-500 dark:text-gray-400">{{ deck === 'lower' ? 'No seats configured yet' : 'No upper deck seats yet' }}</p>
                        <p class="mt-1 text-xs text-gray-400 dark:text-gray-500">{{ deck === 'lower' ? 'Click "Add Row" to start building the seat layout' : 'Click "Add Row" to add upper deck seats' }}</p>
                    </div>
                    <div v-else class="space-y-2">
                        <div v-for="(row, r) in (deck === 'lower' ? lowerRows : upperRows)" :key="`${deck}-${r}`" class="flex items-center gap-2">
                            <span class="w-8 shrink-0 text-center text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">R{{ r + 1 }}</span>
                            <div class="flex flex-1 gap-2">
                                <div v-for="(i, c) in row" :key="i" class="max-w-[120px] flex-1">
                                    <input v-model="deckOf(deck)[i]" type="text" maxlength="10" :class="seatInput(deckOf(deck)[i] ?? '')" :placeholder="isAisleColumn(c) ? '·' : 'Seat'">
                                </div>
                            </div>
                            <button type="button" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10" title="Remove row" @click="removeRow(deck, r)">
                                <UIcon name="i-bx-trash" class="text-sm" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </template>

        <!-- Legend -->
        <div :class="card">
            <h4 class="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Legend</h4>
            <div class="flex flex-wrap gap-4 text-xs text-gray-500 dark:text-gray-400">
                <div class="flex items-center gap-2">
                    <div class="h-6 w-10 rounded border border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800" />
                    <span>Named = Seat</span>
                </div>
                <div class="flex items-center gap-2">
                    <div class="h-6 w-10 rounded border border-dashed border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/50" />
                    <span>Empty = Aisle / Gap</span>
                </div>
                <div class="flex items-center gap-2">
                    <span class="text-gray-400">{{ draft.columns_per_row }} columns per row · {{ draft.columns_per_row === 5 ? '2 + aisle + 2' : '2 + 2' }} typical layout</span>
                </div>
            </div>
        </div>

        <div class="flex items-center" :class="props.isEdit ? 'justify-between' : 'justify-end'">
            <button
                v-if="props.isEdit"
                type="button"
                class="inline-flex items-center gap-2 rounded-lg border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10"
                @click="emit('delete')"
            >
                <UIcon name="i-bx-trash" /> Delete Bus Type
            </button>
            <UButton
                size="lg"
                :icon="props.isEdit ? 'i-bx-check' : 'i-bx-plus'"
                :label="props.isEdit ? 'Update Bus Type' : 'Create Bus Type'"
                :loading="props.busy"
                :disabled="!draft.name.trim()"
                @click="emit('submit')"
            />
        </div>
    </div>
</template>
