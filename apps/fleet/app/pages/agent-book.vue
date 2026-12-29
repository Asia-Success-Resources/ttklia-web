<script setup lang="ts">
// Public agent booking form (代理预定表) for the Genting van (user, 29 Dec 2026): no sign-in, as pages/book.vue, but for an
// agent's group: the agent's name and phone and the number of pax, with no passenger details. Same pickup points and
// closing times. GET /fleet/online-booking, POST /fleet/online-booking/agent; it waits on Van > Bookings like the others.
definePageMeta({ layout: 'blank', public: true })
useHead({ title: '代理预定表 Agent Booking Form' })

interface PickupPoint { id: number; name: string; departs: string; returns: string }
interface FormInfo { destination: string; today: string; earliest_date: string; pickup_points: PickupPoint[] }
interface Booked { reference: string; date: string; agent_name: string; agent_phone: string; pax: number; pickup_point: string; departs: string; returns: string }

const api = useApi()
const info = ref<FormInfo | null>(null)
const loadError = ref('')
const saving = ref(false)
const error = ref('')
const errors = ref<Record<string, string>>({})
const booked = ref<Booked | null>(null)
const form = reactive({ agent_name: '', agent_phone: '', date: '', pickup_point_id: undefined as number | undefined, pax: '' })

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

async function submit() {
    error.value = ''
    errors.value = {}
    saving.value = true
    try {
        booked.value = (await api.post<{ data: Booked }>('/fleet/online-booking/agent', { ...form, pax: Number(form.pax) || null })).data
        window.scrollTo({ top: 0 })
    } catch (e: unknown) {
        const data = (e as { data?: { detail?: string; errors?: Record<string, string[]> } }).data
        if (data?.errors) errors.value = Object.fromEntries(Object.entries(data.errors).map(([k, v]) => [k, v[0] ?? '']))
        error.value = data?.errors ? 'Please check the fields marked in red.' : (data?.detail ?? 'Something went wrong. Please try again.')
    } finally {
        saving.value = false
    }
}

/** The next booking keeps the agent: they often book several points in a row. */
function another() {
    booked.value = null
    error.value = ''
    errors.value = {}
    Object.assign(form, { date: '', pickup_point_id: undefined, pax: '' })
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
                    <dd>{{ booked.agent_name }} · {{ booked.agent_phone }}</dd>
                    <dt class="text-gray-500">Date 日期</dt>
                    <dd>{{ showDate(booked.date) }}</dd>
                    <dt class="text-gray-500">Pax 人数</dt>
                    <dd>{{ booked.pax }}</dd>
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
                    <UFormField label="代理姓名 Agent Name" required :error="errors.agent_name">
                        <UInput v-model="form.agent_name" autocomplete="name" maxlength="160" class="w-full" size="lg" />
                    </UFormField>
                    <UFormField label="代理电话号码 Agent Phone No" required :error="errors.agent_phone">
                        <UInput v-model="form.agent_phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="012-345 6789" class="w-full" size="lg" />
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
                    <UFormField label="人数 Number of Pax" :description="`At most ${VAN_PAX}, one van 每次最多${VAN_PAX}人`" required :error="errors.pax">
                        <UInput v-model="form.pax" type="number" inputmode="numeric" min="1" :max="VAN_PAX" class="w-full" size="lg" />
                    </UFormField>
                </div>

                <UAlert v-if="error" color="error" variant="soft" :title="error" />
                <UButton type="submit" label="Submit 提交" size="lg" :loading="saving" :disabled="!info" />
            </form>
        </div>
    </div>
</template>
