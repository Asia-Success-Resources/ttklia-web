<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Drivers (doc 19): GM Drivers only (set in the ride app, doc 36; one added here is GM), with their code, phone,
// languages (for "Chinese-speaking driver" requests), status and licence and PSV expiry (red when past, amber within
// 60 days). Adding someone who is already a Public Driver switches them to GM Driver. No tier: they are all GM's. Add, edit, suspend, approve. GET/POST /drivers, PATCH /drivers/{id}, DELETE (suspend), POST …/approve.
// Terminate (user, 2 Jan 2027): left the company, with a reason. Gone from every list and picker except status Terminated here; their trips
// and pay stay in the reports. Reinstate brings them back approved. POST …/terminate {reason}, …/reinstate.
// Permission: fleet.drivers.read / write (doc 27).
useHead({ title: 'Drivers' })

interface Row extends Record<string, unknown> {
    id: number
    name: string
    phone_e164: string | null
    email: string | null
    driver_no: string | null
    licence_class: string
    languages: string[]
    status: string
    organisation_name: string | null
    base_name: string | null
    licence_expires_on: string | null
    psv_expires_on: string | null
    terminated_at: string | null
    terminated_reason: string | null
}

const LANGUAGES = ['malay', 'english', 'chinese', 'tamil'].map((l) => ({ label: statusLabel(l), value: l }))
const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.drivers.write'))
const options = useFleetOptions()

const search = ref('')
const status = ref<string | undefined>('approved')
const list = useApiList<Row>({ search, path: '/drivers', workspaceScoped: true, pageSize: 100, query: () => ({ status: status.value }) })
onMounted(() => list.load())
watch(status, () => list.load())
const reload = () => list.load(list.pagination.value?.current_page ?? 1)

const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({
    name: '', phone_e164: '', email: '', driver_no: '', licence_class: '', languages: [] as string[], base_poi_id: undefined as number | undefined,
}))
function open(row?: Row) {
    editing.value = row ?? null
    options.places.load()
    show(row ? {
        name: row.name, phone_e164: row.phone_e164 ?? '', email: row.email ?? '', driver_no: row.driver_no ?? '',
        licence_class: row.licence_class, languages: row.languages, base_poi_id: (row.base_poi_id as number | null) ?? undefined,
    } : {})
}
async function save() {
    let switched: Row | null = null
    const saved = await submit(async (d) => {
        const body = { name: d.name, email: d.email || null, driver_no: d.driver_no || null, licence_class: d.licence_class || null, languages: d.languages, base_poi_id: d.base_poi_id ?? null }
        if (editing.value) await api.patch(`/drivers/${editing.value.id}`, body)
        else {
            const added = (await api.post<{ data: Row & { switched_to_gm?: boolean } }>('/drivers', { ...body, phone_e164: d.phone_e164 })).data
            if (added?.switched_to_gm) switched = added
        }
    })
    if (saved) {
        const was = switched as Row | null
        toast.add(was
            ? { title: `${was.name} switched from Public to GM Driver`, description: `Already a driver (${statusLabel(was.status)}). Their saved details were kept.`, color: 'success' }
            : { title: `${form.data.name} saved`, color: 'success' })
        await reload()
    }
}
async function act(row: Row, what: 'approve' | 'suspend') {
    if (what === 'suspend' && !confirm(`Suspend ${row.name}? They are no longer offered jobs.`)) return
    try {
        if (what === 'approve') await api.post(`/drivers/${row.id}/approve`)
        else await api.del(`/drivers/${row.id}`)
        toast.add({ title: `${row.name} ${what === 'approve' ? 'approved' : 'suspended'}`, color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: fleetError(e), color: 'error' })
    }
}

const reasonAction = useReasonAction()
function terminate(row: Row) {
    reasonAction.ask({
        title: `Terminate ${row.name}`,
        description: 'For a driver who left the company. They get no more jobs, in the fleet or e-hailing, and leave the driver lists. Their past trips and pay stay in the reports.',
        submitLabel: 'Terminate',
        run: async (reason) => {
            await api.post(`/drivers/${row.id}/terminate`, { reason })
            toast.add({ title: `${row.name} terminated`, color: 'success' })
            await reload()
        },
    })
}
async function reinstate(row: Row) {
    if (!confirm(`Reinstate ${row.name}? They are approved again and can be given jobs.`)) return
    try {
        await api.post(`/drivers/${row.id}/reinstate`)
        toast.add({ title: `${row.name} reinstated`, color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: fleetError(e), color: 'error' })
    }
}

