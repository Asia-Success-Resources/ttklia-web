<script setup lang="ts">
// Settings: form (table `bus_terminal_settings`). Permission: bus.settings.write (doc 27).
// TODO(api): doc 04 has no endpoint for this screen yet; the list stays empty until it does.
useHead({ title: 'Settings' })

const state = reactive<Record<string, string>>({
    valid_from: '',
    alighting_minutes: '',
    platform_hold_before_departure_minutes: '',
    final_call_minutes: '',
    departed_after_minutes: '',
    departure_match_before_hours: '',
    departure_match_after_hours: '',
    arrival_match_before_hours: ''
})
const saving = ref(false)

async function save() {
    // TODO(api): no write endpoint for this form in doc 04 yet.
}

// Display: how this workspace's screens show times (`workspaces.time_format`).
// GET / PATCH /api/ops/w/{workspace}/settings/display. Permission: bus.settings.read / write.
const api = useApi()
const toast = useToast()
const { can, load: loadMe } = useMe()
const { slug } = useWorkspace()
const canWrite = computed(() => can('bus.settings.write'))
const timeFormat = ref<'12h' | '24h'>('12h')
const savedFormat = ref<'12h' | '24h'>('12h')
const displaySaving = ref(false)
const displayError = ref<string | null>(null)
const TIME_FORMATS = [
    { value: '12h' as const, label: '12-hour', example: '2:05 PM' },
    { value: '24h' as const, label: '24-hour', example: '14:05' },
]

onMounted(async () => {
    if (!slug.value) return
    try {
        const res = await api.get<{ data: { time_format: '12h' | '24h' } }>(`/ops/w/${slug.value}/settings/display`)
        timeFormat.value = savedFormat.value = res.data.time_format
    } catch (e) {
        displayError.value = toProblem(e)?.detail ?? 'Unable to load the display settings.'
    }
})

// Terminal charges: the collection fee (with the facility charge inside it), a new version from now on each save.
// GET / PATCH /api/ops/w/{workspace}/settings/terminal-charges. Permission: bus.settings.read / write.
interface ChargesHistory { valid_from: string; valid_from_local: string; collection_fee_rm: number; facility_fee_rm: number }
type SstMode = 'included' | 'excluded' | 'exempt'
interface Charges {
    collection_fee_rm: number
    collection_total_rm: number
    facility_fee_rm: number
    terminal_fee_net_rm: number
    terminal_fee_sst_rm: number
    boarding_pass_fee_rm: number
    boarding_pass_sst_rm: number
    sst_enabled: boolean
    sst_rate_percent: number
    terminal_fee_sst: SstMode
    qr_fee_sst: SstMode
    commission_enabled: boolean
    commercial_charge_rm: number
    commercial_charge_mode: 'flat' | 'tiered'
    commercial_charge_tiered_from: string
    commercial_charge_tier_text: string
    history: ChargesHistory[]
}
const charges = ref<Charges | null>(null)
const collectionFee = ref('')
const chargesSaving = ref(false)
const chargesError = ref<string | null>(null)
const rm = (v: number) => `RM ${v.toFixed(2)}`
const chargesChanged = computed(() => !!charges.value && collectionFee.value !== charges.value.collection_fee_rm.toFixed(2))

function showCharges(c: Charges) {
    charges.value = c
    collectionFee.value = c.collection_fee_rm.toFixed(2)
    showSst(c)
    commission.enabled = c.commission_enabled
    commercial.rate = c.commercial_charge_rm.toFixed(2)
    commercial.mode = c.commercial_charge_mode
}

// Commercial charge (v2 Bus Settings commercial_charge / commercial_charge_mode): what the operator pays per check-in
// pax, read by the Commission Report. PATCH /api/ops/w/{workspace}/settings/commercial-charge.
const COMMERCIAL_MODES = [
    { value: 'flat' as const, label: 'Flat', example: 'The rate below for every check-in pax' },
    { value: 'tiered' as const, label: 'Tiered', example: 'By the base fare, for bookings from the tier start date' },
]
const commercial = reactive({ rate: '', mode: 'flat' as 'flat' | 'tiered' })
const commercialSaving = ref(false)
const commercialError = ref<string | null>(null)
const commercialChanged = computed(() => !!charges.value
    && (Number(commercial.rate) !== charges.value.commercial_charge_rm || commercial.mode !== charges.value.commercial_charge_mode))

