<script setup lang="ts">
// Driver attendance: each fleet driver's month, one cell per day. A day counts as present once the driver has at least
// one trip that day (van trip or limo job, not taken off or called off; user, 2 Dec 2026), the same rule the driver
// app and the Drivers report use. GET /fleet/drivers/attendance?month&q. Permission: fleet.drivers_today.read.
useHead({ title: 'Attendance' })

interface DriverRow {
    driver_id: number
    driver_no: string | null
    name: string
    phone_e164: string | null
    days_present: number
    trips: number
    /** yyyy-mm-dd → trips that day (days without trips are left out). */
    days: Record<string, number>
}
interface Attendance {
    month: string
    dates: string[]
    drivers: DriverRow[]
    totals: { drivers: number; present_drivers: number; driver_days: number; trips: number }
}

const api = useFleetApi()
const month = ref(todayYmd().slice(0, 7))
const search = ref('')
const onlyPresent = ref(true)
const data = ref<Attendance | null>(null)
const loading = ref(false)
const error = ref('')

async function load() {
    loading.value = true
    error.value = ''
    try {
        data.value = (await api.get<{ data: Attendance }>('/fleet/drivers/attendance', { month: month.value })).data
    } catch (e) {
        error.value = fleetError(e, 'Unable to load the attendance')
    } finally {
        loading.value = false
    }
}
onMounted(load)
watch(month, load)

const rows = computed(() => {
    const q = search.value.trim().toLowerCase()
    return (data.value?.drivers ?? [])
        .filter((d) => !onlyPresent.value || d.days_present > 0)
        .filter((d) => !q || [d.name, d.driver_no, d.phone_e164].some((v) => v?.toLowerCase().includes(q)))
})
const today = todayYmd()
const dayNo = (date: string) => Number(date.slice(8))
const weekday = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'narrow' })
const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00`).getDay())

function exportCsv() {
    if (!data.value) return
    const head = ['Driver', 'Code', 'Phone', 'Days present', 'Trips', ...data.value.dates.map(dayNo)]
    const lines = rows.value.map((d) => [d.name, d.driver_no ?? '', d.phone_e164 ?? '', d.days_present, d.trips, ...data.value!.dates.map((x) => d.days[x] ?? '')])
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `attendance-${month.value}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
}
</script>

<template>
    <div class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 class="text-2xl font-bold">Attendance</h1>
                <p class="text-sm text-(--gm-text-soft)">A driver is present for the whole day once they have at least one trip that day.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <UInput v-model="search" icon="i-bx-search" placeholder="Search drivers" class="w-48" />
                <UInput v-model="month" type="month" class="w-40" />
                <UCheckbox v-model="onlyPresent" label="Only drivers with trips" />
                <UButton icon="i-bx-arrow-in-down-square-half" color="neutral" variant="outline" label="CSV" :disabled="!data" @click="exportCsv" />
            </div>
        </div>

        <div v-if="data" class="grid grid-cols-2 gap-3 md:grid-cols-4">
            <UCard v-for="t in [
                ['Drivers present', `${data.totals.present_drivers} of ${data.totals.drivers}`],
                ['Driver-days', data.totals.driver_days],
                ['Trips', data.totals.trips],
                ['Avg days per driver', data.totals.present_drivers ? (data.totals.driver_days / data.totals.present_drivers).toFixed(1) : '0'],
            ]" :key="t[0]" :ui="{ body: 'p-4 sm:p-4' }">
                <p class="text-xs uppercase tracking-wide text-(--gm-text-soft)">{{ t[0] }}</p>
                <p class="mt-1 text-xl font-semibold">{{ t[1] }}</p>
            </UCard>
        </div>

        <UAlert v-if="error" color="error" variant="soft" :title="error" />
        <div v-else-if="loading && !data" class="py-10 text-center text-sm text-(--gm-text-soft)">Loading…</div>

        <div v-else-if="data" class="overflow-auto rounded-md border border-(--ops-border)">
            <table class="min-w-full border-collapse text-sm">
                <thead class="sticky top-0 z-20 bg-(--ops-card) text-xs text-(--gm-text-soft)">
                    <tr>
                        <th class="sticky left-0 z-30 min-w-56 bg-(--ops-card) px-3 py-2 text-left font-medium">Driver</th>
                        <th class="px-2 py-2 text-right font-medium" title="Days with at least one trip">Days</th>
                        <th class="px-2 py-2 text-right font-medium">Trips</th>
                        <th v-for="d in data.dates" :key="d" class="w-8 px-0.5 py-1 text-center font-medium" :class="{ 'bg-(--ops-nav-hover-bg)': isWeekend(d), 'text-(--gm-action)': d === today }">
                            <div class="text-[10px] leading-none">{{ weekday(d) }}</div>
                            <div>{{ dayNo(d) }}</div>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="r in rows" :key="r.driver_id" class="border-t border-(--ops-border)">
                        <td class="sticky left-0 z-10 bg-(--ops-card) px-3 py-1.5">
                            <NuxtLink :to="`/drivers/${r.driver_id}`" class="font-medium hover:underline">{{ r.name }}</NuxtLink>
                            <div class="text-xs text-(--gm-text-soft)">{{ [r.driver_no, r.phone_e164].filter(Boolean).join(' · ') }}</div>
                        </td>
                        <td class="px-2 text-right font-semibold">{{ r.days_present }}</td>
                        <td class="px-2 text-right">{{ r.trips }}</td>
                        <td v-for="d in data.dates" :key="d" class="px-0.5 py-1 text-center" :class="{ 'bg-(--ops-nav-hover-bg)': isWeekend(d) }">
                            <span
                                v-if="r.days[d]"
                                class="inline-flex size-6 items-center justify-center rounded text-[11px] font-semibold text-white"
                                style="background-color: var(--gm-status-online)"
                                :title="`${d}: ${r.days[d]} trip${r.days[d] === 1 ? '' : 's'} (present)`"
                            >{{ r.days[d] }}</span>
                            <span v-else class="text-(--gm-text-soft) opacity-40">·</span>
                        </td>
                    </tr>
                    <tr v-if="rows.length === 0">
                        <td :colspan="3 + data.dates.length" class="py-8 text-center text-sm text-(--gm-text-soft)">No drivers with trips this month.</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
