<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Driver commission (v2 fleet's commission on Zone pricing and Car charter pricing): what a driver earns per job, by
// zone and vehicle class (from any pickup, or a set pickup zone) or per charter vehicle; an amount in RM or a
// percentage of the base fare. Toll and waiting time are added per the Settings page. GET/POST
// /fleet/driver-commissions, PATCH/DELETE …/{id}. Permission: fleet.settings.read / write.
useHead({ title: 'Driver commission' })

interface Row extends Record<string, unknown> {
    id: number
    kind: 'zone' | 'charter'
    origin_zone_id: number | null
    origin_zone_name: string | null
    zone_id: number | null
    zone_name: string | null
    vehicle_class: string
    commission_type: 'amount' | 'percent'
    amount_rm: number | null
    rate_percent: number | null
    updated_at: string | null
}

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.settings.write'))

const options = ref<{ zones: { id: number; name: string }[]; vehicle_classes: string[] }>({ zones: [], vehicle_classes: [] })
const zoneItems = computed(() => options.value.zones.map((z) => ({ label: z.name, value: z.id })))
const classItems = computed(() => options.value.vehicle_classes.map((c) => ({ label: statusLabel(c), value: c })))
const extraClasses = ref<string[]>([])
const formClassItems = computed(() => [...options.value.vehicle_classes, ...extraClasses.value].map((c) => ({ label: statusLabel(c), value: c })))
/** A vehicle class not used by any fare yet, typed in the form: stored as lower_case_with_underscores. */
function addClass(name: string) {
    const v = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24)
    if (!v) return
    if (!options.value.vehicle_classes.includes(v) && !extraClasses.value.includes(v)) extraClasses.value.push(v)
    form.data.vehicle_class = v
}

const search = ref('')
const kind = ref<'zone' | 'charter'>('zone')
const vehicleClass = ref<string | undefined>(undefined)
const list = useApiList<Row>({
    search,
    path: '/fleet/driver-commissions',
    workspaceScoped: true,
    query: () => ({ kind: kind.value, vehicle_class: vehicleClass.value }),
})
onMounted(async () => {
    list.load()
    try {
        options.value = (await api.get<{ data: typeof options.value }>('/fleet/driver-commissions/options')).data
    } catch (e) {
        toast.add({ title: fleetError(e, 'Could not load zones and vehicles'), color: 'error' })
    }
})
watch([kind, vehicleClass], () => list.load())
const reload = () => list.load(list.pagination.value?.current_page ?? 1)

const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({
    kind: kind.value as string,
    zone_id: undefined as number | undefined,
    origin_zone_id: undefined as number | undefined,
    vehicle_class: '' as string,
    commission_type: 'amount' as string,
    amount_rm: '' as string,
    rate_percent: '' as string,
}))
function open(row?: Row) {
    editing.value = row ?? null
    show(row
        ? {
            kind: row.kind, zone_id: row.zone_id ?? undefined, origin_zone_id: row.origin_zone_id ?? undefined, vehicle_class: row.vehicle_class,
            commission_type: row.commission_type, amount_rm: row.amount_rm == null ? '' : String(row.amount_rm), rate_percent: row.rate_percent == null ? '' : String(row.rate_percent),
        }
        : {})
}
async function save() {
    const saved = await submit(async (d) => {
        const body = {
            kind: d.kind,
            vehicle_class: d.vehicle_class.trim().toLowerCase().replace(/\s+/g, '_'),
            zone_id: d.kind === 'zone' ? d.zone_id ?? null : null,
            origin_zone_id: d.kind === 'zone' ? d.origin_zone_id ?? null : null,
            commission_type: d.commission_type,
            amount_rm: d.commission_type === 'amount' ? Number(d.amount_rm) : null,
            rate_percent: d.commission_type === 'percent' ? Number(d.rate_percent) : null,
        }
        if (editing.value) await api.patch(`/fleet/driver-commissions/${editing.value.id}`, body)
        else await api.post('/fleet/driver-commissions', body)
    })
    if (saved) {
        toast.add({ title: 'Commission saved', color: 'success' })
        await reload()
    }
}
async function remove(row: Row) {
    const what = row.kind === 'zone' ? `${row.zone_name} · ${statusLabel(row.vehicle_class)}` : statusLabel(row.vehicle_class)
    if (!confirm(`Delete the commission for ${what}?`)) return
    try {
        await api.del(`/fleet/driver-commissions/${row.id}`)
        toast.add({ title: 'Commission deleted', color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: fleetError(e), color: 'error' })
    }
}