async function saveCommercial() {
    if (!slug.value) return
    commercialSaving.value = true
    commercialError.value = null
    try {
        const res = await api.patch<{ data: Charges }>(`/ops/w/${slug.value}/settings/commercial-charge`,
            { commercial_charge_rm: commercial.rate, commercial_charge_mode: commercial.mode })
        showCharges(res.data)
        toast.add({ title: 'Commercial charge saved', description: 'The Full Complete Report uses it from now.', color: 'success' })
    } catch (e) {
        const p = toProblem(e)
        commercialError.value = p?.errors ? Object.values(p.errors)[0]?.[0] ?? null : null
        commercialError.value ??= p?.detail ?? 'Unable to save the commercial charge.'
    } finally {
        commercialSaving.value = false
    }
}

// SST: one switch for SST on the terminal's charges, then per charge (Terminal fee, QR fee) whether it has SST and
// whether that SST is included in the amount or excluded (added on top). PATCH /api/ops/w/{workspace}/settings/sst.
const SST_FEES = [
    { key: 'terminal' as const, label: 'Terminal fee', hint: 'The facility charge on every ticket and collection.' },
    { key: 'qr' as const, label: 'QR fee', hint: 'The boarding pass part of a collection fee.' },
]
const SST_MODES = [
    { value: 'included' as const, label: 'Included', example: 'SST is inside the amount: RM2.00 = RM1.85 + RM0.15' },
    { value: 'excluded' as const, label: 'Excluded', example: 'SST is added on top: RM2.00 + RM0.16' },
]
const sst = reactive({
    enabled: true,
    rate: '',
    terminal: { on: false, mode: 'included' as 'included' | 'excluded' },
    qr: { on: true, mode: 'included' as 'included' | 'excluded' },
})
const sstSaving = ref(false)
const sstError = ref<string | null>(null)
const sstBody = computed(() => ({
    sst_enabled: sst.enabled,
    sst_rate_percent: sst.rate,
    terminal_fee_sst: sst.terminal.on ? sst.terminal.mode : 'exempt',
    qr_fee_sst: sst.qr.on ? sst.qr.mode : 'exempt',
}))
const sstChanged = computed(() => {
    const c = charges.value
    if (!c) return false
    const b = sstBody.value
    return b.sst_enabled !== c.sst_enabled || Number(b.sst_rate_percent) !== c.sst_rate_percent
        || b.terminal_fee_sst !== c.terminal_fee_sst || b.qr_fee_sst !== c.qr_fee_sst
})

function showSst(c: Charges) {
    sst.enabled = c.sst_enabled
    sst.rate = String(c.sst_rate_percent)
    sst.terminal.on = c.terminal_fee_sst !== 'exempt'
    sst.terminal.mode = c.terminal_fee_sst === 'excluded' ? 'excluded' : 'included'
    sst.qr.on = c.qr_fee_sst !== 'exempt'
    sst.qr.mode = c.qr_fee_sst === 'excluded' ? 'excluded' : 'included'
}

// Commission (user, 22 Dec 2026): the operator-paid ticket charge on tickets sold here (ticket charge rules, 10% of the
// fare max RM5). Off: RM0 on new tickets. PATCH /api/ops/w/{workspace}/settings/commission.
const commission = reactive({ enabled: false })
const commissionSaving = ref(false)
const commissionError = ref<string | null>(null)
const commissionChanged = computed(() => !!charges.value && commission.enabled !== charges.value.commission_enabled)

async function saveCommission() {
    if (!slug.value) return
    commissionSaving.value = true
    commissionError.value = null
    try {
        const res = await api.patch<{ data: Charges }>(`/ops/w/${slug.value}/settings/commission`, { commission_enabled: commission.enabled })
        showCharges(res.data)
        toast.add({ title: 'Commission saved', description: 'Tickets sold at the counter and the kiosks use it from now.', color: 'success' })
    } catch (e) {
        const p = toProblem(e)
        commissionError.value = p?.errors ? Object.values(p.errors)[0]?.[0] ?? null : null
        commissionError.value ??= p?.detail ?? 'Unable to save the commission setting.'
    } finally {
        commissionSaving.value = false
    }
}

async function saveSst() {
    if (!slug.value) return
    sstSaving.value = true
    sstError.value = null
    try {
        const res = await api.patch<{ data: Charges }>(`/ops/w/${slug.value}/settings/sst`, sstBody.value)
        showCharges(res.data)
        toast.add({ title: 'SST saved', description: 'New sales and collections at the counter and the kiosks use it from now.', color: 'success' })
    } catch (e) {
        const p = toProblem(e)
        sstError.value = p?.errors ? Object.values(p.errors)[0]?.[0] ?? null : null
        sstError.value ??= p?.detail ?? 'Unable to save the SST settings.'
    } finally {
        sstSaving.value = false
    }
}

