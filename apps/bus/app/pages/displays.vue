<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

// Displays: the PIDS screens of this terminal (table `display_screens`; user, 22 Dec 2026: "Build the PIDS screen").
// Each screen has a code; its board opens at display.ttklia.com/{code} (Open screen) with its layout and platforms.
// display.ttklia.com/{terminal slug} shows every platform without setting a screen up (user, 31 Dec 2026). With no
// NUXT_PUBLIC_DISPLAY_URL the links use this host: bus.ttklia.com/pids/{code}, which keeps working.
// Create / Edit in a popup, Delete, and Reload screen (the screen reloads itself once within 20 seconds).
// GET/POST /api/ops/w/{workspace}/displays, PATCH/DELETE …/{id}, POST …/{id}/refresh. Permission: bus.displays.read / .write.
useHead({ title: 'Displays' })

interface Row extends Record<string, unknown> {
    id: number
    code: string
    layout: string
    platforms: string[] | null
    languages: string
    type: string
    show_departed_minutes: number
    last_seen_at: string | null
}
interface Platform { code: string; name: string }

const api = useApi()
const { slug } = useWorkspace()
const { can } = useMe()
const canWrite = computed(() => can('bus.displays.write'))
const toast = useToast()

const LAYOUTS = [
    { label: 'Departure board (all departures, table)', value: 'departure_board' },
    { label: 'Platform screen, landscape (next bus of each platform)', value: 'platform_landscape' },
    { label: 'Platform screen, portrait (next bus of each platform)', value: 'platform_portrait' },
]
// The three types of display (user, 31 Dec 2026).
const TYPES = [
    { label: 'Normal', value: 'normal', description: 'Departures, and each final call read out.' },
    { label: 'No sound', value: 'silent', description: 'Departures only.' },
    { label: 'With ads', value: 'ads', description: 'Ads on 25% of the screen; final calls read out.' },
]
const typeLabel = (v: string) => TYPES.find((t) => t.value === v)?.label ?? v
const layoutLabel = (v: string) => LAYOUTS.find((l) => l.value === v)?.label.split(' (')[0] ?? v
const LANGS = [
    { label: 'English', value: 'en' },
    { label: 'Bahasa Melayu', value: 'ms' },
    { label: '中文', value: 'zh' },
]

const platforms = useApiAll<Platform>({ path: '/locations', workspaceScoped: true, query: { type: 'platform' } })
const platformItems = computed(() =>
    [...platforms.rows.value].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })).map((p) => ({ label: p.name, value: p.code })),
)

const displayUrl = String(useRuntimeConfig().public.displayUrl ?? '').trim().replace(/\/+$/, '')
const screenUrl = (code: string) => `${displayUrl || `${window.location.origin}/pids`}/${encodeURIComponent(code)}`
const terminalUrl = computed(() => (slug.value ? screenUrl(slug.value) : ''))

// Seen in the last 2 minutes = the screen is showing the board.
const online = (row: Row) => !!row.last_seen_at && Date.now() - Date.parse(row.last_seen_at) < 120_000

