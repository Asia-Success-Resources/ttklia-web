<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type PermitActions from './PermitActions.vue'
import type { PermitRow, PermitStanding } from '../utils/permits'

// A bus company's permits on its own page (user, 3 Jan 2027): its operator licence and route permit as they stand, every
// upload, and Upload / Review. The same documents as the Operator Permits page, for one company.
// GET /api/ops/w/{workspace}/bus/operator-permits?bus_company= and …/companies?bus_company=. Permission: bus.operators.read / write
const props = defineProps<{ companyId: number }>()

const api = useApi()
const { can } = useMe()
const { slug } = useWorkspace()
const canWrite = computed(() => can('bus.operators.write'))

const list = useApiList<PermitRow>({ path: '/bus/operator-permits', workspaceScoped: true, query: () => ({ bus_company: props.companyId }) })
const standing = ref<PermitStanding | null>(null)
const error = ref('')
async function loadStanding() {
    error.value = ''
    try {
        standing.value = (await api.get<{ data: PermitStanding[] }>(api.workspacePath(slug.value ?? '', '/bus/operator-permits/companies'), { bus_company: props.companyId })).data[0] ?? null
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load the permits.'
    }
}
const refresh = () => Promise.all([list.load(list.pagination.value?.current_page ?? 1), loadStanding()])
onMounted(refresh)

const actions = ref<InstanceType<typeof PermitActions> | null>(null)
const badge = ([label, color]: readonly [string, string]) => h(resolveComponent('UBadge'), { label, color, variant: 'soft' })
const columns = computed<TableColumn<PermitRow>[]>(() => [
    { accessorKey: 'submitted_at', header: 'Submitted', cell: ({ row }) => h('div', [h('div', formatDateTime(row.original.submitted_at)), h('div', { class: 'text-xs text-muted' }, row.original.submitted_by_name ?? '-')]) },
    { accessorKey: 'type', header: 'Document', cell: ({ row }) => (row.original.type === 'permit' ? 'Route permit' : 'Operator licence') },
    { accessorKey: 'number', header: 'No.', cell: ({ row }) => row.original.number ?? '-' },
    { accessorKey: 'expires_on', header: 'Licence ends', cell: ({ row }) => (row.original.expires_on ? formatDate(row.original.expires_on) : '-') },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => badge(permitStatus(row.original.status, row.original.missing_terminal)) },
    {
        id: 'action',
        header: '',
        cell: ({ row }) => h('div', { class: 'flex justify-end gap-1' }, [
            row.original.file_url ? h(resolveComponent('UButton'), { label: 'View', icon: 'i-bx-eye', size: 'xs', color: 'neutral', variant: 'ghost', onClick: () => actions.value?.preview(row.original) }) : null,
            canWrite.value && row.original.status !== 'accepted' ? h(resolveComponent('UButton'), { label: 'Review', icon: 'i-bx-check', size: 'xs', onClick: () => actions.value?.review(row.original) }) : null,
        ]),
    },
])
</script>

<template>
    <div class="rounded-2xl border border-(--ops-border) bg-(--ops-card) p-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
            <div>
                <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Permits</h3>
                <p class="mt-0.5 text-xs text-gray-500">APAD operator licence and route permit, uploaded by the operator or by staff.</p>
            </div>
            <UButton v-if="canWrite" label="Upload document" icon="i-bx-plus" @click="actions?.startUpload(companyId)" />
        </div>
        <UAlert v-if="error" class="mt-4" color="error" variant="soft" icon="i-bx-alert-circle" :title="error" />
        <dl v-if="standing" class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="rounded-lg border border-(--ops-border) p-4">
                <dt class="flex items-start justify-between gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
                    <span class="flex flex-wrap items-center gap-2">
                        Operator licence
                        <UBadge v-for="[label, color] in licenceStates(standing)" :key="label" :label="label" :color="color" variant="soft" size="sm" />
                    </span>
                    <UButton v-if="standing.licence_file?.file_url" label="View" icon="i-bx-eye" size="xs" color="neutral" variant="outline" class="shrink-0" aria-label="View operator licence" @click="actions?.preview(standing.licence_file)" />
                </dt>
                <dd class="mt-1 text-sm text-gray-500">
                    <template v-if="standing.expires_on">{{ standing.number ?? 'No number' }}. Ends {{ formatDate(standing.expires_on) }}<template v-if="standing.renew_by">, renew by {{ formatDate(standing.renew_by) }}</template>.</template>
                    <template v-else>No licence in force here yet.</template>
                </dd>
            </div>
            <div class="rounded-lg border border-(--ops-border) p-4">
                <dt class="flex items-start justify-between gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
                    <span class="flex flex-wrap items-center gap-2">
                        Route permit
                        <UBadge :label="permitStatus(standing.permit, standing.missing_terminal)[0]" :color="permitStatus(standing.permit, standing.missing_terminal)[1]" variant="soft" size="sm" />
                    </span>
                    <UButton v-if="standing.permit_file?.file_url" label="View" icon="i-bx-eye" size="xs" color="neutral" variant="outline" class="shrink-0" aria-label="View route permit" @click="actions?.preview(standing.permit_file)" />
                </dt>
                <dd class="mt-1 text-sm text-gray-500">{{ { none: 'No route permit here yet.', submitted: 'The system could not read it. Review it below.', accepted: 'This terminal is on it.', route_missing: 'This terminal is not on the latest permit.' }[standing.permit] }}</dd>
            </div>
        </dl>
        <UTable class="mt-4" :data="list.rows.value" :columns="columns" :loading="list.pending.value" empty="No documents uploaded yet.">
            <template v-if="list.pending.value" #empty><AppFetching /></template>
        </UTable>
        <OpsPagination v-if="list.pagination.value && list.pagination.value.last_page > 1" :meta="list.pagination.value" :loading="list.pending.value" @page="list.load" />
        <PermitActions ref="actions" @saved="refresh" />
    </div>
</template>
