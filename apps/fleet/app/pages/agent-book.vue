<script setup lang="ts">
// Public agent booking form (代理预定表) for the Genting van (user, 29 Dec 2026): no sign-in, as pages/book.vue, but for an
// agent's group: a fixed list of passengers, found by the agent's phone number,
// which the agent registers first (POST /fleet/online-booking/agents). The agent ticks who is going; nobody
// outside the group can be booked. Cards show their last 4 only: the page is public. Same pickup points and closing
// times. GET /fleet/online-booking, GET/POST /fleet/online-booking/agent-groups, POST/DELETE …/{uuid}/passengers,
// POST /fleet/online-booking/agent; the booking waits on Van > Bookings like the others.
definePageMeta({ layout: 'blank', public: true })
useHead({ title: '代理预定表 Agent Booking Form' })

interface PickupPoint { id: number; name: string; departs: string; returns: string }
interface FormInfo { destination: string; today: string; earliest_date: string; pickup_points: PickupPoint[] }
interface Group { uuid: string; name: string; agent_name: string; passengers: { id: number; name: string; card_end: string }[] }
interface Booked { reference: string; date: string; agent_name: string; group: string; pax_count: number; passengers: string[]; pickup_point: string; departs: string; returns: string }

const api = useApi()
const info = ref<FormInfo | null>(null)
const loadError = ref('')
const saving = ref(false)
const error = ref('')
const errors = ref<Record<string, string>>({})
const booked = ref<Booked | null>(null)
const form = reactive({ date: '', pickup_point_id: undefined as number | undefined, passenger_ids: [] as number[] })

// Today, a point closes at its pickup time (Malaysia time), as on the personal form; the API refuses it too.
const nowMyt = ref('')
const tickMyt = () => { nowMyt.value = pickupTime(new Date().toISOString()) }
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    tickMyt()
    timer = setInterval(tickMyt, 30_000)
    load()
})
onBeforeUnmount(() => clearInterval(timer))
const closedToday = (p: PickupPoint) => form.date === info.value?.today && !!nowMyt.value && p.departs <= nowMyt.value
const pickupItems = computed(() => (info.value?.pickup_points ?? []).map((p) => ({
    label: closedToday(p) ? `${p.name} (closed today 今天已截止)` : p.name, value: p.id, disabled: closedToday(p),
})))
watch(pickupItems, (items) => {
    if (items.find((i) => i.value === form.pickup_point_id)?.disabled) form.pickup_point_id = undefined
})
const pickedPoint = computed(() => info.value?.pickup_points.find((p) => p.id === form.pickup_point_id) ?? null)

async function load() {
    loadError.value = ''
    try {
        info.value = (await api.get<{ data: FormInfo }>('/fleet/online-booking')).data
    } catch {
        loadError.value = 'The form could not be loaded. Please check your connection and try again.'
    }
}

function failed(e: unknown) {
    const data = (e as { data?: { detail?: string; errors?: Record<string, string[]> } }).data
    errors.value = Object.fromEntries(Object.entries(data?.errors ?? {}).map(([k, v]) => [k, v[0] ?? '']))
    error.value = data?.errors ? 'Please check the fields marked in red.' : (data?.detail ?? 'Something went wrong. Please try again.')
}
/** Runs one request at a time, with its errors on the form. */
async function run(work: () => Promise<void>) {
    if (saving.value) return
    errors.value = {}
    error.value = ''
    saving.value = true
    try {
        await work()
    } catch (e) {
        failed(e)
    } finally {
        saving.value = false
    }
}

// ---------------------------------------------------------------- the agent's groups
const GROUPS = '/fleet/online-booking/agent-groups'
const phone = ref('')
const groups = ref<Group[] | null>(null)
const groupId = ref('')
const group = computed(() => groups.value?.find((g) => g.uuid === groupId.value) ?? null)
/** The number is not registered yet: ask the agent's name first. */
const needsRegister = ref(false)
const agentName = ref('')
/** New group, or people to add to the open one. */
const draft = reactive({ mode: '' as '' | 'group' | 'people', name: '', passengers: [{ name: '', id_no: '' }] })
watch(phone, () => { groups.value = null; groupId.value = ''; draft.mode = ''; needsRegister.value = false })
watch(groupId, () => { form.passenger_ids = [] })