const columns: TableColumn<Row>[] = [
    { accessorKey: 'code', header: 'Code' },
    { accessorKey: 'type', header: 'Type', cell: ({ row }) => typeLabel(row.original.type) },
    { accessorKey: 'layout', header: 'Layout', cell: ({ row }) => layoutLabel(row.original.layout) },
    { accessorKey: 'platforms', header: 'Platforms', cell: ({ row }) => (row.original.platforms?.length ? row.original.platforms.join(', ') : 'All') },
    { accessorKey: 'languages', header: 'Languages', cell: ({ row }) => String(row.original.languages ?? '').toUpperCase().replaceAll(',', ' · ') },
    {
        accessorKey: 'last_seen_at',
        header: 'Status',
        cell: ({ row }) => h('span', { class: ['inline-flex items-center gap-1.5 text-xs font-medium', online(row.original) ? 'text-success' : 'text-gray-500'] }, [
            h('span', { class: ['size-2 rounded-full', online(row.original) ? 'bg-success' : 'bg-gray-300'] }),
            online(row.original) ? 'Showing' : row.original.last_seen_at ? `Last seen ${formatDateTime(row.original.last_seen_at)}` : 'Never opened',
        ]),
    },
    {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => {
            const icon = (name: string) => h(resolveComponent('UIcon'), { name, class: 'size-5' })
            const btn = (name: string, label: string, onClick: () => void, cls = 'hover:text-primary') =>
                h('button', { type: 'button', title: label, 'aria-label': label, class: `text-gray-500 ${cls}`, onClick }, [icon(name)])
            return h('div', { class: 'flex items-center gap-3' }, [
                h('a', { href: screenUrl(row.original.code), target: '_blank', rel: 'noopener', title: 'Open screen', 'aria-label': 'Open screen', class: 'text-gray-500 hover:text-primary' }, [icon('i-bx-arrow-out-up-right-square')]),
                canWrite.value ? btn('i-bx-refresh-cw', 'Reload screen', () => reload(row.original)) : null,
                canWrite.value ? btn('i-bx-edit', 'Edit', () => openForm(row.original)) : null,
                canWrite.value ? btn('i-bx-trash', 'Delete', () => remove(row.original), 'hover:text-error') : null,
            ])
        },
    },
]

const search = ref('')
const list = useApiList<Row>({ search, path: '/displays', workspaceScoped: true })
onMounted(() => {
    list.load()
    platforms.load()
})

// ---------------------------------------------------------------- Create / Edit
const formOpen = ref(false)
const editing = ref<Row | null>(null)
const form = reactive({
    code: '',
    layout: 'departure_board',
    platforms: [] as string[],
    languages: ['en', 'ms', 'zh'] as string[],
    show_departed_minutes: 5,
    type: 'normal',
})
const errors = ref<Record<string, string[]>>({})
const message = ref<string | null>(null)
const saving = ref(false)
const fieldError = (name: string) => errors.value[name]?.[0] ?? Object.entries(errors.value).find(([k]) => k.startsWith(`${name}.`))?.[1]?.[0]

function openForm(row: Row | null) {
    editing.value = row
    form.code = row?.code ?? ''
    form.layout = row?.layout ?? 'departure_board'
    form.platforms = [...(row?.platforms ?? [])]
    form.languages = row ? String(row.languages ?? '').split(',').filter(Boolean) : ['en', 'ms', 'zh']
    form.show_departed_minutes = row?.show_departed_minutes ?? 5
    form.type = row?.type ?? 'normal'
    errors.value = {}
    message.value = null
    formOpen.value = true
}

async function save() {
    if (!slug.value) return
    errors.value = {}
    message.value = null
    if (!form.code.trim()) errors.value.code = ['Enter a code.']
    if (!form.languages.length) errors.value.languages = ['Pick at least one language.']
    if (form.layout !== 'departure_board' && !form.platforms.length) errors.value.platforms = ['Pick the platform(s) this screen stands at.']
    if (Object.keys(errors.value).length) return
    saving.value = true
    const body = {
        code: form.code.trim(),
        layout: form.layout,
        platforms: form.platforms.length ? form.platforms : null,
        languages: form.languages,
        show_departed_minutes: Number(form.show_departed_minutes) || 0,
        type: form.type,
    }
    try {
        if (editing.value) await api.patch(api.workspacePath(slug.value, `/displays/${editing.value.id}`), body)
        else await api.post(api.workspacePath(slug.value, '/displays'), body)
        formOpen.value = false
        toast.add({ title: editing.value ? 'Screen saved' : 'Screen added', color: 'success' })
        list.load()
    } catch (e) {
        const p = toProblem(e)
        errors.value = p?.errors ?? {}
        message.value = p?.detail ?? p?.title ?? 'Unable to save the screen.'
    } finally {
        saving.value = false
    }
}

async function remove(row: Row) {
    if (!slug.value || !confirm(`Delete screen ${row.code}? Its address stops working.`)) return
    try {
        await api.del(api.workspacePath(slug.value, `/displays/${row.id}`))
        toast.add({ title: `Screen ${row.code} deleted`, color: 'success' })
        list.load()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to delete the screen.', color: 'error' })
    }
}

