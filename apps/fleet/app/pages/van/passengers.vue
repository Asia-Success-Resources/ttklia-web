<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Passengers (user, 9 Dec 2026): one per Genting card, which is unique, with the name on the IC (required) and an
// optional phone. A van booking (public form or the van board) with a known card may skip the name: it is filled from
// here. New cards from bookings are added on their own; "Import from bookings" adds any card from past van bookings
// not saved yet. GET/POST /fleet/passengers, PATCH/DELETE …/{id}, POST …/import. Permission: fleet.passengers.read / write.
useHead({ title: 'Passengers' })

interface Row extends Record<string, unknown> {
    id: number
    genting_id: string
    name: string
    phone: string | null
    created_at: string
}

const api = useFleetApi()
const toast = useToast()
const { can } = useMe()
const canWrite = computed(() => can('fleet.passengers.write'))

const search = ref('')
const list = useApiList<Row>({ search, path: '/fleet/passengers', workspaceScoped: true })
onMounted(() => list.load())
const reload = () => list.load(list.pagination.value?.current_page ?? 1)

const del = useDeleteAction()
const askDelete = (row: Row) => del.ask({
    title: `Delete ${row.name}`,
    message: `Genting card ${row.genting_id}. Past bookings keep their names; the next booking with this card must give the name again.`,
    done: `${row.name} deleted`,
    run: async () => { await api.del(`/fleet/passengers/${row.id}`); await reload() },
})

const editing = ref<Row | null>(null)
const { form, fieldError, show, submit } = useFormModal(() => ({ genting_id: '', name: '', phone: '' }))
function open(row?: Row) {
    editing.value = row ?? null
    show(row ? { genting_id: row.genting_id, name: row.name, phone: row.phone ?? '' } : {})
}
async function save() {
    const saved = await submit(async (d) => {
        const body = { genting_id: d.genting_id, name: d.name, phone: d.phone || null }
        if (editing.value) await api.patch(`/fleet/passengers/${editing.value.id}`, body)
        else await api.post('/fleet/passengers', body)
    })
    if (saved) {
        toast.add({ title: `${form.data.name} saved`, color: 'success' })
        await reload()
    }
}

const importing = ref(false)
async function importFromBookings() {
    importing.value = true
    try {
        const res = (await api.post<{ data: { read: number; added: number } }>('/fleet/passengers/import')).data
        toast.add({ title: res.added ? `${res.added} passenger${res.added === 1 ? '' : 's'} added` : 'No new Genting cards in the van bookings', color: 'success' })
        await list.load()
    } catch (e) {
        toast.add({ title: fleetError(e, 'Import failed'), color: 'error' })
    } finally {
        importing.value = false
    }
}

const columns: TableColumn<Row>[] = [
    { accessorKey: 'genting_id', header: 'Genting Card No' },
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'phone', header: 'Phone', cell: ({ row }) => row.original.phone || '—' },
    { accessorKey: 'created_at', header: 'Added', cell: ({ row }) => formatDate(row.original.created_at) },
    actionsColumn<Row>((row) => (canWrite.value ? [
        { label: 'Edit', icon: 'i-bx-edit', onSelect: () => open(row) },
        { label: 'Delete', icon: 'i-bx-trash', color: 'error' as const, onSelect: () => askDelete(row) },
    ] : [])),
]
</script>

<template>
    <OpsListPage v-model:search="search" title="Passengers" subject="passengers" :rows="list.rows.value" :columns="columns" :loading="list.pending.value" :pagination="list.pagination.value" :can-export="false" @page="list.load">
        <template #actions>
            <UButton v-if="canWrite" label="Import from bookings" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" :loading="importing" @click="importFromBookings" />
            <UButton v-if="canWrite" label="Add" icon="i-bx-plus" @click="open()" />
        </template>
    </OpsListPage>
    <p class="mt-3 text-sm text-gray-500">A booking with a saved Genting card can leave the name empty: it is filled from here.</p>

    <OpsFormModal v-model:open="form.open" :title="editing ? `Edit ${editing.name}` : 'Add Passenger'" :saving="form.saving" :error="form.error" submit-label="Save" @submit="save">
        <OpsFormField label="Genting Card No" required :error="fieldError('genting_id')"><UInput v-model="form.data.genting_id" class="w-full" /></OpsFormField>
        <OpsFormField label="Name (as on IC)" required :error="fieldError('name')"><UInput v-model="form.data.name" class="w-full" /></OpsFormField>
        <OpsFormField label="Phone" :error="fieldError('phone')"><UInput v-model="form.data.phone" type="tel" inputmode="tel" placeholder="012-345 6789" class="w-full" /></OpsFormField>
    </OpsFormModal>
    <OpsDeleteModal :action="del" />
</template>
