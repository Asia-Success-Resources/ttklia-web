<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Zones (doc 19, "Pricing"): the fleet's fare zones and service areas, with their toll and version. Limo fares are
// priced from zone to zone and vehicle class; shapes, H3 cells and the fares themselves are edited under Pricing in the
// admin app. GET /zones. Permission: fleet.zones.read (doc 27).
// Basic CRUD here too (user, 3 Dec 2026): Add / Edit (code, name, type, local or outstation, toll, the shape drawn on
// the map) and Delete (refused while fares or bookings use the zone). POST/PATCH/DELETE /zones. fleet.zones.write.
useHead({ title: 'Zones' })

interface Row extends Record<string, unknown> {
    id: number
    code: string
    name: string
    type: string
    location_type: string | null
    toll_rm: number
    h3_resolution: number
    version: number
    polygon_geojson?: { type: string; coordinates?: number[][][] } | null
}

const search = ref('')
const type = ref<string | undefined>(undefined)
const list = useApiList<Row>({ search, path: '/zones', workspaceScoped: true, query: () => ({ type: type.value }) })
onMounted(() => list.load())
watch(type, () => list.load())

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.zones.write'))

// The map editor works in [{lat, lng}]; zones keep a GeoJSON Polygon ([lng, lat] rings, closed).
type Point = { lat: number; lng: number }
const toPoints = (g: Row['polygon_geojson']): Point[] | null => {
    const ring = g?.type === 'Polygon' ? g.coordinates?.[0] : null
    if (!ring || ring.length < 4) return null
    return ring.slice(0, -1).map(([lng, lat]) => ({ lat: lat!, lng: lng! }))
}
const toPolygon = (pts: Point[]) => ({ type: 'Polygon', coordinates: [[...pts.map((p) => [p.lng, p.lat]), [pts[0]!.lng, pts[0]!.lat]]] })

const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({
    code: '', name: '', type: 'service_area', location_type: 'local', toll_rm: '', shape: null as Point[] | null,
}))
function open(row?: Row) {
    editing.value = row ?? null
    show(row ? {
        code: row.code, name: row.name, type: row.type, location_type: row.location_type ?? 'local',
        toll_rm: row.toll_rm ? String(row.toll_rm) : '', shape: toPoints(row.polygon_geojson),
    } : {})
}
async function save() {
    const d = form.data
    if (!editing.value && (!d.shape || d.shape.length < 3)) {
        form.errors = { polygon_geojson: ['Draw the zone on the map (3 or more points)'] }
        return
    }
    const body = {
        code: d.code.trim().toUpperCase(), name: d.name, type: d.type, location_type: d.location_type, toll_rm: d.toll_rm === '' ? '0' : d.toll_rm,
        ...(d.shape && d.shape.length >= 3 ? { polygon_geojson: toPolygon(d.shape) } : {}),
    }
    const ok = await submit(() => (editing.value ? api.patch(`/zones/${editing.value.id}`, body) : api.post('/zones', body)))
    if (ok) {
        toast.add({ title: editing.value ? `${d.name} saved` : `${d.name} added`, color: 'success' })
        await list.load(list.pagination.value?.current_page ?? 1)
    }
}
const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: `Delete ${row.name}`,
    message: 'A zone that fares, bookings or commissions use cannot be deleted.',
    done: `${row.name} deleted`,
    run: async () => { await api.del(`/zones/${row.id}`); await list.load(list.pagination.value?.current_page ?? 1) },
})
const types = [{ label: 'Service area', value: 'service_area' }, { label: 'Taxi fare', value: 'taxi_fare' }, { label: 'Teeko fare', value: 'ride_fare' }, { label: 'Surge', value: 'surge' }]

const columns: TableColumn<Row>[] = [
    { accessorKey: 'code', header: 'Code' },
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'type', header: 'Type', cell: ({ row }) => statusLabel(row.original.type) },
    { accessorKey: 'location_type', header: 'Local or outstation', cell: ({ row }) => statusLabel(row.original.location_type ?? '-') },
    { accessorKey: 'toll_rm', header: 'Toll', cell: ({ row }) => (row.original.toll_rm ? formatRm(row.original.toll_rm) : '—') },
    { accessorKey: 'h3_resolution', header: 'H3 resolution' },
    { accessorKey: 'version', header: 'Version' },
    actionsColumn<Row>((row) => (canWrite.value ? [
        { label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) },
        { label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askDelete(row) },
    ] : [])),
]
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Zones"
        subject="zones"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :can-export="false"
        note="Shapes and limo fares are set under Pricing in the admin app."
        @page="list.load"
    >
        <template #actions>
            <UButton v-if="canWrite" label="Add" icon="i-bx-plus" @click="open()" />
            <USelect v-model="type" :items="[{ label: 'All types', value: undefined }, { label: 'Service area', value: 'service_area' }, { label: 'Taxi fare', value: 'taxi_fare' }, { label: 'Teeko fare', value: 'ride_fare' }]" placeholder="All types" class="w-40" />
        </template>
    </OpsListPage>

    <OpsFormModal v-model:open="form.open" :title="editing ? `Edit ${editing.name}` : 'Add Zone'" :saving="form.saving" :error="form.error" submit-label="Save" wide @submit="save">
        <OpsFormField label="Code" required :error="fieldError('code')"><UInput v-model="form.data.code" maxlength="32" class="w-full uppercase" /></OpsFormField>
        <OpsFormField label="Name" required :error="fieldError('name')"><UInput v-model="form.data.name" maxlength="120" class="w-full" /></OpsFormField>
        <OpsFormField label="Type" required :error="fieldError('type')"><USelect v-model="form.data.type" :items="types" class="w-full" /></OpsFormField>
        <OpsFormField label="Local or outstation" :error="fieldError('location_type')"><USelect v-model="form.data.location_type" :items="[{ label: 'Local', value: 'local' }, { label: 'Outstation', value: 'outstation' }]" class="w-full" /></OpsFormField>
        <OpsFormField label="Toll (RM)" :error="fieldError('toll_rm')"><UInput v-model="form.data.toll_rm" inputmode="decimal" placeholder="0.00" class="w-full" /></OpsFormField>
        <OpsFormField label="Shape" :required="!editing" full :error="fieldError('polygon_geojson') ?? fieldError('polygon_geojson.type')">
            <FleetAreaMap v-model="form.data.shape" />
            <span class="text-xs text-gray-500">Click the map to add points, drag to move, click a point to remove it.<template v-if="editing"> Leave as it is to keep the shape; a new shape makes a new version.</template></span>
        </OpsFormField>
    </OpsFormModal>
    <OpsDeleteModal :action="del" />
</template>
