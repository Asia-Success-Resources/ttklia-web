<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { LimoStatusAction, LimoStatusOption } from '~/utils/limoBoard'

// Limo statuses (user, 3 Dec 2026): the limo board's status colours, kept here instead of in code. Each has a label, a
// colour and what picking it does (colour only, standby, or one of the closing actions). The order here is the
// board's. A status bookings use cannot be deleted or change what it does; rename or recolour it instead.
// GET/POST /fleet/limo-statuses, PATCH/DELETE …/{id}, POST …/order. Permission: fleet.settings.read / write.
useHead({ title: 'Limo statuses' })

type Row = LimoStatusOption & Record<string, unknown>

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.settings.write'))
const limoStatuses = useLimoStatuses()

const search = ref('')
async function reload() {
    try {
        await limoStatuses.load(true)
    } catch (e) {
        toast.add({ title: fleetError(e, 'Could not load the statuses'), color: 'error' })
    }
}
onMounted(reload)
const rows = computed<Row[]>(() => {
    const q = search.value.trim().toLowerCase()
    const all = limoStatuses.statuses.value as Row[]
    return q ? all.filter((s) => s.label.toLowerCase().includes(q)) : all
})
const actionLabel = (a: LimoStatusAction) => LIMO_STATUS_ACTIONS.find((x) => x.value === a)?.label ?? a
// One status per action, except colour only: the form offers the free ones.
const actionItems = computed(() => LIMO_STATUS_ACTIONS
    .filter((a) => a.value === 'none' || a.value === editing.value?.action
        || !limoStatuses.statuses.value.some((s) => s.action === a.value))
    .map((a) => ({ label: a.label, value: a.value })))

const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({ label: '', color: '#4a86e8', action: 'none' as LimoStatusAction }))
function open(row?: Row) {
    editing.value = row ?? null
    show(row ? { label: row.label, color: row.color, action: row.action } : {})
}
async function save() {
    const saved = await submit(async (d) => {
        const body = { label: d.label.trim(), color: d.color, action: d.action }
        if (editing.value) await api.patch(`/fleet/limo-statuses/${editing.value.id}`, body)
        else await api.post('/fleet/limo-statuses', body)
    })
    if (saved) {
        toast.add({ title: 'Status saved', color: 'success' })
        await reload()
    }
}
async function remove(row: Row) {
    if (!confirm(`Delete the status ${row.label}?`)) return
    try {
        await api.del(`/fleet/limo-statuses/${row.id}`)
        toast.add({ title: `${row.label} deleted`, color: 'success' })
        await reload()
    } catch (e) {
        toast.add({ title: fleetError(e), color: 'error' })
    }
}
async function move(row: Row, by: -1 | 1) {
    const ids = limoStatuses.statuses.value.map((s) => s.id)
    const i = ids.indexOf(row.id)
    const j = i + by
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
    try {
        await api.post('/fleet/limo-statuses/order', { ids })
        await reload()
    } catch (e) {
        toast.add({ title: fleetError(e), color: 'error' })
        await reload()
    }
}

const chip = (bg: string) => ({ backgroundColor: bg, color: statusTextColor(bg) })
const columns = computed<TableColumn<Row>[]>(() => [
    {
        accessorKey: 'label',
        header: 'Status',
        cell: ({ row }) => h('span', { class: 'inline-block min-w-40 rounded-sm px-3 py-1 text-center text-sm font-medium', style: chip(row.original.color) }, row.original.label),
    },
    { accessorKey: 'action', header: 'When picked', cell: ({ row }) => actionLabel(row.original.action) },
    { accessorKey: 'bookings', header: 'Bookings', cell: ({ row }) => String(row.original.bookings ?? 0) },
    actionsColumn<Row>((row) => (canWrite.value ? [
        { label: 'Move up', icon: 'i-bx-arrow-up', disabled: limoStatuses.statuses.value[0]?.id === row.id || !!search.value, onSelect: () => move(row, -1) },
        { label: 'Move down', icon: 'i-bx-arrow-down', disabled: limoStatuses.statuses.value.at(-1)?.id === row.id || !!search.value, onSelect: () => move(row, 1) },
        { label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) },
        { label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, disabled: (row.bookings ?? 0) > 0, onSelect: () => remove(row) },
    ] : [])),
])
</script>

<template>
    <OpsListPage v-model:search="search" title="Limo statuses" subject="statuses" :rows="rows" :columns="columns" :loading="limoStatuses.pending.value" :can-export="false">
        <template #actions>
            <UButton v-if="canWrite" label="New status" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>
    <p class="mt-3 text-sm text-gray-500">
        The board lists these in this order, then the trip's own progress (Confirmed, Assigned, In progress, Completed).
        Waiting charge is not a status: set its hours from the status popover, and it shows in Remarks with the charge (rate per hour in Settings).
    </p>

    <OpsFormModal v-model:open="form.open" :title="editing ? 'Edit Limo Status' : 'New Limo Status'" :saving="form.saving" :error="form.error" submit-label="Save Status" @submit="save">
        <OpsFormField label="Name" required :error="fieldError('label')"><UInput v-model="form.data.label" maxlength="60" class="w-full" /></OpsFormField>
        <OpsFormField label="Colour" required :error="fieldError('color')">
            <div class="flex items-center gap-2">
                <input v-model="form.data.color" type="color" aria-label="Colour" class="h-9 w-12 cursor-pointer rounded border border-default bg-transparent">
                <UInput v-model="form.data.color" class="w-32" />
                <span class="rounded-sm px-3 py-1 text-sm font-medium" :style="chip(form.data.color)">{{ form.data.label || 'Preview' }}</span>
            </div>
        </OpsFormField>
        <OpsFormField
            label="When picked"
            required
            :error="fieldError('action')"
            :hint="editing && (editing.bookings ?? 0) > 0 ? 'Bookings use this status, so what it does stays.' : 'Closing ones ask for the reason, charge or who takes the job.'"
        >
            <USelect v-model="form.data.action" :items="actionItems" :disabled="!!editing && (editing.bookings ?? 0) > 0" class="w-full" />
        </OpsFormField>
    </OpsFormModal>
</template>
