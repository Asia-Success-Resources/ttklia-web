<script setup lang="ts" generic="T extends Record<string, unknown>">
import type { TableColumn } from '@nuxt/ui'
import type { PageMeta } from '../../../base/app/types/api'
import type { OpsListFilter } from '../types/ops'
import { downloadXlsx, xlsxFilterRange } from '../../../bus-common/app/utils/xlsx'

// One rounded-xl card: title, "Your most recent … list", Import / Export / Create on the right,
// full-width search row, then the table and numbered pagination as in ttklia-v2 (doc 09, "List page").
// With `ops.v2ListHeader` (bus) the search box, Filter, Export, Import and "Create {item}" all sit on the title row,
// as ttklia-v2's generic index (vebase) does; a page with its own #search slot keeps that on a row below.
// `filters` adds v2's Filter button: a panel of dropdowns with Apply and Reset (v-model:filter-values; `filter` on apply).
// `showTo` / `editTo` add v2's Actions column (show and edit icons, "show_and_edit"); `deletable` adds a trash icon
// there that emits `delete` (the page confirms).
// With `ops.listDetails` (bus) a table with no `showTo` still gets the View icon: it opens a side panel with every
// column of that row, so each list has a way to see a record in full (user, 2 Dec 2026).
// Export (user, 16 Dec 2026: "fix the other export button"): a page that listens to `export` does its own; any other
// gets the list as Excel from here: the table's own columns (their headers, and the text each cell shows: badges,
// links, dates), every row of `exportAll` (useApiList().loadAll: all pages with the current filters and search),
// else the rows on screen, with filter dropdowns on every column.
// Slots: #actions, #search, #table, #export, #before (between the page title and the list).
const props = withDefaults(
    defineProps<{
        title: string
        subject: string
        rows: T[]
        columns: TableColumn<T>[]
        loading?: boolean
        /** The page's place in the list (`useApiList().pagination`); no bar while it is null. */
        pagination?: PageMeta | null
        createTo?: string
        /** v2's button reads "Create {Model}"; defaults to "Create". */
        createLabel?: string
        canImport?: boolean
        canExport?: boolean
        note?: string
        /** Statuses a row can be switched to from its status cell; none = the cell only shows the status. */
        statusOptions?: string[]
        filters?: OpsListFilter[]
        showTo?: (row: T) => string | undefined
        editTo?: (row: T) => string | undefined
        deletable?: (row: T) => boolean
        /** false = no View (eye) icon from `ops.listDetails`, for a page whose columns already show everything. */
        details?: boolean
        /** Every row for the built-in Export (`useApiList().loadAll`); without it the rows on screen are exported. */
        exportAll?: () => Promise<T[]>
    }>(),
    {
        loading: false, pagination: null, createTo: undefined, createLabel: 'Create', canImport: false, canExport: true,
        note: undefined, statusOptions: () => [], filters: () => [], showTo: undefined, editTo: undefined, deletable: undefined, details: true,
        exportAll: undefined,
    },
)
const emit = defineEmits<{ page: [page: number]; export: []; import: []; status: [row: T, status: string]; filter: []; delete: [row: T] }>()
const search = defineModel<string>('search', { default: '' })
const filterValues = defineModel<Record<string, string | undefined>>('filterValues', { default: () => ({}) })
const slots = useSlots()
const listDetails = computed(() => !!(useAppConfig().ops as { listDetails?: boolean } | undefined)?.listDetails)
const v2Header = computed(() => !!(useAppConfig().ops as { v2ListHeader?: boolean } | undefined)?.v2ListHeader && !slots.search)

