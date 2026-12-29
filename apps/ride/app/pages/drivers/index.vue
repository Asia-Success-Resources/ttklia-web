<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { DriverRow } from '~/utils/rideDrivers'

// Drivers (table `drivers`, doc 07): every driver Teeko can offer rides to, with code, phone, tier, languages, licence
// and PSV expiry, rating and status. Applications are approved or rejected (with a reason) here.
// Each driver has a driver source (doc 36): GM Driver, Public Driver or both; a GM Driver's accept beats a Public
// Driver's on the same booking. A driver with the GM title shows GM only, never Public beside it.
// A driver is not tied to one car: ops set today's car (it ends at the end of the day). Without one, the car they have
// in old Teeko shows. "Old Teeko" lists only the drivers who came from there (badge Teeko).
// Edit changes a driver's details (DriverEditModal).
// GET /ops/w/{workspace}/drivers, POST …/{id}/approve, …/{id}/reject, PATCH …/{id}/source, GET/PUT/DELETE …/{id}/car.
// Permission: ride.drivers.read / write (doc 27).
useHead({ title: 'Drivers' })

const api = useRideApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('ride.drivers.write'))

const search = ref('')
const status = ref<string | undefined>(undefined)
const tier = ref<string | undefined>(undefined)
// GM Drivers stay out of the list until the source filter asks for them (GM Driver, or All sources).
const source = ref<string | undefined>('public')
const origin = ref<string | undefined>(undefined)
const list = useApiList<DriverRow>({ search, path: '/drivers', workspaceScoped: true, pageSize: 100, query: () => ({ status: status.value, tier: tier.value, source: source.value, origin: origin.value }) })
onMounted(() => list.load())
watch([status, tier, source, origin], () => list.load())
const reload = () => list.load(list.pagination.value?.current_page ?? 1)

async function approve(row: DriverRow) {
    try {
        await api.post(`/drivers/${row.id}/approve`)
        toast.add({ title: `${row.name ?? 'Driver'} approved`, color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: rideError(e), color: 'error' })
    }
}
const reasonAction = useReasonAction()
function reject(row: DriverRow) {
    reasonAction.ask({
        title: `Reject ${row.name ?? 'this application'}`,
        submitLabel: 'Reject',
        run: async (reason) => {
            await api.post(`/drivers/${row.id}/reject`, { reason })
            toast.add({ title: 'Application rejected', color: 'success' })
            await reload()
        },
    })
}

const editModal = useTemplateRef<{ open: (row: DriverRow) => Promise<void> }>('editModal')

// Driver source: two switches, at least one on.
const sourceForm = useFormModal(() => ({ id: 0, name: '', is_gm_driver: false, is_public_driver: true }))
function editSource(row: DriverRow) {
    sourceForm.show({ id: row.id, name: row.name ?? 'Driver', is_gm_driver: row.is_gm_driver, is_public_driver: row.is_public_driver })
}
async function saveSource() {
    const ok = await sourceForm.submit((d) => api.patch(`/drivers/${d.id}/source`, { is_gm_driver: d.is_gm_driver, is_public_driver: d.is_public_driver }))
    if (ok) {
        toast.add({ title: 'Driver source saved', color: 'success' })
        await reload()
    }
}
// Today's car: a plate typed in or picked from the plates the driver drove lately.
const carForm = useFormModal(() => ({ id: 0, name: '', plate_no: '', current: null as string | null, recent: [] as string[] }))
async function editCar(row: DriverRow) {
    carForm.show({ id: row.id, name: row.name && row.name !== '-' ? row.name : 'Driver', plate_no: row.car_today ?? '', current: row.car_today })
    try {
        const d = (await api.get<{ data: { plate_no: string | null; recent: string[] } }>(`/drivers/${row.id}/car`)).data
        carForm.form.data.recent = d.recent
    } catch {
        // The plate can still be typed in.
    }
}
async function saveCar() {
    const ok = await carForm.submit((d) => api.put(`/drivers/${d.id}/car`, { plate_no: d.plate_no }))
    if (ok) {
        toast.add({ title: 'Car set for today', color: 'success' })
        await reload()
    }
}
async function clearCar() {
    const ok = await carForm.submit((d) => api.del(`/drivers/${d.id}/car`))
    if (ok) {
        toast.add({ title: 'Car cleared', color: 'success' })
        await reload()
    }
}

const sourceBadges = (r: DriverRow) =>
    h('div', { class: 'flex gap-1' }, [
        r.is_gm_driver ? h(resolveComponent('UBadge'), { color: 'primary', variant: 'soft', size: 'sm' }, () => 'GM') : null,
        r.is_public_driver && !r.is_gm_driver ? h(resolveComponent('UBadge'), { color: 'neutral', variant: 'soft', size: 'sm' }, () => 'Public') : null,
        r.from_teeko ? h(resolveComponent('UBadge'), { color: 'info', variant: 'soft', size: 'sm' }, () => 'Teeko') : null,
    ])

