<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Toll rates (doc 19, today's zone location tolls): the toll for each leg of a trip between a pickup point and a
// destination, by toll class. As v2 fleet's zone locations: one row per pickup point (and destination), its tolls listed
// under each class (4 = vans, 1 = cars), four legs each. Van fuel costs add up the four legs. GET/POST
// /fleet/toll-rates, PATCH/DELETE …/{id} (one row per leg and class). Permission: fleet.toll_rates.read / write.
useHead({ title: 'Toll rates' })

interface Rate {
    id: number
    pickup_poi_id: number
    destination_poi_id: number
    pickup_name: string | null
    pickup_code: string | null
    destination_name: string | null
    destination_code: string | null
    toll_class: number
    leg: string
    amount_sen: number
}
/** One pickup point (and destination): its tolls by class and leg. */
interface Row extends Record<string, unknown> {
    key: string
    pickup_poi_id: number
    destination_poi_id: number
    pickup_name: string
    destination_name: string
    rates: Record<number, Record<string, Rate>>
}

const LEGS = [
    { value: 'base_to_pickup', label: 'Base → Pickup' },
    { value: 'pickup_to_destination', label: 'Pickup → Destination' },
    { value: 'destination_to_dropoff', label: 'Destination → Drop-off' },
    { value: 'dropoff_to_base', label: 'Drop-off → Base' },
]
const CLASS_LABEL: Record<number, string> = { 1: 'Class 1 (cars)', 2: 'Class 2', 3: 'Class 3', 4: 'Class 4 (vans)', 5: 'Class 5' }

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.toll_rates.write'))
const options = useFleetOptions()

// Every rate (a few hundred), grouped here so a pickup point is one row however many legs and classes it has.
const all = useApiAll<Rate>({ path: '/fleet/toll-rates', workspaceScoped: true, max: 5000 })
onMounted(() => all.load())

const placeName = (name: string | null, code: string | null) => name ?? code ?? '—'
const grouped = computed<Row[]>(() => {
    const map = new Map<string, Row>()
    for (const r of all.rows.value) {
        const key = `${r.pickup_poi_id}-${r.destination_poi_id}`
        let row = map.get(key)
        if (!row) {
            row = { key, pickup_poi_id: r.pickup_poi_id, destination_poi_id: r.destination_poi_id, pickup_name: placeName(r.pickup_name, r.pickup_code), destination_name: placeName(r.destination_name, r.destination_code), rates: {} }
            map.set(key, row)
        }
        ;(row.rates[r.toll_class] ??= {})[r.leg] = r
    }
    return [...map.values()].sort((a, b) => a.pickup_name.localeCompare(b.pickup_name) || a.destination_name.localeCompare(b.destination_name))
})
// Class 4 first, then 1 (as v2), then any other class in use.
const classes = computed(() => {
    const used = new Set(all.rows.value.map((r) => r.toll_class))
    return [4, 1, ...[...used].filter((c) => c !== 4 && c !== 1).sort()]
})

const search = ref('')
const tollClass = ref<number | undefined>(undefined)
const shownClasses = computed(() => (tollClass.value ? [tollClass.value] : classes.value))
const rows = computed(() => {
    const q = search.value.trim().toLowerCase()
    return grouped.value.filter((r) => (!q || r.pickup_name.toLowerCase().includes(q) || r.destination_name.toLowerCase().includes(q))
        && (!tollClass.value || r.rates[tollClass.value]))
})

const money = (r?: Rate) => (r ? formatSen(r.amount_sen) : '—')
const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'pickup_name', header: 'Pickup point' },
    { accessorKey: 'destination_name', header: 'Destination' },
    ...shownClasses.value.map((c) => ({
        id: `class-${c}`,
        header: CLASS_LABEL[c] ?? `Class ${c}`,
        columns: LEGS.map((l) => ({
            id: `c${c}-${l.value}`,
            header: l.label,
            cell: ({ row }: { row: { original: Row } }) => money(row.original.rates[c]?.[l.value]),
        })),
    }) as TableColumn<Row>),
    actionsColumn<Row>((row) => (canWrite.value ? [
        { label: 'Edit tolls', icon: 'i-bx-edit', onSelect: () => open(row) },
        { label: 'Delete all', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => removeAll(row) },
    ] : [])),
])