onMounted(async () => {
    if (!slug.value) return
    try {
        const res = await api.get<{ data: Charges }>(`/ops/w/${slug.value}/settings/terminal-charges`)
        showCharges(res.data)
    } catch (e) {
        chargesError.value = toProblem(e)?.detail ?? 'Unable to load the terminal charges.'
    }
})

async function saveCharges() {
    if (!slug.value) return
    chargesSaving.value = true
    chargesError.value = null
    try {
        const res = await api.patch<{ data: Charges }>(`/ops/w/${slug.value}/settings/terminal-charges`, { collection_fee_rm: collectionFee.value })
        showCharges(res.data)
        toast.add({ title: 'Collection fee saved', description: 'New collections at the counter and the kiosks use it from now.', color: 'success' })
    } catch (e) {
        const p = toProblem(e)
        chargesError.value = p?.errors?.collection_fee_rm?.[0] ?? p?.detail ?? 'Unable to save the collection fee.'
    } finally {
        chargesSaving.value = false
    }
}

async function saveDisplay() {
    if (!slug.value) return
    displaySaving.value = true
    displayError.value = null
    try {
        const res = await api.patch<{ data: { time_format: '12h' | '24h' } }>(`/ops/w/${slug.value}/settings/display`, { time_format: timeFormat.value })
        savedFormat.value = res.data.time_format
        await loadMe(slug.value) // every screen reads the format from /me
        toast.add({ title: 'Time format saved', color: 'success' })
    } catch (e) {
        displayError.value = toProblem(e)?.detail ?? 'Unable to save the time format.'
    } finally {
        displaySaving.value = false
    }
}
</script>

