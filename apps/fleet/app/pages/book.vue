<script setup lang="ts">
// Public Personal Booking Form (个人预定表) for the Genting van: no sign-in (definePageMeta public, skipped by
// ops-auth). Copies the Google Form it replaces: booking date, name as on IC, Genting card / IC number, contact
// number and pickup point (with departure and return times). GET/POST /fleet/online-booking; each booking appears
// on Van → Seats (service van_seat, source web).
definePageMeta({ layout: 'blank', public: true })
useHead({ title: '个人预定表 Personal Booking Form' })

interface PickupPoint {
    id: number
    name: string
    departs: string
    returns: string
}
interface FormInfo {
    title: string
    destination: string
    today: string
    /** The first day that can be booked: from 6 PM, today and tomorrow are closed. */
    earliest_date?: string
    cutoff_time?: string
    pickup_points: PickupPoint[]
}
interface Booked {
    reference: string
    date: string
    name: string
    passengers?: string[]
    pickup_point: string
    departs: string
    returns: string
}

const api = useApi()
const info = ref<FormInfo | null>(null)
const loadError = ref('')
const saving = ref(false)
const error = ref('')
const errors = ref<Record<string, string>>({})
const booked = ref<Booked | null>(null)

interface Passenger {
    name: string
    id_no: string
    /** The masked name on file for this Genting card (it booked before): the name may then be left empty. */
    known?: string | null
}
const blank = (): Passenger => ({ name: '', id_no: '' })
/** Has this Genting card booked before? (GET /fleet/online-booking/passenger, user 9 Dec 2026.) */
async function checkCard(p: Passenger) {
    const card = p.id_no.trim()
    p.known = null
    if (!card) return
    try {
        const res = (await api.get<{ data: { known: boolean; name: string | null } }>('/fleet/online-booking/passenger', { id_no: card })).data
        if (p.id_no.trim() === card) p.known = res.known ? res.name : null
    } catch {
        // No hint: the passenger types the name as before.
    }
}
// One contact number per booking; one number may make several bookings.
const form = reactive({ date: '', phone: '', pickup_point_id: undefined as number | undefined, passengers: [blank()] as Passenger[] })
const addPassenger = () => form.passengers.length < 10 && form.passengers.push(blank())
const removePassenger = (i: number) => form.passengers.length > 1 && form.passengers.splice(i, 1)
/** The error of passenger i's field (the API names them passengers.<i>.<field>). */
const perr = (i: number, field: string) => errors.value[`passengers.${i}.${field}`]

/** 09:00 → 9am, 15:30 → 3.30pm, as the Google Form wrote them. */
function clock(t: string): string {
    const [h = 0, m = 0] = t.split(':').map(Number)
    const suffix = h >= 12 ? 'pm' : 'am'
    const h12 = h % 12 || 12
    return m ? `${h12}.${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`
}

// The point by name only; its pickup and return times show in their own fields below it (user, 11 Dec 2026).
// Today, a point closes at its pickup time (Malaysia time; the API refuses it too, user 11 Dec 2026).
const nowMyt = ref('')
const tickMyt = () => { nowMyt.value = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()) }
onMounted(() => { tickMyt(); const t = setInterval(tickMyt, 30_000); onBeforeUnmount(() => clearInterval(t)) })
const closedToday = (p: PickupPoint) => !!info.value && form.date === info.value.today && !!nowMyt.value && p.departs.slice(0, 5) <= nowMyt.value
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
onMounted(load)

async function submit() {
    error.value = ''
    errors.value = {}
    saving.value = true
    try {
        booked.value = (
            await api.post<{ data: Booked }>('/fleet/online-booking', {
                date: form.date,
                pickup_point_id: form.pickup_point_id,
                phone: form.phone,
                passengers: form.passengers.map((p) => ({ name: p.name, id_no: p.id_no })),
            })
        ).data
        window.scrollTo({ top: 0 })
    } catch (e: unknown) {
        const data = (e as { data?: { detail?: string; message?: string; errors?: Record<string, string[]> } }).data
        if (data?.errors) {
            errors.value = Object.fromEntries(Object.entries(data.errors).map(([k, v]) => [k, v[0] ?? '']))
        }
        error.value = data?.detail ?? (data?.errors ? 'Please check the fields marked in red.' : 'Something went wrong. Please try again.')
    } finally {
        saving.value = false
    }
}

function another() {
    booked.value = null
    Object.assign(form, { date: '', phone: '', pickup_point_id: undefined, passengers: [blank()] })
}