const findGroups = () => run(async () => {
    try {
        groups.value = (await api.get<{ data: Group[] }>(GROUPS, { phone: phone.value })).data
    } catch (e) {
        if ((e as { data?: { code?: string } }).data?.code !== 'agent_not_registered') throw e
        needsRegister.value = true
        return
    }
    groupId.value = groups.value[0]?.uuid ?? ''
    if (!groups.value.length) startDraft('group')
})
const register = () => run(async () => {
    await api.post('/fleet/online-booking/agents', { phone: phone.value, name: agentName.value })
    needsRegister.value = false
    groups.value = []
    startDraft('group')
})
function startDraft(mode: 'group' | 'people') {
    Object.assign(draft, { mode, name: '', passengers: [{ name: '', id_no: '' }] })
    errors.value = {}
    error.value = ''
}
function put(g: Group) {
    const list = groups.value ?? []
    groups.value = list.some((x) => x.uuid === g.uuid) ? list.map((x) => (x.uuid === g.uuid ? g : x)) : [...list, g]
    groupId.value = g.uuid
}
const saveDraft = () => run(async () => {
    const res = draft.mode === 'group'
        ? await api.post<{ data: Group }>(GROUPS, { phone: phone.value, name: draft.name, passengers: draft.passengers })
        : await api.post<{ data: Group }>(`${GROUPS}/${groupId.value}/passengers`, { passengers: draft.passengers })
    put(res.data)
    draft.mode = ''
})
function removePassenger(p: { id: number; name: string }) {
    if (!confirm(`Remove ${p.name} from the group? 从团体中移除？`)) return
    run(async () => {
        put((await api.del<{ data: Group }>(`${GROUPS}/${groupId.value}/passengers/${p.id}`)).data)
        form.passenger_ids = form.passenger_ids.filter((id) => id !== p.id)
    })
}
function tick(id: number, on: boolean) {
    form.passenger_ids = on ? [...form.passenger_ids, id] : form.passenger_ids.filter((x) => x !== id)
}

// How many are going: follows the ticks until the agent types a number, as they are not always sure who or how many
// (user, 2 Jan 2027). Never fewer than ticked; empty goes back to the ticks.
const pax = ref('')
const paxTyped = ref(false)
function followTicks() {
    const n = form.passenger_ids.length
    if (paxTyped.value && Number(pax.value) >= n) return
    pax.value = n ? String(n) : ''
    paxTyped.value = false
}
watch(() => form.passenger_ids.length, followTicks)
function typePax(v: string | number) {
    pax.value = String(v ?? '')
    paxTyped.value = pax.value !== ''
}

const paxNote = computed(() => {
    if (draft.mode) return 'Save the people first. 请先保存。'
    if (!group.value) return 'Not sure? Enter your best estimate. 不确定？请填写估计人数。'
    return `${form.passenger_ids.length} ticked. Not sure? Enter your best estimate. 已勾选 ${form.passenger_ids.length} 人。不确定？请填写估计人数。`
})

const submit = () => run(async () => {
    booked.value = (await api.post<{ data: Booked }>('/fleet/online-booking/agent', { ...form, pax_count: Number(pax.value), group: groupId.value })).data
    window.scrollTo({ top: 0 })
})

/** The next booking keeps the agent and group: they often book several points in a row. */
function another() {
    booked.value = null
    Object.assign(form, { date: '', pickup_point_id: undefined, passenger_ids: [] })
    pax.value = ''
    paxTyped.value = false
}
const showDate = (d: string) => d.split('-').reverse().join('/')
</script>