// The Filter panel edits a draft; Apply copies it to the page's values, Reset clears them (v2 index-filter).
const filterOpen = ref(false)
const draft = ref<Record<string, string | undefined>>({})
watch(filterOpen, (open) => {
    if (open) draft.value = { ...filterValues.value }
})
const ALL = '__all__'
const itemsFor = (f: OpsListFilter) => [{ label: f.emptyLabel ?? 'All', value: ALL }, ...(f.items ?? [])]
// A switch left at its default is no filter: not counted as active, and Reset puts it back.
const switchDefault = (f: OpsListFilter) => (f.defaultOn ? '1' : '0')
const switchOn = (f: OpsListFilter) => (draft.value[f.key] ?? switchDefault(f)) === '1'
function applyFilters() {
    const switches = Object.fromEntries(props.filters.filter((f) => f.type === 'switch').map((f) => [f.key, switchDefault(f)]))
    filterValues.value = Object.fromEntries(Object.entries(draft.value)
        .map(([k, v]) => [k, v === ALL || v === '' || (k in switches && v === switches[k]) ? undefined : v]))
    filterOpen.value = false
    emit('filter')
}
function resetFilters() {
    filterValues.value = {}
    filterOpen.value = false
    emit('filter')
}
const activeFilters = computed(() => Object.values(filterValues.value).filter((v) => v !== undefined && v !== '').length)

// Date columns show DD/MM/YYYY (doc 09, "Dates and times"): a column with no cell of its own whose key
// ends in `_at` gets date and time, one ending in `_date` (or `date`) gets the date only.
// The View panel: the row's columns top to bottom, each drawn by the table's own cell (badges, dates, money).
const viewing = ref<T | null>(null)
const viewOpen = computed({ get: () => viewing.value !== null, set: (open: boolean) => { if (!open) viewing.value = null } })
const detailFields = computed(() => {
    const row = viewing.value
    if (!row) return []
    return tableColumns.value.filter((c) => c.id !== 'actions').map((c, i) => {
        const key = 'accessorKey' in c ? String(c.accessorKey) : ''
        const label = typeof c.header === 'string' ? c.header : (c.id ?? key)
        let value: unknown = key ? row[key] : null
        if (typeof c.cell === 'function') {
            try {
                // Cells read row.original (and now and then getValue); that is all a list cell needs.
                value = (c.cell as (ctx: unknown) => unknown)({ row: { original: row, getValue: (k: string) => row[k] }, getValue: () => (key ? row[key] : undefined) })
            } catch {
                value = key ? row[key] : null
            }
        }
        return { id: `${i}-${label}`, label, value }
    }).filter((f) => f.label)
})

// ---------------------------------------------------------------- built-in Excel export
const ownExport = !!getCurrentInstance()?.vnode.props?.onExport
const exporting = ref(false)
/** The words a cell shows: text, a badge's label, a link's text, a status cell's status; icons give nothing. */
function cellText(v: unknown): string {
    if (v === null || v === undefined || typeof v === 'boolean') return ''
    if (typeof v === 'string' || typeof v === 'number') return String(v)
    if (Array.isArray(v)) return v.map(cellText).filter(Boolean).join(' ')
    if (typeof v === 'object') {
        const node = v as { props?: Record<string, unknown> | null; children?: unknown }
        if (node.props && typeof node.props.label === 'string') return node.props.label
        if (node.props && typeof node.props.status === 'string') return node.props.status
        const kids = node.children
        if (typeof kids === 'string' || Array.isArray(kids)) return cellText(kids)
        if (kids && typeof kids === 'object' && typeof (kids as { default?: unknown }).default === 'function') {
            try { return cellText((kids as { default: () => unknown }).default()) } catch { return '' }
        }
    }
    return ''
}
function cellOf(c: TableColumn<T>, row: T): string {
    const key = 'accessorKey' in c ? String(c.accessorKey) : ''
    if (typeof c.cell === 'function') {
        try {
            return cellText((c.cell as (ctx: unknown) => unknown)({ row: { original: row, getValue: (k: string) => row[k] }, getValue: () => (key ? row[key] : undefined) })).trim()
        } catch { /* fall back to the raw value */ }
    }
    const raw = key ? row[key] : null
    return Array.isArray(raw) ? raw.join(', ') : raw === null || raw === undefined || typeof raw === 'object' ? '' : String(raw)
}
async function onExport() {
    if (ownExport) {
        emit('export')
        return
    }
    const toast = useToast()
    exporting.value = true
    try {
        const rows = props.exportAll ? await props.exportAll() : props.rows
        const cols = tableColumns.value.filter((c) => c.id !== 'actions' && c.id !== 'select' && typeof c.header === 'string' && c.header !== '')
        const header = cols.map((c) => ({ v: c.header as string, s: 'header' as const }))
        const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' })
        const name = props.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'export'
        downloadXlsx(`${name}-${day}.xlsx`, [{
            name: props.title,
            widths: cols.map((c) => Math.min(Math.max(String(c.header).length + 4, 12), 40)),
            freezeRows: 1,
            filter: xlsxFilterRange(cols.length, rows.length + 1),
            rows: [header, ...rows.map((r) => cols.map((c) => cellOf(c, r)))],
        }])
        toast.add({ title: `${rows.length.toLocaleString()} ${props.subject} rows exported`, color: 'success' })
    } catch (e) {
        toast.add({ title: 'Export failed', description: e instanceof Error ? e.message : String(e), color: 'error' })
    } finally {
        exporting.value = false
    }
}

