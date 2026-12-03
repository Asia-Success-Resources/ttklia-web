<script setup lang="ts">
// Edit Pricing, as ttklia-v2's admin/bus/companies/{id}/pricing (pricing.blade.php): "Add Zone" picker, then a table
// of zones × ticket types with a price box each (empty = no own price), Back and Update Pricing. v3 also removes a
// zone (all its prices end). A changed price starts now as a new version; the old one is kept as history.
// GET/PUT /api/ops/w/{workspace}/bus/companies/{id}/pricing. Permission: bus.operators.read / write (doc 27).
useHead({ title: 'Edit Pricing' })

interface Pricing {
    types: { key: string; label: string }[]
    zones: { zone_id: number | null; zone: string; prices: Record<string, string | null> }[]
    zone_options: { id: number; name: string }[]
}
interface Row { zone_id: number | null; zone: string; prices: Record<string, string>; removed: boolean }

const route = useRoute()
const id = String(route.params.id ?? '')
const api = useApi()
const { slug } = useWorkspace()
const { can } = useMe()
const { resolveTo } = useOpsShell()
const toast = useToast()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const canWrite = computed(() => can('bus.operators.write'))

const name = ref('')
const types = ref<Pricing['types']>([])
const zoneOptions = ref<Pricing['zone_options']>([])
const rows = ref<Row[]>([])
const error = ref<string | null>(null)
const fieldErrors = ref<Record<string, string[]>>({})
const saving = ref(false)
const loading = ref(true)

async function load() {
    loading.value = true
    error.value = null
    try {
        const [company, pricing] = await Promise.all([
            api.get<{ data: { name: string } }>(path(`/bus/companies/${id}`)),
            api.get<{ data: Pricing }>(path(`/bus/companies/${id}/pricing`)),
        ])
        name.value = company.data.name
        useHead({ title: `Edit Pricing: ${company.data.name}` })
        types.value = pricing.data.types
        zoneOptions.value = pricing.data.zone_options
        rows.value = pricing.data.zones.map((z) => ({
            zone_id: z.zone_id,
            zone: z.zone,
            prices: Object.fromEntries(pricing.data.types.map((t) => [t.key, z.prices[t.key] ?? ''])),
            removed: false,
        }))
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load the pricing.'
    } finally {
        loading.value = false
    }
}
onMounted(load)

const addZone = ref<number | undefined>(undefined)
const addable = computed(() => zoneOptions.value
    .filter((z) => !rows.value.some((r) => r.zone_id === z.id && !r.removed))
    .map((z) => ({ label: z.name, value: z.id })))
function add() {
    const z = zoneOptions.value.find((o) => o.id === addZone.value)
    if (!z) return
    const existing = rows.value.find((r) => r.zone_id === z.id)
    if (existing) existing.removed = false
    else rows.value.push({ zone_id: z.id, zone: z.name, prices: Object.fromEntries(types.value.map((t) => [t.key, ''])), removed: false })
    addZone.value = undefined
}
function remove(r: Row) {
    r.removed = true
}

async function save() {
    saving.value = true
    error.value = null
    fieldErrors.value = {}
    try {
        const zones = rows.value.map((r) => ({
            zone_id: r.zone_id,
            prices: Object.fromEntries(types.value.map((t) => [t.key, r.removed || r.prices[t.key] === '' ? null : String(r.prices[t.key])])),
        }))
        const res = await api.put<{ data: { changed: number } }>(path(`/bus/companies/${id}/pricing`), { zones })
        toast.add({ title: res.data.changed ? `Pricing updated (${res.data.changed} price${res.data.changed === 1 ? '' : 's'} changed)` : 'No prices changed', color: 'success' })
        await load()
    } catch (e) {
        const body = (e as { data?: { errors?: Record<string, string[]> } })?.data
        fieldErrors.value = body?.errors ?? {}
        error.value = Object.values(fieldErrors.value)[0]?.[0] ?? toProblem(e)?.detail ?? 'Unable to save the pricing.'
    } finally {
        saving.value = false
    }
}
const cellError = (i: number, key: string) => fieldErrors.value[`zones.${i}.prices.${key}`]?.[0]
const visible = computed(() => rows.value.map((r, i) => ({ r, i })).filter(({ r }) => !r.removed))
</script>

<template>
    <div>
        <OpsBreadcrumb title="Edit Pricing" :parent="{ label: name || 'Company', to: resolveTo(`/operators/${id}`) }" />
        <div class="rounded-2xl border border-(--ops-border) bg-(--ops-card)">
            <div class="border-b border-(--ops-border) px-6 py-4">
                <h2 class="text-lg font-medium text-gray-800 dark:text-white">{{ name || '…' }} — Custom Pricing</h2>
                <p class="mt-0.5 text-xs text-gray-500">Prices in RM per ticket type. Leave a box empty for no own price (the zone or route price applies).</p>
            </div>
            <div class="p-6">
                <UAlert v-if="error" class="mb-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />

                <form v-if="canWrite" class="mb-6 flex max-w-md items-end gap-3" @submit.prevent="add">
                    <UFormField label="Add Zone" class="flex-1">
                        <USelectMenu v-model="addZone" :items="addable" value-key="value" placeholder="Select Zone" class="w-full" />
                    </UFormField>
                    <UButton type="submit" label="Add" color="success" :disabled="!addZone" />
                </form>

                <div v-if="loading" class="py-6 text-sm text-gray-500">Loading…</div>
                <template v-else-if="visible.length">
                    <div class="overflow-x-auto">
                        <table class="w-full table-auto">
                            <thead>
                                <tr class="border-b border-(--ops-border)">
                                    <th class="p-3 text-left text-sm font-medium text-gray-500">Zone</th>
                                    <th v-for="t in types" :key="t.key" class="p-3 text-left text-sm font-medium text-gray-500">{{ t.label }}</th>
                                    <th v-if="canWrite" class="p-3" />
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="{ r, i } in visible" :key="r.zone_id ?? 'all'" class="border-b border-(--ops-border)">
                                    <td class="p-3 text-sm text-gray-800 dark:text-white">{{ r.zone }}</td>
                                    <td v-for="t in types" :key="t.key" class="p-3 align-top">
                                        <UInput v-model="r.prices[t.key]" type="number" step="0.01" min="0" placeholder="-" class="w-24" :disabled="!canWrite" />
                                        <p v-if="cellError(i, t.key)" class="mt-1 text-xs text-error">{{ cellError(i, t.key) }}</p>
                                    </td>
                                    <td v-if="canWrite" class="p-3 text-right">
                                        <UButton icon="i-bx-trash" color="error" variant="ghost" size="sm" aria-label="Remove zone" title="Remove zone" @click="remove(r)" />
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </template>
                <p v-else class="text-sm text-gray-500">No custom pricing set. Add a zone above to start.</p>

                <div class="mt-4 flex gap-3">
                    <UButton label="Back" color="neutral" variant="outline" :to="resolveTo(`/operators/${id}`)" />
                    <UButton v-if="canWrite" label="Update Pricing" :loading="saving" @click="save" />
                </div>
            </div>
        </div>
    </div>
</template>