const commissionText = (r: Row) => (r.commission_type === 'percent' ? `${r.rate_percent}% of fare` : `RM ${Number(r.amount_rm ?? 0).toFixed(2)}`)
const columns = computed<TableColumn<Row>[]>(() => [
    ...(kind.value === 'zone'
        ? [
            { accessorKey: 'zone_name', header: 'Zone' },
            { accessorKey: 'origin_zone_name', header: 'Pickup', cell: ({ row }: { row: { original: Row } }) => row.original.origin_zone_name ?? 'Any' },
        ] as TableColumn<Row>[]
        : []),
    { accessorKey: 'vehicle_class', header: 'Vehicle', cell: ({ row }) => statusLabel(row.original.vehicle_class) },
    { accessorKey: 'commission_type', header: 'Driver commission', cell: ({ row }) => commissionText(row.original) },
    { accessorKey: 'updated_at', header: 'Updated', cell: ({ row }) => formatDateTime(row.original.updated_at) },
    actionsColumn<Row>((row) => (canWrite.value ? [
        { label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) },
        { label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => remove(row) },
    ] : [])),
])
const KINDS = [{ label: 'Zones', value: 'zone' }, { label: 'Car charter', value: 'charter' }]
</script>

<template>
    <OpsListPage v-model:search="search" title="Driver commission" subject="commissions" :rows="list.rows.value" :columns="columns" :loading="list.pending.value" :pagination="list.pagination.value" :can-export="false" @page="list.load">
        <template #actions>
            <USelect v-model="kind" :items="KINDS" class="w-36" />
            <USelectMenu v-model="vehicleClass" :items="classItems" value-key="value" placeholder="All vehicles" class="w-44" clear />
            <UButton v-if="canWrite" label="New commission" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>
    <p class="mt-3 text-sm text-gray-500">
        Toll is added to the commission when <NuxtLink to="/settings" class="underline">Settings</NuxtLink> says so, and waiting time at the waiting commission per hour.
    </p>

    <OpsFormModal v-model:open="form.open" :title="editing ? 'Edit Driver Commission' : 'New Driver Commission'" :saving="form.saving" :error="form.error" submit-label="Save Commission" @submit="save">
        <OpsFormField label="For" required :error="fieldError('kind')"><USelect v-model="form.data.kind" :items="KINDS" class="w-full" /></OpsFormField>
        <template v-if="form.data.kind === 'zone'">
            <OpsFormField label="Zone" required :error="fieldError('zone_id')"><USelectMenu v-model="form.data.zone_id" :items="zoneItems" value-key="value" placeholder="Choose a zone" class="w-full" /></OpsFormField>
            <OpsFormField label="Pickup zone" :error="fieldError('origin_zone_id')" hint="Leave empty for any pickup, as in v2">
                <USelectMenu v-model="form.data.origin_zone_id" :items="zoneItems" value-key="value" placeholder="Any" class="w-full" clear />
            </OpsFormField>
        </template>
        <OpsFormField label="Vehicle" required :error="fieldError('vehicle_class')">
            <USelectMenu v-model="form.data.vehicle_class" :items="formClassItems" value-key="value" create-item placeholder="Choose or type a vehicle" class="w-full" @create="addClass" />
        </OpsFormField>
        <OpsFormField label="Commission type" required :error="fieldError('commission_type')">
            <USelect v-model="form.data.commission_type" :items="[{ label: 'Amount (RM)', value: 'amount' }, { label: 'Percentage (%) of fare', value: 'percent' }]" class="w-full" />
        </OpsFormField>
        <OpsFormField v-if="form.data.commission_type === 'amount'" label="Commission (RM)" required :error="fieldError('amount_rm')">
            <UInput v-model="form.data.amount_rm" type="number" min="0" step="0.01" class="w-full" />
        </OpsFormField>
        <OpsFormField v-else label="Commission (%)" required :error="fieldError('rate_percent')">
            <UInput v-model="form.data.rate_percent" type="number" min="0" max="100" step="0.01" class="w-full" />
        </OpsFormField>
    </OpsFormModal>
</template>