const DetailValue = (p: { value: unknown }) =>
    p.value === null || p.value === undefined || p.value === '' ? '-' : typeof p.value === 'object' ? (p.value as ReturnType<typeof h>) : String(p.value)

const tableColumns = computed<TableColumn<T>[]>(() => {
    const columns = props.columns.map((column) => {
        const key = 'accessorKey' in column ? String(column.accessorKey) : ''
        if (column.cell || !key) return column
        // Status columns as on fleet-management's boards: a coloured block, with the picker when the page allows it.
        if (key === 'status' || key.endsWith('_status')) {
            return {
                ...column,
                cell: ({ row }) => h(resolveComponent('OpsStatusCell'), {
                    status: row.original[key] as string | null,
                    options: key === 'status' ? props.statusOptions : [],
                    onChange: (status: string) => emit('status', row.original, status),
                }),
            }
        }
        if (key.endsWith('_at')) return { ...column, cell: ({ row }) => formatDateTime(row.original[key] as string | null) }
        if (key === 'date' || key.endsWith('_date')) return { ...column, cell: ({ row }) => formatDate(row.original[key] as string | null) }
        return column
    }) as TableColumn<T>[]
    const panel = listDetails.value && !props.showTo && props.details
    if (props.showTo || props.editTo || props.deletable || panel) {
        const icon = (name: string) => h(resolveComponent('UIcon'), { name, class: 'size-5' })
        const link = (to: string | undefined, name: string, label: string) =>
            to ? h(resolveComponent('NuxtLink'), { to, 'aria-label': label, title: label, class: 'text-gray-500 hover:text-primary' }, () => icon(name)) : null
        const view = (row: T) => panel
            ? h('button', { type: 'button', 'aria-label': 'View', title: 'View', class: 'text-gray-500 hover:text-primary', onClick: () => { viewing.value = row } }, [icon('i-bx-eye')])
            : link(props.showTo?.(row), 'i-bx-eye', 'View')
        columns.push({
            id: 'actions',
            header: 'Actions',
            cell: ({ row }) => h('div', { class: 'flex items-center gap-3' }, [
                view(row.original),
                link(props.editTo?.(row.original), 'i-bx-edit', 'Edit'),
                props.deletable?.(row.original)
                    ? h('button', { type: 'button', 'aria-label': 'Delete', title: 'Delete', class: 'text-gray-500 hover:text-error', onClick: () => emit('delete', row.original) }, [icon('i-bx-trash')])
                    : null,
            ]),
        })
    }
    return columns
})
</script>