const today = todayYmd()
const soon = ymd(new Date(Date.now() + 60 * 86400_000))
const expiry = (d: string | null) => (d ? h('span', { class: d < today ? 'text-error font-medium' : d <= soon ? 'text-warning' : '' }, formatDate(d)) : '—')
const columns = computed<TableColumn<Row>[]>(() => [
    { accessorKey: 'name', header: 'Driver', cell: ({ row }) => h(resolveComponent('NuxtLink'), { to: `/drivers/${row.original.id}`, class: 'font-medium hover:underline' }, () => row.original.name) },
    { accessorKey: 'driver_no', header: 'Code' },
    { accessorKey: 'phone_e164', header: 'Phone' },
    { accessorKey: 'languages', header: 'Languages', cell: ({ row }) => row.original.languages.join(', ') || '—' },
    { accessorKey: 'licence_expires_on', header: 'Licence', cell: ({ row }) => expiry(row.original.licence_expires_on) },
    { accessorKey: 'psv_expires_on', header: 'PSV', cell: ({ row }) => expiry(row.original.psv_expires_on) },
    { accessorKey: 'status', header: 'Status' },
    ...(status.value === 'terminated'
        ? [{ accessorKey: 'terminated_at', header: 'Terminated', cell: ({ row }) => h('div', [h('div', row.original.terminated_at ? formatDateTime(row.original.terminated_at) : '—'), h('div', { class: 'text-xs text-gray-500' }, row.original.terminated_reason ?? '')]) } as TableColumn<Row>]
        : []),
    actionsColumn<Row>((row) => [
        { label: 'View', icon: 'i-bx-eye', onSelect: () => navigateTo(`/drivers/${row.id}`) },
        ...(canWrite.value && row.status === 'terminated' ? [{ label: 'Reinstate', icon: 'i-bx-undo', onSelect: () => reinstate(row) }] : []),
        ...(canWrite.value && row.status !== 'terminated' ? [{ label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) }] : []),
        ...(canWrite.value && !['approved', 'terminated'].includes(row.status) ? [{ label: 'Approve', icon: 'i-bx-check', onSelect: () => act(row, 'approve') }] : []),
        ...(canWrite.value && row.status === 'approved' ? [{ label: 'Suspend', icon: 'i-bx-block', color: 'error' as const, onSelect: () => act(row, 'suspend') }] : []),
        ...(canWrite.value && row.status !== 'terminated' ? [{ label: 'Terminate', icon: 'i-bx-user-x', color: 'error' as const, onSelect: () => terminate(row) }] : []),
    ]),
])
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
            <USelect v-model="status" :items="[{ label: 'Approved', value: 'approved' }, { label: 'Applied', value: 'applied' }, { label: 'Suspended', value: 'suspended' }, { label: 'Terminated', value: 'terminated' }, { label: 'All current', value: undefined }]" placeholder="All current" class="w-36" />
            <UButton v-if="canWrite" label="Add driver" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>
    <OpsReasonModal :action="reasonAction" />

    <OpsFormModal v-model:open="form.open" :title="editing ? `Edit ${editing.name}` : 'Add Driver'" :saving="form.saving" :error="form.error" submit-label="Save Driver" @submit="save">
        <OpsFormField label="Name" required :error="fieldError('name')"><UInput v-model="form.data.name" class="w-full" /></OpsFormField>
        <OpsFormField label="Phone (+60…)" :required="!editing" :error="fieldError('phone_e164')"><UInput v-model="form.data.phone_e164" :disabled="!!editing" placeholder="+60123456789" class="w-full" /></OpsFormField>
        <OpsFormField label="Email" :error="fieldError('email')"><UInput v-model="form.data.email" type="email" class="w-full" /></OpsFormField>
        <OpsFormField label="Driver code" :error="fieldError('driver_no')"><UInput v-model="form.data.driver_no" class="w-full uppercase" /></OpsFormField>
        <OpsFormField label="Licence class" :error="fieldError('licence_class')"><UInput v-model="form.data.licence_class" placeholder="D, E, GDL…" class="w-full" /></OpsFormField>
        <OpsFormField label="Base (for fuel distances)" full :error="fieldError('base_poi_id')">
            <USelectMenu v-model="form.data.base_poi_id" :items="[{ label: '—', value: undefined }, ...options.items.places.value]" value-key="value" class="w-full" />
        </OpsFormField>
        <OpsFormField label="Languages" full :error="fieldError('languages')"><UCheckboxGroup v-model="form.data.languages" :items="LANGUAGES" orientation="horizontal" /></OpsFormField>
    </OpsFormModal>
</template>
