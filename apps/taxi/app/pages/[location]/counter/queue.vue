<script setup lang="ts">
// Counter: queue (doc 20): Line A and Line B as they stand, asked for again every 5 seconds. Staff call the next taxi in
// turn or one out of turn, take a ticket for a driver without the app, and clear a ticket (two people, doc 20).
// GET /ops/w/{ws}/taxi/lines, POST …/taxi/lines/{code}/call-next, POST …/taxi/tickets, POST …/taxi/tickets/{number}/call
// and /clear (ttklia-api TaxiLineController, TaxiTicketController). Permission: taxi.counter.read / .write, taxi.tickets.write.
// TODO(api): live from the `private-taxi.{workspace}.queue.{code}` channel once broadcasts are built (doc 10).
useHead({ title: 'Counter: queue' })

definePageMeta({ layout: 'counter' })

interface Ticket {
    number: string
    status: string
    kind: string
    vehicle_class: string | null
    plate_no: string | null
    driver_no: string | null
    driver_name: string | null
    cucuk: boolean
    owner_vehicle: boolean
    clear_requested: boolean
    issued_at: string
}

interface Line {
    code: string
    name: string
    status: string
    classes: { vehicle_class: string; call_limit: number; waiting: number; called: number; entered: number; on_hold: number }[]
    queue: Ticket[]
}

const api = useApi()
const { slug } = useWorkspace()
const toast = useToast()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)

const lines = ref<Line[]>([])
const problem = ref<string | null>(null)
const loaded = ref(false)
let timer: ReturnType<typeof setInterval> | null = null

async function poll() {
    if (!slug.value) return
    try {
        lines.value = (await api.get<{ data: Line[] }>(path('/taxi/lines'))).data ?? []
        problem.value = null
    } catch (e) {
        // Keep the last queue on screen, but say it is old.
        problem.value = toProblem(e)?.detail ?? 'The queue could not be refreshed.'
    } finally {
        loaded.value = true
    }
}

onMounted(() => {
    poll()
    timer = setInterval(poll, 5000)
})
onBeforeUnmount(() => timer && clearInterval(timer))

const busy = ref<string | null>(null)

async function act(key: string, url: string, body: Record<string, unknown>, done: (ticket: Ticket) => string): Promise<string | null> {
    if (busy.value) return null
    busy.value = key
    try {
        const res = await api.post<{ data: Ticket }>(path(url), body)
        toast.add({ title: done(res.data), color: 'success' })
        await poll()
        return 'done'
    } catch (e) {
        const p = toProblem(e)
        if (p?.code === 'ticket_exists') return p.code
        toast.add({ title: p?.detail ?? 'That did not work. Please try again.', color: 'error' })
        return p?.code ?? null
    } finally {
        busy.value = null
    }
}

const called = (t: Ticket) => `${t.plate_no ?? t.number} called`
const callNext = (line: Line, vehicleClass?: string) =>
    act(`next-${line.code}-${vehicleClass ?? ''}`, `/taxi/lines/${encodeURIComponent(line.code)}/call-next`, { vehicle_class: vehicleClass }, called)
const call = (t: Ticket) => act(`call-${t.number}`, `/taxi/tickets/${t.number}/call`, {}, called)

const clearing = ref<Ticket | null>(null)
async function clear() {
    const t = clearing.value
    if (!t) return
    await act(`clear-${t.number}`, `/taxi/tickets/${t.number}/clear`, {}, (r) =>
        r.status === 'cleared' ? `${r.number} cleared` : `Asked to clear ${r.number}: someone else must confirm`)
    clearing.value = null
}

const driverNo = ref('')
const replacing = ref(false)
async function take(replace = false) {
    if (!driverNo.value.trim()) return
    const result = await act('take', '/taxi/tickets', { driver_no: driverNo.value.trim(), replace }, (t) => `Ticket ${t.number} taken`)
    replacing.value = result === 'ticket_exists'
    if (result === 'done') driverNo.value = ''
}

const label = (code: string | null) => (code ?? '—').replaceAll('_', ' ')
const COLOURS: Record<string, 'neutral' | 'info' | 'success' | 'warning'> = { waiting: 'neutral', called: 'info', entered: 'success', on_hold: 'warning' }
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })
</script>