const today = todayYmd()
const expiry = (d: string | null) => (d ? h('span', { class: d < today ? 'font-medium text-error' : '' }, formatDate(d)) : '—')
const columns: TableColumn<DriverRow>[] = [
    { accessorKey: 'name', header: 'Driver', cell: ({ row }) => h('div', [h('div', { class: 'font-medium' }, row.original.name && row.original.name !== '-' ? row.original.name : '—'), h('div', { class: 'text-xs text-gray-500' }, row.original.driver_no ?? '')]) },
    { accessorKey: 'phone_e164', header: 'Phone', cell: ({ row }) => row.original.phone_e164 ?? '—' },
    { accessorKey: 'tier', header: 'Tier', cell: ({ row }) => tierLabel(row.original.tier) },
    { accessorKey: 'driver_source', header: 'Source', cell: ({ row }) => sourceBadges(row.original) },
    { accessorKey: 'car_today', header: 'Car today', cell: ({ row }) => row.original.car_today ?? h('span', { class: 'text-gray-400' }, 'Not set') },
    { accessorKey: 'languages', header: 'Languages', cell: ({ row }) => row.original.languages.map((l) => l.toUpperCase()).join(', ') || '—' },
    { accessorKey: 'licence_expires_on', header: 'Licence expiry', cell: ({ row }) => expiry(row.original.licence_expires_on) },
    { accessorKey: 'psv_expires_on', header: 'PSV', cell: ({ row }) => h('div', [h('div', [expiry(row.original.psv_expires_on)]), row.original.psv_no ? h('div', { class: 'text-xs text-gray-500' }, row.original.psv_no) : null]) },
    { accessorKey: 'rating_avg', header: 'Rating', cell: ({ row }) => (row.original.rating_avg ? `${Number(row.original.rating_avg).toFixed(1)} ★` : '—') },
    { accessorKey: 'status', header: 'Status' },
    actionsColumn<DriverRow>((row) => [
        ...(canWrite.value && ['applied', 'suspended'].includes(row.status) ? [{ label: 'Approve', icon: 'i-bx-check-circle', onSelect: () => approve(row) }] : []),
        ...(canWrite.value && row.status === 'applied' ? [{ label: 'Reject', icon: 'i-bx-x-circle', color: 'error' as const, onSelect: () => reject(row) }] : []),
        ...(canWrite.value && row.status === 'approved' ? [{ label: "Set today's car", icon: 'i-bx-car', onSelect: () => editCar(row) }] : []),
        ...(canWrite.value ? [{ label: 'Edit', icon: 'i-bx-edit', onSelect: () => editModal.value?.open(row) }] : []),
        ...(canWrite.value ? [{ label: 'Driver source', icon: 'i-bx-user-check', onSelect: () => editSource(row) }] : []),
    ]),
]
</script>

<template>
    <OpsListPage
        v-model:search="search"
        title="Drivers"
        subject="drivers"
        :rows="list.rows.value"
        :columns="columns"
        :loading="list.pending.value"
        :pagination="list.pagination.value"
        :can-export="false"
        @page="list.load"
    >
        <template #actions>
            <USelect v-model="origin" :items="DRIVER_ORIGINS" placeholder="All drivers" class="w-32" />
            <USelect v-model="tier" :items="[{ label: 'All tiers', value: undefined }, ...DRIVER_TIERS]" placeholder="All tiers" class="w-36" />
            <USelect v-model="source" :items="DRIVER_SOURCES" placeholder="All sources" class="w-36" />
            <USelect v-model="status" :items="DRIVER_STATUSES" placeholder="All" class="w-32" />
        </template>
    </OpsListPage>
    <OpsReasonModal :action="reasonAction" />
    <DriverEditModal ref="editModal" @saved="reload" />
    <OpsFormModal v-model:open="sourceForm.form.open" :title="`Driver source: ${sourceForm.form.data.name}`" :saving="sourceForm.form.saving" :error="sourceForm.form.error" submit-label="Save" @submit="saveSource">
        <OpsFormField label="GM Driver" :error="sourceForm.fieldError('is_gm_driver')"><OpsStatusToggle v-model="sourceForm.form.data.is_gm_driver" active-label="Yes" inactive-label="No" /></OpsFormField>
        <OpsFormField label="Public Driver" :error="sourceForm.fieldError('is_public_driver')"><OpsStatusToggle v-model="sourceForm.form.data.is_public_driver" active-label="Yes" inactive-label="No" /></OpsFormField>
        <p class="col-span-full text-sm text-gray-500">A GM Driver gets a booking over a Public Driver who accepted the same booking, every time. A driver with both counts as GM and shows as GM only in the list. The fleet shows GM Drivers only. GM-only drivers get Genting trips only.</p>
    </OpsFormModal>
    <OpsFormModal v-model:open="carForm.form.open" :title="`Today's car: ${carForm.form.data.name}`" :saving="carForm.form.saving" :error="carForm.form.error" submit-label="Set for today" @submit="saveCar">
        <OpsFormField label="Plate number" :error="carForm.fieldError('plate_no')">
            <UInput v-model="carForm.form.data.plate_no" placeholder="WXY1234" maxlength="20" class="w-full uppercase" />
        </OpsFormField>
        <div v-if="carForm.form.data.recent.length" class="col-span-full flex flex-wrap items-center gap-2">
            <span class="text-sm text-gray-500">Drove lately:</span>
            <UButton v-for="p in carForm.form.data.recent" :key="p" size="xs" color="neutral" :variant="carForm.form.data.plate_no === p ? 'solid' : 'soft'" @click="carForm.form.data.plate_no = p">{{ p }}</UButton>
        </div>
        <p class="col-span-full text-sm text-gray-500">The car holds until the end of today. Tomorrow the driver's car from old Teeko shows again, if they have one. A new plate is added as a car.</p>
        <div v-if="carForm.form.data.current" class="col-span-full">
            <UButton size="sm" color="error" variant="soft" icon="i-bx-x" :disabled="carForm.form.saving" @click="clearCar">Clear {{ carForm.form.data.current }}</UButton>
        </div>
    </OpsFormModal>
</template>
