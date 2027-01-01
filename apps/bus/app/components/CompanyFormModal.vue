<script setup lang="ts">
// Create or edit a bus company, as ttklia-v2's Company createFields / updateFields: Name, Operator Code, System
// Provider, Show Online; plus v3's Show in Kiosk, Show on PIDS (the display screens), Status, how its trips arrive and who holds its seats, and the
// platform charge override. Not here: v2's Logo upload and API Password (the password lives in the secrets store).
// POST /api/ops/w/{workspace}/bus/companies, PATCH …/{id}. Permission: bus.operators.write.
export interface CompanyFormData extends Record<string, unknown> {
    id: number
    name: string
    operator_code: string
    system_provider_id: number
    sell_online: boolean
    show_in_kiosk: boolean
    show_on_pids: boolean
    status: string
    trip_source: string
    seat_authority: string
    platform_charge_override_rm: string
}

const props = defineProps<{ company?: Partial<CompanyFormData> | null }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [id: number] }>()

const api = useApi()
const { slug } = useWorkspace()
const toast = useToast()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

const blank = (): CompanyFormData => ({
    id: 0, name: '', operator_code: '', system_provider_id: 0, sell_online: true, show_in_kiosk: true, show_on_pids: true, status: 'active',
    trip_source: 'terminal_schedule', seat_authority: 'terminal', platform_charge_override_rm: '',
})
const f = useFormModal(blank)

// USelect cannot hold null: 0 = no system of its own.
const providers = useApiAll<{ id: number; name: string }>({ path: '/system-providers', workspaceScoped: true })
const providerItems = computed(() => [{ label: 'None (its own)', value: 0 }, ...providers.rows.value.map((p) => ({ label: p.name, value: p.id }))])
const yesNo = [{ label: 'Yes', value: true }, { label: 'No', value: false }]
const statuses = [{ label: 'Active', value: 'active' }, { label: 'Suspended', value: 'suspended' }]
const tripSources = [
    { label: 'Terminal schedule (from its routes)', value: 'terminal_schedule' },
    { label: 'Its system sends trips', value: 'provider_push' },
    { label: 'We fetch its trips', value: 'provider_pull' },
]
const seatAuthorities = [{ label: 'This terminal', value: 'terminal' }, { label: 'Its system', value: 'provider' }]

watch(open, (o) => {
    if (!o) return
    const c = props.company
    f.show(c ? {
        ...c,
        system_provider_id: c.system_provider_id ?? 0,
        platform_charge_override_rm: c.platform_charge_override_rm ?? '',
    } : {})
    if (!providers.rows.value.length) providers.load()
})
watch(() => f.form.open, (o) => {
    if (!o) open.value = false
})

async function save() {
    const d = f.form.data
    const body = {
        name: d.name, operator_code: d.operator_code, system_provider_id: d.system_provider_id || null,
        sell_online: d.sell_online, show_in_kiosk: d.show_in_kiosk, show_on_pids: d.show_on_pids, status: d.status, trip_source: d.trip_source,
        seat_authority: d.seat_authority, platform_charge_override_rm: d.platform_charge_override_rm === '' ? null : d.platform_charge_override_rm,
    }
    let id = d.id
    const ok = await f.submit(async () => {
        const res = d.id
            ? await api.patch<{ data: { id: number } }>(path(`/bus/companies/${d.id}`), body)
            : await api.post<{ data: { id: number } }>(path('/bus/companies'), body)
        id = res.data.id
    })
    if (ok) {
        toast.add({ title: d.id ? `${d.name} saved` : `${d.name} added`, color: 'success' })
        emit('saved', id)
    }
}
</script>

<template>
    <OpsFormModal v-model:open="f.form.open" :title="f.form.data.id ? `Edit ${f.form.data.name}` : 'Add Company'" :saving="f.form.saving" :error="f.form.error" @submit="save">
        <OpsFormField label="Name" required :error="f.fieldError('name')">
            <UInput v-model="f.form.data.name" maxlength="190" placeholder="Name" />
        </OpsFormField>
        <OpsFormField label="Operator Code" required :error="f.fieldError('operator_code')">
            <UInput v-model="f.form.data.operator_code" maxlength="20" placeholder="Operator Code" class="uppercase" />
        </OpsFormField>
        <OpsFormField label="System Provider" :error="f.fieldError('system_provider_id')">
            <USelect v-model="f.form.data.system_provider_id" :items="providerItems" :loading="providers.pending.value" />
        </OpsFormField>
        <OpsFormField label="Status" :error="f.fieldError('status')">
            <USelect v-model="f.form.data.status" :items="statuses" />
        </OpsFormField>
        <OpsFormField label="Show Online" :error="f.fieldError('sell_online')">
            <USelect v-model="f.form.data.sell_online" :items="yesNo" />
        </OpsFormField>
        <OpsFormField label="Show in Kiosk" :error="f.fieldError('show_in_kiosk')">
            <USelect v-model="f.form.data.show_in_kiosk" :items="yesNo" />
        </OpsFormField>
        <OpsFormField label="Show on PIDS" :error="f.fieldError('show_on_pids')">
            <USelect v-model="f.form.data.show_on_pids" :items="yesNo" />
        </OpsFormField>
        <OpsFormField label="Trips come from" :error="f.fieldError('trip_source')">
            <USelect v-model="f.form.data.trip_source" :items="tripSources" />
        </OpsFormField>
        <OpsFormField label="Seats held by" :error="f.fieldError('seat_authority')">
            <USelect v-model="f.form.data.seat_authority" :items="seatAuthorities" />
        </OpsFormField>
        <OpsFormField label="Platform charge override (RM)" :error="f.fieldError('platform_charge_override_rm')">
            <UInput v-model="f.form.data.platform_charge_override_rm" inputmode="decimal" placeholder="Terminal default" />
        </OpsFormField>
        <p v-if="f.form.data.id" class="text-xs text-gray-500 sm:col-span-2">The name is shared with every terminal this company runs from.</p>
    </OpsFormModal>
</template>