// One popup for a pickup point's tolls: the two places, then an amount per class and leg (empty = no toll).
const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({
    pickup_poi_id: undefined as number | undefined,
    destination_poi_id: undefined as number | undefined,
    amounts: {} as Record<string, string>,
}))
const cellKey = (c: number, leg: string) => `${c}:${leg}`
function open(row?: Row) {
    editing.value = row ?? null
    options.places.load()
    const amounts: Record<string, string> = {}
    for (const c of classes.value) for (const l of LEGS) amounts[cellKey(c, l.value)] = row?.rates[c]?.[l.value] ? toRm(row.rates[c]![l.value]!.amount_sen) : ''
    show({ pickup_poi_id: row?.pickup_poi_id, destination_poi_id: row?.destination_poi_id, amounts })
}
async function save() {
    const saved = await submit(async (d) => {
        if (!d.pickup_poi_id || !d.destination_poi_id) {
            throw Object.assign(new Error('Choose the pickup point and the destination'), { data: { errors: { pickup_poi_id: ['Choose the pickup point and the destination'] } } })
        }
        const moved = editing.value && (editing.value.pickup_poi_id !== d.pickup_poi_id || editing.value.destination_poi_id !== d.destination_poi_id)
        for (const c of classes.value) {
            for (const l of LEGS) {
                const text = d.amounts[cellKey(c, l.value)]?.trim() ?? ''
                const existing = editing.value?.rates[c]?.[l.value]
                const body = { pickup_poi_id: d.pickup_poi_id, destination_poi_id: d.destination_poi_id, toll_class: c, leg: l.value, amount_sen: toSen(text) }
                if (existing && text === '') await api.del(`/fleet/toll-rates/${existing.id}`)
                else if (existing && (moved || toSen(text) !== existing.amount_sen)) await api.patch(`/fleet/toll-rates/${existing.id}`, body)
                else if (!existing && text !== '') await api.post('/fleet/toll-rates', body)
            }
        }
    })
    if (saved) toast.add({ title: 'Tolls saved', color: 'success' })
    // Reload either way: a save that failed half-way may have changed some legs already.
    await all.load()
}
async function removeAll(row: Row) {
    if (!confirm(`Delete every toll for ${row.pickup_name} → ${row.destination_name}?`)) return
    try {
        for (const legs of Object.values(row.rates)) for (const r of Object.values(legs)) await api.del(`/fleet/toll-rates/${r.id}`)
        toast.add({ title: 'Tolls deleted', color: 'success' })
    } catch (e) {
        toast.add({ title: fleetError(e), color: 'error' })
    }
    await all.load()
}
const CLASS_FILTER = computed(() => [{ label: 'All classes', value: undefined }, ...classes.value.map((c) => ({ label: CLASS_LABEL[c] ?? `Class ${c}`, value: c }))])
</script>

<template>
    <OpsListPage v-model:search="search" title="Toll rates" subject="pickup points" :rows="rows" :columns="columns" :loading="all.pending.value" :pagination="null" :can-export="false">
        <template #actions>
            <USelect v-model="tollClass" :items="CLASS_FILTER" placeholder="All classes" class="w-44" />
            <UButton v-if="canWrite" label="Add pickup point" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>
    <p class="mt-3 text-sm text-gray-500">{{ rows.length }} pickup point{{ rows.length === 1 ? '' : 's' }}. An empty amount means no toll on that leg.</p>

    <OpsFormModal v-model:open="form.open" :title="editing ? `Tolls: ${editing.pickup_name}` : 'Add Pickup Point Tolls'" wide :saving="form.saving" :error="form.error" submit-label="Save Tolls" @submit="save">
        <OpsFormField label="Pickup point" required :error="fieldError('pickup_poi_id')"><USelectMenu v-model="form.data.pickup_poi_id" :items="options.items.places.value" value-key="value" class="w-full" /></OpsFormField>
        <OpsFormField label="Destination" required :error="fieldError('destination_poi_id')"><USelectMenu v-model="form.data.destination_poi_id" :items="options.items.places.value" value-key="value" class="w-full" /></OpsFormField>
        <div v-for="c in classes" :key="c" class="sm:col-span-2">
            <p class="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{{ CLASS_LABEL[c] ?? `Class ${c}` }}</p>
            <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
                <UFormField v-for="l in LEGS" :key="l.value" :label="`${l.label} (RM)`">
                    <UInput v-model="form.data.amounts[cellKey(c, l.value)]" type="number" min="0" step="0.01" placeholder="—" class="w-full" />
                </UFormField>
            </div>
        </div>
        <p v-if="fieldError('leg') || fieldError('amount_sen')" class="text-sm text-error sm:col-span-2">{{ fieldError('leg') ?? fieldError('amount_sen') }}</p>
    </OpsFormModal>
</template>