<template>
    <div class="space-y-4">
        <OpsBreadcrumb title="Counter: queue" />
        <UAlert v-if="problem" color="warning" variant="soft" icon="i-bx-error" :title="problem" />

        <form class="flex flex-wrap items-end gap-2 rounded-2xl border border-(--ops-border) bg-(--ops-card) p-4" @submit.prevent="take()">
            <UFormField label="Driver code">
                <UInput v-model="driverNo" placeholder="Scan or type" @update:model-value="replacing = false" />
            </UFormField>
            <UButton type="submit" label="Take ticket" icon="i-bx-plus" :loading="busy === 'take'" :disabled="!driverNo.trim()" />
            <template v-if="replacing">
                <p class="text-sm">This driver is already in the queue. A new ticket forfeits the fee of the old one.</p>
                <UButton label="Replace it" color="error" variant="outline" :loading="busy === 'take'" @click="take(true)" />
            </template>
        </form>

        <p v-if="loaded && !lines.length && !problem" class="py-8 text-center text-gray-500">No lines are set up yet.</p>

        <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section v-for="line in lines" :key="line.code" class="rounded-2xl border border-(--ops-border) bg-(--ops-card)">
                <div class="flex items-center justify-between border-b border-(--ops-border) px-4 py-3">
                    <h3 class="text-lg font-semibold">{{ line.name }} <UBadge v-if="line.status !== 'active'" label="Closed" color="error" variant="soft" /></h3>
                    <UButton label="Call next" icon="i-bx-volume-full" :loading="busy === `next-${line.code}-`" :disabled="line.status !== 'active'" @click="callNext(line)" />
                </div>

                <div class="grid grid-cols-2 gap-2 p-4 md:grid-cols-4">
                    <button
                        v-for="c in line.classes" :key="c.vehicle_class" type="button"
                        class="rounded-xl border border-(--ops-border) p-3 text-left text-sm disabled:opacity-50"
                        :disabled="line.status !== 'active' || !c.waiting" :title="`Call the next ${label(c.vehicle_class)}`"
                        @click="callNext(line, c.vehicle_class)"
                    >
                        <span class="block font-medium capitalize">{{ label(c.vehicle_class) }}</span>
                        <span class="block">{{ c.waiting }} waiting</span>
                        <span class="block text-xs text-gray-500">{{ c.called }} called, {{ c.entered }} inside, limit {{ c.call_limit }}</span>
                    </button>
                </div>

                <div class="overflow-x-auto">
                    <table class="min-w-full text-sm">
                        <thead class="text-left text-[11px] uppercase tracking-wider text-gray-500">
                            <tr>
                                <th class="px-4 py-2">Taken</th>
                                <th class="px-4 py-2">Plate</th>
                                <th class="px-4 py-2">Driver</th>
                                <th class="px-4 py-2">Type</th>
                                <th class="px-4 py-2">Status</th>
                                <th class="px-4 py-2" />
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-(--ops-border)">
                            <tr v-for="t in line.queue" :key="t.number">
                                <td class="whitespace-nowrap px-4 py-2" :title="t.number">{{ time(t.issued_at) }}</td>
                                <td class="whitespace-nowrap px-4 py-2 font-medium">{{ t.plate_no ?? '—' }}</td>
                                <td class="px-4 py-2">{{ t.driver_name ?? '—' }} <span class="text-xs text-gray-500">{{ t.driver_no }}</span></td>
                                <td class="px-4 py-2 capitalize">
                                    {{ label(t.vehicle_class) }}
                                    <UBadge v-if="t.kind === 'skip_queue'" label="DOB" variant="soft" size="sm" />
                                    <UBadge v-if="t.cucuk" label="Cucuk" variant="soft" size="sm" />
                                    <UBadge v-if="t.owner_vehicle" label="Owner" variant="soft" size="sm" />
                                </td>
                                <td class="px-4 py-2"><UBadge :label="label(t.status)" :color="COLOURS[t.status] ?? 'neutral'" variant="soft" class="capitalize" /></td>
                                <td class="whitespace-nowrap px-4 py-2 text-right">
                                    <UButton v-if="t.status === 'waiting'" label="Call" size="xs" variant="outline" :loading="busy === `call-${t.number}`" @click="call(t)" />
                                    <UButton
                                        :label="t.clear_requested ? 'Confirm clear' : 'Clear'" size="xs" color="error" class="ml-1"
                                        :variant="t.clear_requested ? 'solid' : 'ghost'" @click="clearing = t"
                                    />
                                </td>
                            </tr>
                            <tr v-if="!line.queue.length"><td colspan="6" class="px-4 py-6 text-center text-gray-500">Nobody in this line</td></tr>
                        </tbody>
                    </table>
                </div>
            </section>
        </div>

        <UModal :open="!!clearing" :title="`Clear ticket ${clearing?.number ?? ''}`" @update:open="(open: boolean) => { if (!open) clearing = null }">
            <template #body>
                <p v-if="clearing?.clear_requested">Someone has asked to clear this ticket. Confirming takes {{ clearing.plate_no }} out of the queue; the fee is not refunded.</p>
                <p v-else>A second person must confirm before {{ clearing?.plate_no }} leaves the queue. The fee is not refunded.</p>
            </template>
            <template #footer>
                <UButton label="Cancel" color="neutral" variant="outline" @click="clearing = null" />
                <UButton :label="clearing?.clear_requested ? 'Confirm clear' : 'Ask to clear'" color="error" :loading="!!busy" @click="clear" />
            </template>
        </UModal>
    </div>
</template>