async function reload(row: Row) {
    if (!slug.value) return
    try {
        await api.post(api.workspacePath(slug.value, `/displays/${row.id}/refresh`))
        toast.add({ title: `Screen ${row.code} reloads within 20 seconds`, color: 'success' })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to reload the screen.', color: 'error' })
    }
}

async function copy(text: string) {
    await navigator.clipboard?.writeText(text)
    toast.add({ title: 'Address copied', color: 'success' })
}
</script>

<template>
    <div>
        <OpsListPage
            v-model:search="search"
            title="Displays"
            subject="displays"
            :rows="list.rows.value"
            :columns="columns"
            :loading="list.pending.value"
            :pagination="list.pagination.value"
            :export-all="list.loadAll"
            :details="false"
            @page="list.load"
        >
            <template #actions>
                <UButton v-if="canWrite" label="Create Display" icon="i-bx-plus" @click="openForm(null)" />
            </template>
        </OpsListPage>

        <!-- The whole terminal's board, no set-up needed -->
        <div v-if="terminalUrl" class="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-(--ops-border) bg-(--ops-card) px-5 py-4 text-sm">
            <UIcon name="i-bx-tv" class="size-5 text-primary" />
            <span class="text-gray-600 dark:text-gray-300">Every platform of this terminal:</span>
            <a :href="terminalUrl" target="_blank" rel="noopener" class="font-medium text-primary hover:underline">{{ terminalUrl }}</a>
            <UButton size="xs" color="neutral" variant="outline" icon="i-bx-copy" label="Copy" @click="copy(terminalUrl)" />
            <span class="w-full text-xs text-gray-500">Open the address on the screen's PC in full screen (F11, or the display-agent). Each screen below has its own address: Open screen.</span>
        </div>

        <UModal v-model:open="formOpen" :title="editing ? `Edit screen ${editing.code}` : 'Create display'">
            <template #body>
                <div class="space-y-4">
                    <UAlert v-if="message" color="error" variant="soft" :title="message" />
                    <UFormField label="Code" required :error="fieldError('code')" help="Goes in the screen's address, e.g. LLP-HALL-1 or LLP-P3.">
                        <UInput v-model="form.code" class="w-full" placeholder="LLP-HALL-1" />
                    </UFormField>
                    <UFormField label="Type" required :error="fieldError('type')" :help="form.type === 'ads' ? 'Shows this terminal\'s active ads from Global settings, Ads. With none, the board fills the screen.' : 'In a hall with several screens, give only one of them sound.'">
                        <URadioGroup v-model="form.type" :items="TYPES" />
                    </UFormField>
                    <UFormField label="Layout" required :error="fieldError('layout')">
                        <USelect v-model="form.layout" :items="LAYOUTS" class="w-full" />
                    </UFormField>
                    <UFormField
                        label="Platforms"
                        :required="form.layout !== 'departure_board'"
                        :error="fieldError('platforms')"
                        :help="form.layout === 'departure_board' ? 'None picked = every platform.' : 'The platform(s) this screen stands at.'"
                    >
                        <USelectMenu v-model="form.platforms" :items="platformItems" value-key="value" multiple class="w-full" placeholder="All platforms" />
                    </UFormField>
                    <UFormField label="Languages" required :error="fieldError('languages')" help="Headings and statuses rotate through these.">
                        <UCheckboxGroup v-model="form.languages" :items="LANGS" orientation="horizontal" />
                    </UFormField>
                    <UFormField label="Minutes a departed bus stays on screen" :error="fieldError('show_departed_minutes')">
                        <UInput v-model.number="form.show_departed_minutes" type="number" min="0" max="60" class="w-32" />
                    </UFormField>
                </div>
            </template>
            <template #footer>
                <div class="flex w-full justify-end gap-2">
                    <UButton label="Cancel" color="neutral" variant="outline" @click="formOpen = false" />
                    <UButton :label="editing ? 'Save' : 'Create'" icon="i-bx-save" :loading="saving" @click="save" />
                </div>
            </template>
        </UModal>
    </div>
</template>