function fmtDate(d: string): string {
    return new Date(`${d}T00:00:00`).toLocaleDateString('en-MY', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
}
</script>

<template>
    <div class="min-h-screen bg-(--ops-bg) px-4 py-8">
        <div class="mx-auto max-w-xl">
            <div class="mb-4 rounded-2xl border-t-8 border-(--ui-primary) bg-(--ops-card) p-6 shadow-sm">
                <h1 class="text-2xl font-semibold text-gray-800 dark:text-white">个人预定表 PERSONAL BOOKING FORM</h1>
                <p class="mt-2 text-sm text-gray-500">
                    Book your seat to {{ info?.destination ?? 'Genting Highlands' }}. 预定前往云顶的座位。
                </p>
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
                    <dt class="text-gray-500">Date 日期</dt>
                    <dd>{{ fmtDate(booked.date) }}</dd>
                    <dt class="text-gray-500">Passengers 乘客</dt>
                    <dd>{{ (booked.passengers ?? [booked.name]).join(', ') }} ({{ (booked.passengers ?? [booked.name]).length }})</dd>
                    <dt class="text-gray-500">Pickup 接送地点</dt>
                    <dd>{{ booked.pickup_point }}</dd>
                    <dt class="text-gray-500">Departure 出发</dt>
                    <dd>{{ clock(booked.departs) }}</dd>
                    <dt class="text-gray-500">Return 回程</dt>
                    <dd>{{ clock(booked.returns) }}</dd>
                </dl>
                <p class="mt-5 text-sm text-gray-500">Please keep the booking number. 请保留预定号码。</p>
                <UButton class="mt-5" label="Make another booking 再预定" variant="outline" @click="another" />
            </div>

            <form v-else class="space-y-4" @submit.prevent="submit">
                <UAlert v-if="loadError" color="error" variant="soft" :title="loadError">
                    <template #actions><UButton label="Try again" size="xs" @click="load" /></template>
                </UAlert>

                <div class="rounded-2xl bg-(--ops-card) p-6 shadow-sm">
                    <UFormField label="Booking Date 预定日期" required :error="errors.date">
                        <AppDateInput v-model="form.date" :min="info?.earliest_date ?? info?.today" placeholder="DD/MM/YYYY" size="lg" />
                        <p class="mt-1 text-xs text-gray-500">Bookings for today and tomorrow close at 6 PM. 今天和明天的预定于傍晚6点截止。</p>
                    </UFormField>
                </div>

                <div class="rounded-2xl bg-(--ops-card) p-6 shadow-sm">
                    <UFormField label="电话号码 Contact No" description="One number for this booking 此预定的联系电话" required :error="errors.phone">
                        <UInput v-model="form.phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="012-345 6789" class="w-full" size="lg" />
                    </UFormField>
                </div>

                <div v-for="(p, i) in form.passengers" :key="i" class="space-y-4 rounded-2xl bg-(--ops-card) p-6 shadow-sm">
                    <div class="flex items-center justify-between">
                        <h3 class="font-semibold text-gray-800 dark:text-white">
                            乘客 Passenger {{ i + 1 }}
                        </h3>
                        <UButton v-if="form.passengers.length > 1" icon="i-bx-trash" color="error" variant="ghost" size="sm" label="Remove 删除" @click="removePassenger(i)" />
                    </div>
                    <UFormField label="云顶卡号码 Genting Card No / 身份证号码 IC No" required :error="perr(i, 'id_no')">
                        <UInput v-model="p.id_no" class="w-full" size="lg" @blur="checkCard(p)" />
                    </UFormField>
                    <UFormField
                        label="姓名 Name"
                        :description="p.known ? `已记录 On file: ${p.known} · 可留空 You may leave the name empty` : '填写身份证上的名字 / Fill the name on IC'"
                        :required="!p.known"
                        :error="perr(i, 'name')"
                    >
                        <UInput v-model="p.name" :autocomplete="i === 0 ? 'name' : 'off'" class="w-full" size="lg" />
                    </UFormField>
                </div>

                <UButton v-if="form.passengers.length < 10" icon="i-bx-user-plus" label="Add passenger 添加乘客" variant="outline" block size="lg" @click="addPassenger" />

                <div class="rounded-2xl bg-(--ops-card) p-6 shadow-sm">
                    <UFormField
                        label="接送地点 Pickup Point"
                        required
                        :error="errors.pickup_point_id"
                    >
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
                    <div class="mt-4 grid grid-cols-2 gap-4">
                        <UFormField label="出发时间 Pickup">
                            <UInput :model-value="pickedPoint ? clock(pickedPoint.departs) : ''" placeholder="-" disabled class="w-full" size="lg" />
                        </UFormField>
                        <UFormField label="回程时间 Return">
                            <UInput :model-value="pickedPoint ? clock(pickedPoint.returns) : ''" placeholder="-" disabled class="w-full" size="lg" />
                        </UFormField>
                    </div>
                </div>

                <UAlert v-if="error" color="error" variant="soft" :title="error" />

                <div class="flex items-center justify-between">
                    <UButton type="submit" label="Submit 提交" size="lg" :loading="saving" :disabled="!info" />
                    <UButton label="Clear form 清除" color="neutral" variant="ghost" @click="another" />
                </div>
            </form>
        </div>
    </div>
</template>
