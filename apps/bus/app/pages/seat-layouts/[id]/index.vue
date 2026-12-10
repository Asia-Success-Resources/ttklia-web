<script setup lang="ts">
// One bus type, as ttklia-v2's admin/bus/bus-types show page (show-body.blade.php): Bus Type Information (Name, Code,
// Double Decker, Total Seats) with Back, Edit and Duplicate, then a card per deck: "N seat(s), N row(s), N per row"
// and rows R1, R2 … of seat boxes, an aisle or gap as a dashed "·" box. Also where it is used (trips, buses, routes).
// GET /api/ops/w/{workspace}/seat-layouts/{id}. Permission: bus.seat_layouts.read; Edit / Duplicate / Delete write.
import type { BusType } from '~/composables/useBusTypes'

const route = useRoute()
const id = computed(() => String(route.params.id))
const { resolveTo } = useOpsShell()
const { can } = useMe()
const canWrite = computed(() => can('bus.seat_layouts.write'))
const busTypes = useBusTypes()
const toast = useStatusToast()

const busType = ref<BusType | null>(null)
const error = ref<string | null>(null)
useHead(() => ({ title: busType.value?.name ?? 'Bus Type' }))

onMounted(async () => {
    try {
        busType.value = await busTypes.get(id.value)
    } catch (e) {
        error.value = busTypeProblem(e, 'Unable to load the bus type.').message
    }
})

const decks = computed(() => {
    const t = busType.value
    if (!t) return []
    const cols = t.columns_per_row
    const named = (s: BusType['seats']) => s.filter((x) => x.name).length
    const list = [{ title: 'Lower Deck', rows: busTypeRows(t.seats, cols), seats: named(t.seats), empty: 'No seats configured for this bus type.' }]
    if (t.is_double_deck || t.seats_upper.length) {
        list.push({ title: 'Upper Deck', rows: busTypeRows(t.seats_upper, cols), seats: named(t.seats_upper), empty: 'No upper deck seats configured.' })
    }
    return list
})

async function duplicate() {
    if (!busType.value || !confirm('Are you sure you want to duplicate this bus type?')) return
    try {
        const copy = await busTypes.duplicate(busType.value.id)
        toast.success('Bus type duplicated successfully. You can now edit the copy.')
        await navigateTo(resolveTo(`/seat-layouts/${copy.id}/edit`))
    } catch (e) {
        toast.error('Error!', busTypeProblem(e, 'Unable to duplicate the bus type.').message)
    }
}

const card = 'rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03]'
</script>

<template>
    <div>
        <OpsBreadcrumb :title="busType?.name ?? 'Bus Type'" :parent="{ label: 'Bus Types', to: resolveTo('/seat-layouts') }" />
        <UAlert v-if="error" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />

        <template v-if="busType">
            <div :class="card">
                <h5 class="text-base font-medium text-gray-800 dark:text-white/90">Bus Type Information</h5>
                <div class="my-3 border-b border-gray-200 dark:border-gray-700" />
                <dl class="mb-3 grid grid-cols-2 gap-y-2">
                    <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Name</dt>
                    <dd class="text-sm text-gray-800 dark:text-white/90">{{ busType.name || '-' }}</dd>
                    <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Code</dt>
                    <dd class="text-sm text-gray-800 dark:text-white/90">{{ busType.code || '-' }}</dd>
                    <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Double Decker</dt>
                    <dd class="text-sm text-gray-800 dark:text-white/90">{{ busType.is_double_deck ? 'Yes' : 'No' }}</dd>
                    <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Total Seats</dt>
                    <dd class="text-sm text-gray-800 dark:text-white/90">{{ busType.total_seats }}</dd>
                    <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Used By</dt>
                    <dd class="text-sm text-gray-800 dark:text-white/90">{{ busType.used_by.trips }} trip(s) · {{ busType.used_by.buses }} bus(es) · {{ busType.used_by.routes }} route(s)</dd>
                </dl>
                <div class="mt-4 flex flex-wrap gap-3">
                    <UButton label="Back" icon="i-bx-arrow-left-stroke" color="neutral" variant="outline" :to="resolveTo('/seat-layouts')" />
                    <UButton v-if="canWrite" label="Edit" icon="i-bx-edit" :to="resolveTo(`/seat-layouts/${busType.id}/edit`)" />
                    <UButton v-if="canWrite" label="Duplicate" icon="i-bx-copy" color="neutral" variant="outline" @click="duplicate" />
                </div>
            </div>

            <div v-for="deck in decks" :key="deck.title" :class="[card, 'mt-5']">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h5 class="inline text-base font-medium text-gray-800 dark:text-white/90">{{ deck.title }}</h5>
                        <span class="ms-2 text-sm text-gray-500 dark:text-gray-400">
                            {{ deck.seats }} seat(s), {{ deck.rows.length }} row(s), {{ busType.columns_per_row }} per row
                        </span>
                    </div>
                </div>
                <div class="my-3 border-b border-gray-200 dark:border-gray-700" />
                <p v-if="!deck.rows.length" class="mb-0 text-sm text-gray-500 dark:text-gray-400">{{ deck.empty }}</p>
                <div v-else class="space-y-2">
                    <div v-for="(row, r) in deck.rows" :key="r" class="flex items-center gap-2">
                        <span class="w-8 shrink-0 text-center text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">R{{ r + 1 }}</span>
                        <div class="flex flex-1 gap-2">
                            <div v-for="(name, c) in row" :key="c" class="max-w-[120px] flex-1">
                                <div v-if="name" class="rounded-lg border border-gray-300 bg-white px-3 py-2 text-center text-sm font-medium text-gray-800 dark:border-gray-600 dark:bg-gray-800 dark:text-white/90">
                                    {{ name }}
                                </div>
                                <div v-else class="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-3 py-2 text-center text-sm text-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-600">
                                    &middot;
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>