<template>
    <div>
        <OpsBreadcrumb :title="props.title" />
        <slot name="before" />
        <div class="rounded-xl border border-(--ops-border) bg-(--ops-card)">
            <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                    <h3 class="text-base font-medium text-gray-800 dark:text-white/90">{{ props.title }}</h3>
                    <p class="text-sm text-gray-500">Your most recent {{ props.subject }} list</p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                    <UInput v-if="v2Header" v-model="search" icon="i-bx-search" placeholder="Search..." class="w-full sm:w-64" />
                    <UPopover v-if="props.filters.length" v-model:open="filterOpen" :content="{ align: 'end' }">
                        <UButton label="Filter" icon="i-bx-filter" color="neutral" variant="outline">
                            <template v-if="activeFilters" #trailing>
                                <UBadge :label="String(activeFilters)" size="sm" variant="soft" />
                            </template>
                        </UButton>
                        <template #content>
                            <div class="w-72 space-y-4 p-4">
                                <UFormField v-for="f in props.filters" :key="f.key" :label="f.label">
                                    <AppDateInput v-if="f.type === 'date'" v-model="draft[f.key] as string" />
                                    <UInput
                                        v-else-if="f.type === 'number'"
                                        type="number"
                                        min="0"
                                        :model-value="draft[f.key] ?? ''"
                                        :placeholder="f.placeholder"
                                        class="w-full"
                                        @update:model-value="draft[f.key] = $event === '' || $event === null ? undefined : String($event)"
                                    />
                                    <USwitch
                                        v-else-if="f.type === 'switch'"
                                        :model-value="switchOn(f)"
                                        :description="f.description"
                                        @update:model-value="draft[f.key] = $event ? '1' : '0'"
                                    />
                                    <USelect
                                        v-else
                                        :model-value="draft[f.key] ?? ALL"
                                        :items="itemsFor(f)"
                                        class="w-full"
                                        @update:model-value="draft[f.key] = $event as string"
                                    />
                                </UFormField>
                                <UButton label="Apply" block @click="applyFilters" />
                                <div class="text-center">
                                    <UButton label="Reset" variant="link" color="neutral" size="sm" @click="resetFilters" />
                                </div>
                            </div>
                        </template>
                    </UPopover>
                    <slot name="actions" />
                    <slot name="export">
                        <UButton v-if="props.canExport" label="Export" icon="i-bx-arrow-out-up-square-half" color="neutral" variant="outline" :loading="exporting" @click="onExport" />
                    </slot>
                    <UButton v-if="props.canImport" label="Import" icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" @click="emit('import')" />
                    <UButton v-if="props.createTo" :label="props.createLabel" icon="i-bx-plus" :to="props.createTo" />
                </div>
            </div>
            <div v-if="!v2Header" class="border-t border-gray-100 px-5 py-3 dark:border-gray-800">
                <slot name="search">
                    <UInput v-model="search" icon="i-bx-search" placeholder="Search…" class="w-full" />
                </slot>
            </div>
            <UAlert v-if="props.note" :description="props.note" color="warning" variant="subtle" class="mx-5 mb-3 w-auto" />
            <div class="border-t border-gray-100 dark:border-gray-800">
                <slot name="table">
                    <UTable :data="props.rows" :columns="tableColumns" :loading="props.loading" empty="No records yet">
                        <template v-if="props.loading" #empty><AppFetching /></template>
                    </UTable>
                </slot>
            </div>
            <OpsPagination v-if="props.pagination && props.pagination.total > 0" :meta="props.pagination" :loading="props.loading" @page="emit('page', $event)" />
        </div>
        <USlideover v-model:open="viewOpen" :title="`${props.title} details`">
            <template #body>
                <dl class="divide-y divide-gray-100 dark:divide-gray-800">
                    <div v-for="f in detailFields" :key="f.id" class="grid grid-cols-3 gap-3 py-2.5 text-sm">
                        <dt class="text-gray-500">{{ f.label }}</dt>
                        <dd class="col-span-2 wrap-break-word text-gray-800 dark:text-white/90"><DetailValue :value="f.value" /></dd>
                    </div>
                </dl>
            </template>
        </USlideover>
    </div>
</template>