<template>
    <div class="min-h-screen bg-(--ops-bg) px-4 py-8">
        <div class="mx-auto max-w-xl">
            <div class="mb-4 rounded-2xl border-t-8 border-(--ui-primary) bg-(--ops-card) p-6 shadow-sm">
                <h1 class="text-2xl font-semibold text-gray-800 dark:text-white">代理预定表 AGENT BOOKING FORM</h1>
                <p class="mt-2 text-sm text-gray-500">Book seats for your group to {{ info?.destination ?? 'Genting Highlands' }}. 为您的团体预定前往云顶的座位。</p>
                <p class="mt-1 text-xs text-gray-400">Global Marque Holidays Sdn Bhd · <span class="text-red-500">*</span> required 必填</p>
            </div>

            <div v-if="booked" class="rounded-2xl bg-(--ops-card) p-6 shadow-sm">
                <div class="flex items-center gap-3 text-green-600">
                    <UIcon name="i-bx-check-circle" class="size-8" />
                    <h2 class="text-xl font-semibold">Booking received 预定成功</h2>
                </div>
                <dl class="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                    <dt class="text-gray-500">Booking no.</dt>
                    <dd class="font-semibold text-gray-800 dark:text-white">{{ booked.reference }}</dd>
                    <dt class="text-gray-500">Agent 代理</dt>
                    <dd>{{ booked.agent_name }} · {{ booked.group }}</dd>
                    <dt class="text-gray-500">Date 日期</dt>
                    <dd>{{ showDate(booked.date) }}</dd>
                    <dt class="text-gray-500">Pax 人数</dt>
                    <dd>{{ booked.pax_count }}</dd>
                    <dt v-if="booked.passengers.length" class="text-gray-500">Passengers 乘客</dt>
                    <dd v-if="booked.passengers.length">{{ booked.passengers.join(', ') }}</dd>
                    <dt class="text-gray-500">Pickup 接送地点</dt>
                    <dd>{{ booked.pickup_point }}</dd>
                    <dt class="text-gray-500">Departure 出发</dt>
                    <dd>{{ booked.departs }}</dd>
                    <dt class="text-gray-500">Return 回程</dt>
                    <dd>{{ booked.returns }}</dd>
                </dl>
                <p class="mt-5 text-sm text-gray-500">Please keep the booking number. 请保留预定号码。</p>
                <UButton class="mt-5" label="Make another booking 再预定" variant="outline" @click="another" />
            </div>

            <form v-else class="space-y-4" @submit.prevent="submit">
                <UAlert v-if="loadError" color="error" variant="soft" :title="loadError">
                    <template #actions><UButton label="Try again" size="xs" @click="load" /></template>
                </UAlert>

                <div class="space-y-4 rounded-2xl bg-(--ops-card) p-6 shadow-sm">
                    <UFormField label="代理电话号码 Agent Phone No" required :error="errors.phone">
                        <div class="flex gap-2">
                            <UInput v-model="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="012-345 6789" class="w-full" size="lg" @keydown.enter.prevent="findGroups" />
                            <UButton label="Continue 继续" size="lg" variant="outline" class="shrink-0" :loading="saving && !groups" :disabled="!phone" @click="findGroups" />
                        </div>
                    </UFormField>
                    <template v-if="needsRegister">
                        <p class="text-sm text-gray-500">This number is not registered yet. Register it first. 此号码尚未注册，请先注册。</p>
                        <UFormField label="代理姓名 Agent Name" required :error="errors.name"><UInput v-model="agentName" autocomplete="name" maxlength="160" class="w-full" size="lg" @keydown.enter.prevent="register" /></UFormField>
                        <UButton label="Register 注册" icon="i-bx-user-plus" :loading="saving" @click="register" />
                    </template>
                    <div v-if="groups?.length" class="flex flex-wrap gap-2">
                        <UButton v-for="g in groups" :key="g.uuid" :label="`${g.name} (${g.passengers.length})`" :variant="g.uuid === groupId && draft.mode !== 'group' ? 'solid' : 'outline'" @click="groupId = g.uuid; draft.mode = ''" />
                        <UButton label="New group 新团体" icon="i-bx-plus" color="neutral" variant="ghost" @click="startDraft('group')" />
                    </div>

                    <template v-if="draft.mode">
                        <p v-if="draft.mode === 'group' && !groups?.length" class="text-sm text-gray-500">No group for this phone number yet. Make one: only the people in it can be booked. 请先建立团体。</p>
                        <UFormField v-if="draft.mode === 'group'" label="团体名称 Group Name" required :error="errors.name"><UInput v-model="draft.name" maxlength="80" class="w-full" size="lg" /></UFormField>
                        <div v-for="(p, i) in draft.passengers" :key="i" class="space-y-3 rounded-lg border border-(--ops-border) p-4">
                            <div class="flex items-center justify-between">
                                <p class="text-sm font-semibold">Passenger 乘客 {{ i + 1 }}</p>
                                <UButton v-if="draft.passengers.length > 1" icon="i-bx-trash" color="error" variant="ghost" size="xs" aria-label="Remove" @click="draft.passengers.splice(i, 1)" />
                            </div>
                            <UFormField label="姓名 Name (as on IC)" required :error="errors[`passengers.${i}.name`]"><UInput v-model="p.name" maxlength="160" class="w-full" size="lg" /></UFormField>
                            <UFormField label="Genting Card No / IC No" required :error="errors[`passengers.${i}.id_no`]"><UInput v-model="p.id_no" maxlength="40" class="w-full" size="lg" /></UFormField>
                        </div>
                        <p v-if="errors.passengers" class="text-sm text-error">{{ errors.passengers }}</p>
                        <div class="flex flex-wrap gap-2">
                            <UButton label="Add passenger 加乘客" icon="i-bx-user-plus" variant="outline" @click="draft.passengers.push({ name: '', id_no: '' })" />
                            <UButton label="Save 保存" :loading="saving" @click="saveDraft" />
                            <UButton v-if="groups?.length" label="Back 返回" color="neutral" variant="ghost" @click="draft.mode = ''" />
                        </div>
                    </template>

                    <template v-else-if="group">
                        <!-- Not a UFormField: it gives every checkbox in it the same id, so a tap on one name ticked the first person. -->
                        <fieldset>
                            <legend class="text-sm font-medium">Who is going? 谁出行？</legend>
                            <p class="text-sm text-gray-500">Tick those you know; at most {{ VAN_PAX }}, one van 勾选已确定的人，每次最多{{ VAN_PAX }}人</p>
                            <ul class="divide-y divide-(--ops-border)">
                                <li v-for="p in group.passengers" :key="p.id" class="flex items-center justify-between gap-2 py-2">
                                    <UCheckbox
                                        :model-value="form.passenger_ids.includes(p.id)"
                                        :label="p.name"
                                        :description="`Card 卡 ····${p.card_end}`"
                                        :disabled="!form.passenger_ids.includes(p.id) && form.passenger_ids.length >= VAN_PAX"
                                        @update:model-value="(v) => tick(p.id, v === true)"
                                    />
                                    <UButton icon="i-bx-trash" color="error" variant="ghost" size="xs" :aria-label="`Remove ${p.name}`" @click="removePassenger(p)" />
                                </li>
                            </ul>
                            <p v-if="errors.passenger_ids" class="text-sm text-error">{{ errors.passenger_ids }}</p>
                        </fieldset>
                        <UButton label="Add people 加人" icon="i-bx-user-plus" size="sm" variant="outline" @click="startDraft('people')" />
                    </template>

                    <!-- Always there, also before a group is open or while people are added (user, 2 Jan 2027). -->
                    <UFormField label="人数 Number of Pax" required :error="errors.pax_count" :help="paxNote">
                        <UInput :model-value="pax" type="number" inputmode="numeric" :min="Math.max(1, form.passenger_ids.length)" :max="VAN_PAX" class="w-full" size="lg" @update:model-value="typePax" @blur="followTicks" />
                    </UFormField>
                </div>

                <div class="space-y-4 rounded-2xl bg-(--ops-card) p-6 shadow-sm">
                    <UFormField label="预定日期 Booking Date" required :error="errors.date">
                        <AppDateInput v-model="form.date" :min="info?.earliest_date" size="lg" />
                        <p class="mt-1 text-xs text-gray-500">Bookings for today and tomorrow close at 6 PM. 今天和明天的预定于傍晚6点截止。</p>
                    </UFormField>
                    <UFormField label="接送地点 Pickup Point" required :error="errors.pickup_point_id">
                        <USelectMenu
                            v-model="form.pickup_point_id"
                            :items="pickupItems"
                            value-key="value"
                            placeholder="Choose 选择"
                            :search-input="{ placeholder: 'Search 搜索' }"
                            :loading="!info && !loadError"
                            class="w-full"
                            size="lg"
                        />
                    </UFormField>
                    <p v-if="pickedPoint" class="text-sm text-gray-500">Pickup 出发 {{ pickedPoint.departs }} · Return 回程 {{ pickedPoint.returns }}</p>
                </div>

                <UAlert v-if="error" color="error" variant="soft" :title="error" />
                <UButton type="submit" label="Submit 提交" size="lg" :loading="saving" :disabled="!info || !group || !!draft.mode || !(Number(pax) > 0)" />
            </form>
        </div>
    </div>
</template>