<template>
    <div>
    <OpsFormPage title="Settings" :saving="saving" @submit="save">
            <UFormField label="Valid from" name="valid_from" help="When these timings take effect. Each save keeps the old values as history, so past trips are not changed.">
                <UInput v-model="state.valid_from" class="w-full" />
            </UFormField>
            <UFormField label="Alighting minutes" name="alighting_minutes" help="How long an arriving bus keeps its platform for passengers to get off (default 15). Staff can release the platform sooner.">
                <UInput v-model="state.alighting_minutes" class="w-full" />
            </UFormField>
            <UFormField label="Platform hold before departure minutes" name="platform_hold_before_departure_minutes" help="How long before departure a bus is given its platform (default 15). It keeps the platform until it is marked Departed.">
                <UInput v-model="state.platform_hold_before_departure_minutes" class="w-full" />
            </UFormField>
            <UFormField label="Final call minutes" name="final_call_minutes" help="How long before departure the trip turns to Final call on the screens (default 5).">
                <UInput v-model="state.final_call_minutes" class="w-full" />
            </UFormField>
            <UFormField label="Departed after minutes" name="departed_after_minutes" help="How long after a trip turns Departing it is marked Departed on its own (default 5). Nothing reads plates on the way out.">
                <UInput v-model="state.departed_after_minutes" class="w-full" />
            </UFormField>
            <UFormField label="Departure match before hours" name="departure_match_before_hours" help="A bus plate read at the entry gate is matched to one of its departures up to this many hours before it leaves (default 5).">
                <UInput v-model="state.departure_match_before_hours" class="w-full" />
            </UFormField>
            <UFormField label="Departure match after hours" name="departure_match_after_hours" help="…and up to this many hours after the scheduled departure, for a late bus (default 2).">
                <UInput v-model="state.departure_match_after_hours" class="w-full" />
            </UFormField>
            <UFormField label="Arrival match before hours" name="arrival_match_before_hours" help="A plate read at the entry gate is matched to an expected arrival up to this many hours before its estimated time (default 2).">
                <UInput v-model="state.arrival_match_before_hours" class="w-full" />
            </UFormField>
    </OpsFormPage>

    <div class="mt-6 rounded-lg border border-(--ops-border) bg-(--ops-card) p-5">
        <h3 class="mb-1 text-lg font-semibold text-gray-800 dark:text-white">Terminal charges</h3>
        <p class="mb-4 text-sm text-gray-500">
            What a passenger pays to collect a boarding pass for a ticket bought elsewhere (operator website, Redbus,
            BusOnlineTicket, Easybook), per seat, at the counter and the kiosks. A change applies to new collections from
            the moment it is saved.
        </p>
        <UFormField label="Collection fee (RM, per seat)" name="collection_fee_rm" required help="The total per seat, terminal fee included. With SST set to Excluded below, the SST is added on top of this.">
            <UInput v-model="collectionFee" type="number" min="0" step="0.01" :disabled="!canWrite || !charges" class="w-48" />
        </UFormField>
        <div v-if="charges" class="mt-3 text-sm text-gray-600 dark:text-gray-300">
            The passenger pays {{ rm(charges.collection_total_rm) }}: terminal fee {{ rm(charges.terminal_fee_net_rm) }}<template v-if="charges.terminal_fee_sst_rm"> + SST {{ rm(charges.terminal_fee_sst_rm) }}</template>,
            QR fee {{ rm(charges.boarding_pass_fee_rm) }}<template v-if="charges.boarding_pass_sst_rm"> + SST {{ rm(charges.boarding_pass_sst_rm) }}</template><template v-if="charges.terminal_fee_sst_rm || charges.boarding_pass_sst_rm"> ({{ charges.sst_rate_percent }}%)</template>.
        </div>
        <div v-if="charges?.history.length" class="mt-4">
            <div class="mb-1 text-sm font-medium text-gray-700 dark:text-gray-200">Changes</div>
            <ul class="text-sm text-gray-500">
                <li v-for="h in charges.history" :key="h.valid_from">
                    From {{ h.valid_from_local }}: collection {{ rm(h.collection_fee_rm) }} (facility {{ rm(h.facility_fee_rm) }})
                </li>
            </ul>
        </div>
        <p v-if="chargesError" class="mt-3 text-sm text-error">{{ chargesError }}</p>
        <div v-if="canWrite" class="mt-4 flex justify-end">
            <UButton label="Save" :loading="chargesSaving" :disabled="!chargesChanged" @click="saveCharges" />
        </div>
    </div>

    <div class="mt-6 rounded-lg border border-(--ops-border) bg-(--ops-card) p-5">
        <div class="mb-1 flex items-center justify-between gap-4">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white">SST</h3>
            <USwitch v-model="sst.enabled" label="Enable SST" description="Off: no SST on any terminal charge." :disabled="!canWrite || !charges" />
        </div>
        <p class="mb-4 text-sm text-gray-500">
            Sales and Service Tax on the terminal's own charges. Choose which charges carry SST, and whether the SST is
            included in the amount set above or excluded from it (added on top). Bus fares are not affected.
        </p>
        <template v-if="sst.enabled">
            <UFormField label="SST rate (%)" name="sst_rate_percent" required help="The Sales and Service Tax rate charged on the fees below (currently 8% in Malaysia).">
                <UInput v-model="sst.rate" type="number" min="0" max="100" step="0.01" :disabled="!canWrite || !charges" class="w-32" />
            </UFormField>
            <div class="mt-4 space-y-4">
                <div v-for="f in SST_FEES" :key="f.key" class="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                    <div class="flex items-center justify-between gap-4">
                        <div>
                            <div class="font-semibold text-gray-800 dark:text-white">{{ f.label }}</div>
                            <div class="text-sm text-gray-500">{{ f.hint }}</div>
                        </div>
                        <USwitch v-model="sst[f.key].on" :label="sst[f.key].on ? 'SST on' : 'No SST'" :description="sst[f.key].on ? 'Choose included or excluded below.' : 'This fee is charged without SST.'" :disabled="!canWrite || !charges" />
                    </div>
                    <div v-if="sst[f.key].on" class="mt-3 flex flex-wrap gap-3">
                        <button
                            v-for="m in SST_MODES"
                            :key="m.value"
                            type="button"
                            :disabled="!canWrite"
                            class="rounded-xl border-2 px-5 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60"
                            :class="sst[f.key].mode === m.value ? 'border-primary bg-primary/10' : 'border-gray-200 hover:border-primary/50 dark:border-gray-700'"
                            @click="sst[f.key].mode = m.value"
                        >
                            <div class="font-semibold text-gray-800 dark:text-white">{{ m.label }}</div>
                            <div class="text-sm text-gray-500">{{ m.example }}</div>
                        </button>
                    </div>
                </div>
            </div>
        </template>
        <p v-else class="text-sm text-gray-500">No SST is charged on the terminal fee or the QR fee.</p>
        <p v-if="sstError" class="mt-3 text-sm text-error">{{ sstError }}</p>
        <div v-if="canWrite" class="mt-4 flex justify-end">
            <UButton label="Save" :loading="sstSaving" :disabled="!sstChanged" @click="saveSst" />
        </div>
    </div>

    <div class="mt-6 rounded-lg border border-(--ops-border) bg-(--ops-card) p-5">
        <div class="mb-1 flex items-center justify-between gap-4">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white">Commission</h3>
            <USwitch v-model="commission.enabled" label="Charge commission" description="Off: RM0.00 commission on new tickets." :disabled="!canWrite || !charges" />
        </div>
        <p class="text-sm text-gray-500">
            <template v-if="commission.enabled">
                The bus operator pays a commission on every ticket sold at the counter and the kiosks, from the ticket
                charge rules (10% of the fare, max RM5.00, unless set otherwise). The reports take it off the operator's payout.
            </template>
            <template v-else>
                No commission is charged on tickets sold from now. Tickets already sold keep the commission they were sold with.
            </template>
        </p>
        <p v-if="commissionError" class="mt-3 text-sm text-error">{{ commissionError }}</p>
        <div v-if="canWrite" class="mt-4 flex justify-end">
            <UButton label="Save" :loading="commissionSaving" :disabled="!commissionChanged" @click="saveCommission" />
        </div>
    </div>

    <div class="mt-6 rounded-lg border border-(--ops-border) bg-(--ops-card) p-5">
        <h3 class="mb-1 text-lg font-semibold text-gray-800 dark:text-white">Commercial charge</h3>
        <p class="mb-4 text-sm text-gray-500">
            What the bus operator pays the terminal for every check-in pax (a ticket bought elsewhere and collected here).
            The Full Complete Report takes it off the operator's payout when it is run with the commercial charge.
        </p>
        <UFormField label="Rate (RM, per check-in pax)" name="commercial_charge_rm" required help="0.00 for no charge. In tiered mode this rate still applies to bookings made before the tier start date.">
            <UInput v-model="commercial.rate" type="number" min="0" step="0.01" :disabled="!canWrite || !charges" class="w-48" />
        </UFormField>
        <UFormField label="Mode" class="mt-4" required>
            <div class="flex flex-wrap gap-3">
                <button
                    v-for="m in COMMERCIAL_MODES"
                    :key="m.value"
                    type="button"
                    :disabled="!canWrite || !charges"
                    class="rounded-xl border-2 px-5 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60"
                    :class="commercial.mode === m.value ? 'border-primary bg-primary/10' : 'border-gray-200 hover:border-primary/50 dark:border-gray-700'"
                    @click="commercial.mode = m.value"
                >
                    <div class="font-semibold text-gray-800 dark:text-white">{{ m.label }}</div>
                    <div class="text-sm text-gray-500">{{ m.example }}</div>
                </button>
            </div>
        </UFormField>
        <p v-if="charges && commercial.mode === 'tiered'" class="mt-3 text-sm text-gray-600 dark:text-gray-300">
            From {{ charges.commercial_charge_tiered_from.split('-').reverse().join('/') }}: {{ charges.commercial_charge_tier_text }}.
        </p>
        <p v-if="commercialError" class="mt-3 text-sm text-error">{{ commercialError }}</p>
        <div v-if="canWrite" class="mt-4 flex justify-end">
            <UButton label="Save" :loading="commercialSaving" :disabled="!commercialChanged" @click="saveCommercial" />
        </div>
    </div>

    <div class="mt-6 rounded-lg border border-(--ops-border) bg-(--ops-card) p-5">
        <h3 class="mb-1 text-lg font-semibold text-gray-800 dark:text-white">Display</h3>
        <p class="mb-4 text-sm text-gray-500">How times show on this location's screens, such as the sale dashboard.</p>
        <UFormField label="Time format" required help="Sets how times look on every screen of this location; it does not change any times.">
            <div class="flex flex-wrap gap-3">
                <button
                    v-for="f in TIME_FORMATS"
                    :key="f.value"
                    type="button"
                    :disabled="!canWrite"
                    class="rounded-xl border-2 px-5 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60"
                    :class="timeFormat === f.value ? 'border-primary bg-primary/10' : 'border-gray-200 hover:border-primary/50 dark:border-gray-700'"
                    @click="timeFormat = f.value"
                >
                    <div class="font-semibold text-gray-800 dark:text-white">{{ f.label }}</div>
                    <div class="text-sm text-gray-500">e.g. {{ f.example }}</div>
                </button>
            </div>
        </UFormField>
        <p v-if="displayError" class="mt-3 text-sm text-error">{{ displayError }}</p>
        <div v-if="canWrite" class="mt-4 flex justify-end">
            <UButton label="Save" :loading="displaySaving" :disabled="timeFormat === savedFormat" @click="saveDisplay" />
        </div>
    </div>
    </div>
</template>
