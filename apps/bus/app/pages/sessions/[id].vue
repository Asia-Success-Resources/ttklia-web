<script setup lang="ts">
import type { CashSessionDetail } from '~/types/sale'

// View Session, as ttklia-v2 admin/bus/sessions/show.blade.php: Counter, Staff, Total Revenue and Transactions on top;
// Time & Activity and Financial Breakdown on the left; the Session Receipt (80 mm SESSION SUMMARY) with Print Receipt
// on the right; End Session (v2 forceEnd: a supervisor ends someone's open session) with the closing cash.
// Ending a session at the counter comes here too, as v2 redirected to this page, so the summary can be printed.
// GET /cash-sessions/{id}, POST /cash-sessions/{id}/close. Permission: bus.sessions.read (or the cashier's own session).
const route = useRoute()
const id = computed(() => String(route.params.id))
useHead({ title: () => `View Session #${id.value}` })

const api = useApi()
const { slug } = useWorkspace()
const { can } = useMe()
const toast = useToast()
const { resolveTo } = useOpsShell()
const session = ref<CashSessionDetail | null>(null)
const error = ref<string | null>(null)
const generatedAt = ref('')

const kl = (iso: string | null, opts: Intl.DateTimeFormatOptions): Record<string, string> => {
    if (!iso) return {}
    return Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', ...opts }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
}
/** v2 'h:ia d M Y': 09:15am 02 Dec 2026 */
const longTime = (iso: string | null) => {
    const p = kl(iso, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h12' })
    return p.day ? `${p.hour}:${p.minute}${String(p.dayPeriod).toLowerCase()} ${p.day} ${p.month} ${p.year}` : ''
}
const nowStamp = () => {
    const p = kl(new Date().toISOString(), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    return `${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}:${p.second}`
}

async function load() {
    if (!slug.value) return
    try {
        session.value = (await api.get<{ data: CashSessionDetail }>(api.workspacePath(slug.value, `/cash-sessions/${id.value}`))).data
        generatedAt.value = nowStamp()
        error.value = null
    } catch (e) {
        error.value = toProblem(e)?.detail ?? 'Unable to load the session.'
    }
}
onMounted(async () => {
    await load()
    // Coming from End Session at the counter: offer the summary print straight away, as v2 did.
    if (route.query.print === '1' && session.value) setTimeout(printReceipt, 300)
})

/** The API leaves the system's sales out of an open booking session, so the closing form is not copied from them. */
const sales = (sen: number | null | undefined) => (sen === null || sen === undefined ? 'After closing' : rm(sen))
const rm = (sen: number | null | undefined) => `RM ${((sen ?? 0) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const transactions = computed(() => (session.value?.total_bookings ?? 0) + (session.value?.total_collections ?? 0) + (session.value?.total_codes ?? 0))
const cashSales = computed(() => (session.value?.current_cash_sen ?? 0) - (session.value?.opening_float_sen ?? 0))
const stats = computed<{ label: string; value: string; icon: string; tone: string; money?: boolean }[]>(() => {
    const s = session.value
    if (!s) return []
    return [
        { label: 'Counter', value: s.counter_name ?? '-', icon: 'i-bx-store', tone: 'bg-blue-500/10 text-blue-500' },
        { label: 'Staff', value: s.user_name ?? '-', icon: 'i-bx-user', tone: 'bg-indigo-500/10 text-indigo-500' },
        { label: 'Total Revenue', value: sales(s.total_sales_sen), icon: 'i-bx-dollar-circle', tone: 'bg-success/10 text-success', money: true },
        { label: 'Transactions', value: String(transactions.value), icon: 'i-bx-receipt', tone: 'bg-orange-500/10 text-orange-500' },
    ]
})
/** Settled (B) less system (A): positive = over collected, negative = short (user, 27 Dec 2026). */
const difference = computed(() => {
    const s = session.value
    return (s?.card_settled_sen ?? 0) + (s?.ewallet_settled_sen ?? 0) - (s?.card_system_sen ?? 0) - (s?.ewallet_system_sen ?? 0)
})
const hasClosingForm = computed(() => !!session.value?.closed_at && session.value.card_settled_sen !== null)
const open = computed(() => !!session.value && !session.value.closed_at)
const canEnd = computed(() => open.value && (can('bus.sessions.write') || can('bus.counter.write') || can('bus.sales.write')))

function printReceipt() {
    generatedAt.value = nowStamp()
    nextTick(() => window.print())
}

/** The FORM CLOSING BUS on A4, in place of the 80 mm slip while it prints. */
const printingForm = ref(false)
async function printClosingForm() {
    printingForm.value = true
    await nextTick()
    const logo = document.querySelector<HTMLImageElement>('#cf-print img')
    await logo?.decode().catch(() => undefined)
    window.print()
    printingForm.value = false
}

// End Session (v2 end-session modal), with the closing form for a booking counter
const closing = useClosingForm()
const needsForm = computed(() => session.value?.kind === 'booking')
const endOpen = ref(false)
const closingCash = ref<number | null>(null)
const ending = ref(false)
async function openEnd() {
    await load()
    closingCash.value = session.value ? (session.value.current_cash_sen ?? 0) / 100 : null
    endOpen.value = true
}
async function endSession() {
    const settlement = needsForm.value ? closing.payload() : {}
    if (!session.value || closingCash.value === null || closingCash.value < 0 || !settlement) return
    ending.value = true
    try {
        await api.post(api.workspacePath(slug.value ?? '', `/cash-sessions/${session.value.id}/close`), { counted_sen: Math.round(closingCash.value * 100), ...settlement })
        endOpen.value = false
        closing.reset()
        toast.add({ title: 'Session ended', color: 'success' })
        await load()
        printReceipt()
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to end the session.', color: 'error' })
    } finally {
        ending.value = false
    }
}

// Fix Closing Amount: an amount keyed in wrong at closing (user, 2 Jan 2027). PATCH /cash-sessions/{id}/closing, bus.sessions.fix.
const canFix = computed(() => !!session.value?.closed_at && can('bus.sessions.fix'))
const fixOpen = ref(false)
const fixing = ref(false)
const fix = reactive<{ cash: number | null; card: number | null; ewallet: number | null; reason: string }>({ cash: null, card: null, ewallet: null, reason: '' })
const FIX_LABELS: Record<string, string> = { counted_sen: 'Closing Cash', card_settled_sen: 'Sales Credit Card By Settlement', ewallet_settled_sen: 'Sales E-Wallet by Merchant' }
const toSen = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null)
const fixAmounts = computed<Record<string, number | null>>(() => ({
    counted_sen: toSen(fix.cash),
    ...(hasClosingForm.value ? { card_settled_sen: toSen(fix.card), ewallet_settled_sen: toSen(fix.ewallet) } : {}),
}))
const fixReady = computed(() => {
    const amounts = Object.entries(fixAmounts.value)
    return amounts.every(([, v]) => v !== null) && amounts.some(([k, v]) => v !== session.value?.[k as 'counted_sen'])
})
function openFix() {
    const s = session.value
    if (!s) return
    const ringgit = (sen: number | null) => (sen === null ? null : sen / 100)
    Object.assign(fix, { cash: ringgit(s.counted_sen), card: ringgit(s.card_settled_sen), ewallet: ringgit(s.ewallet_settled_sen), reason: '' })
    fixOpen.value = true
}
async function saveFix() {
    if (!session.value || !fixReady.value) return
    fixing.value = true
    try {
        session.value = (await api.patch<{ data: CashSessionDetail }>(api.workspacePath(slug.value ?? '', `/cash-sessions/${session.value.id}/closing`),
            { ...fixAmounts.value, reason: fix.reason.trim() || null })).data
        fixOpen.value = false
        toast.add({ title: 'Closing amount fixed', color: 'success' })
    } catch (e) {
        toast.add({ title: toProblem(e)?.detail ?? 'Unable to fix the closing amount.', color: 'error' })
    } finally {
        fixing.value = false
    }
}

const card = 'rounded-xl border border-(--ops-border) bg-(--ops-card) shadow-sm'
const dt = 'text-sm font-medium text-muted'
const dd = 'mt-1 text-base font-semibold text-highlighted'
</script>

<template>
    <div>
        <div class="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <OpsBreadcrumb :title="`View Session #${id}`" :parent="{ label: 'Sessions', to: resolveTo('/sessions') }" />
            <UButton v-if="canEnd" label="End Session" icon="i-bx-arrow-out-right-square-half" color="error" @click="openEnd" />
            <UButton v-if="canFix" label="Fix Closing Amount" icon="i-bx-edit" color="neutral" variant="outline" @click="openFix" />
        </div>

        <UAlert v-if="error" class="mb-6" color="error" variant="soft" :title="error" />

        <template v-if="session">
            <!-- Top stats -->
            <div class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
                <div v-for="s in stats" :key="s.label" :class="card" class="p-5">
                    <div class="flex items-center gap-3">
                        <div class="flex size-10 shrink-0 items-center justify-center rounded-lg" :class="s.tone"><UIcon :name="s.icon" class="size-5" /></div>
                        <div>
                            <p class="text-sm font-medium text-muted">{{ s.label }}</p>
                            <p class="mt-0.5 text-lg font-bold" :class="s.money ? 'text-success' : 'text-highlighted'">{{ s.value }}</p>
                        </div>
                    </div>
                </div>
            </div>

            <div class="grid grid-cols-1 gap-6 lg:grid-cols-12 print:hidden">
                <!-- Details -->
                <div class="space-y-6 lg:col-span-7 xl:col-span-8">
                    <div :class="card" class="p-6">
                        <h3 class="mb-4 border-b border-default pb-2 text-lg font-semibold text-highlighted">Time &amp; Activity</h3>
                        <dl class="grid grid-cols-1 gap-y-4 sm:grid-cols-2">
                            <div><dt :class="dt">Started At</dt><dd :class="dd">{{ longTime(session.opened_at) }}</dd></div>
                            <div><dt :class="dt">Ended At</dt><dd :class="dd">{{ session.closed_at ? longTime(session.closed_at) : 'Active' }}</dd></div>
                            <div><dt :class="dt">Total Bookings</dt><dd :class="dd">{{ session.total_bookings ?? 0 }}</dd></div>
                            <div><dt :class="dt">Total Collections</dt><dd :class="dd">{{ session.total_collections ?? 0 }}</dd></div>
                            <div><dt :class="dt">Total Codes Sold</dt><dd :class="dd">{{ session.total_codes ?? 0 }}</dd></div>
                            <div><dt :class="dt">Total Cancelled</dt><dd :class="dd">{{ session.total_cancelled ?? 0 }}</dd></div>
                        </dl>
                    </div>

                    <div :class="card" class="p-6">
                        <h3 class="mb-4 border-b border-default pb-2 text-lg font-semibold text-highlighted">Financial Breakdown</h3>
                        <dl class="grid grid-cols-1 gap-y-4 sm:grid-cols-2">
                            <div><dt :class="dt">Opening Cash</dt><dd :class="dd">{{ rm(session.opening_float_sen) }}</dd></div>
                            <div><dt :class="dt">Cash Sales</dt><dd :class="dd">{{ rm(cashSales) }}</dd></div>
                            <div><dt :class="dt">Card Sales</dt><dd :class="dd">{{ sales(session.card_sales_sen) }}</dd></div>
                            <div><dt :class="dt">e-Wallet Sales</dt><dd :class="dd">{{ sales(session.ewallet_sales_sen) }}</dd></div>
                        </dl>
                        <div class="mt-6 rounded-lg bg-elevated p-4">
                            <div class="flex items-center justify-between">
                                <span class="text-base font-medium text-toned">Expected Current Cash (Including Float)</span>
                                <span class="text-xl font-bold text-highlighted">{{ rm(session.closed_at ? session.expected_sen : session.current_cash_sen) }}</span>
                            </div>
                            <div v-if="session.closed_at" class="mt-3 flex items-center justify-between border-t border-default pt-3">
                                <span class="text-base font-medium text-toned">Actual Closing Cash</span>
                                <span class="text-xl font-bold" :class="(session.variance_sen ?? 0) === 0 ? 'text-success' : 'text-error'">{{ rm(session.counted_sen) }}</span>
                            </div>
                            <div v-if="session.closed_at && (session.variance_sen ?? 0) !== 0" class="mt-1 text-right text-sm text-error">
                                {{ (session.variance_sen ?? 0) > 0 ? 'Over' : 'Short' }} by {{ rm(Math.abs(session.variance_sen ?? 0)) }}
                            </div>
                        </div>
                    </div>

                    <div v-if="hasClosingForm" :class="card" class="p-6">
                        <div class="mb-4 flex items-center justify-between border-b border-default pb-2">
                            <h3 class="text-lg font-semibold text-highlighted">Closing Form</h3>
                            <UButton label="Print Closing Form" icon="i-bx-printer" color="neutral" variant="outline" @click="printClosingForm" />
                        </div>
                        <dl class="grid grid-cols-1 gap-y-4 sm:grid-cols-2">
                            <div><dt :class="dt">Sales Credit Card System</dt><dd :class="dd">{{ rm(session.card_system_sen) }}</dd></div>
                            <div><dt :class="dt">Sales Credit Card By Settlement</dt><dd :class="dd">{{ rm(session.card_settled_sen) }}</dd></div>
                            <div><dt :class="dt">Sales E-Wallet by System</dt><dd :class="dd">{{ rm(session.ewallet_system_sen) }}</dd></div>
                            <div><dt :class="dt">Sales E-Wallet by Merchant</dt><dd :class="dd">{{ rm(session.ewallet_settled_sen) }}</dd></div>
                            <div><dt :class="dt">Total A</dt><dd :class="dd">{{ rm((session.card_system_sen ?? 0) + (session.ewallet_system_sen ?? 0)) }}</dd></div>
                            <div><dt :class="dt">Total B</dt><dd :class="dd">{{ rm((session.card_settled_sen ?? 0) + (session.ewallet_settled_sen ?? 0)) }}</dd></div>
                        </dl>
                        <div class="mt-6 flex items-center justify-between rounded-lg bg-elevated p-4">
                            <span class="text-base font-medium text-toned">Total B - A</span>
                            <span class="text-xl font-bold" :class="difference === 0 ? 'text-success' : 'text-error'">{{ rm(difference) }}</span>
                        </div>
                        <p v-if="session.closing_note" class="mt-3 whitespace-pre-line text-sm text-toned">{{ session.closing_note }}</p>
                    </div>

                    <div v-if="session.closing_fixes.length" :class="card" class="p-6">
                        <h3 class="mb-4 border-b border-default pb-2 text-lg font-semibold text-highlighted">Closing Amount Fixes</h3>
                        <ul class="divide-y divide-default">
                            <li v-for="f in [...session.closing_fixes].reverse()" :key="f.at" class="py-3 first:pt-0 last:pb-0">
                                <p class="text-sm text-muted">Fixed by <span class="font-semibold text-highlighted">{{ f.name ?? '-' }}</span> at {{ longTime(f.at) }}</p>
                                <p v-for="(c, field) in f.changes" :key="field" class="mt-1 text-sm text-toned">
                                    {{ FIX_LABELS[field] ?? field }}: <span class="line-through">{{ rm(c[0]) }}</span> to <span class="font-semibold text-highlighted">{{ rm(c[1]) }}</span>
                                </p>
                                <p v-if="f.reason" class="mt-1 text-sm text-toned">Reason: {{ f.reason }}</p>
                            </li>
                        </ul>
                    </div>
                </div>

                <!-- Session receipt -->
                <div class="lg:col-span-5 xl:col-span-4">
                    <div :class="card" class="sticky top-24 p-6">
                        <div class="mb-4 flex items-center justify-between border-b border-default pb-4">
                            <h3 class="text-lg font-semibold text-highlighted">Session Receipt</h3>
                            <UButton label="Print Receipt" icon="i-bx-printer" @click="printReceipt" />
                        </div>
                        <div class="flex justify-center overflow-hidden rounded-lg bg-elevated p-4">
                            <div class="w-full max-w-[80mm] shrink-0 border border-default shadow-sm">
                                <SessionSummaryReceipt :session="session" :generated-at="generatedAt" />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <SessionSummaryReceipt v-if="!printingForm" :session="session" :generated-at="generatedAt" print />
            <ClosingFormPrint v-else :session="session" />
        </template>
        <AppFetching v-else-if="!error" />

        <UModal v-model:open="fixOpen" title="Fix Closing Amount" :ui="{ overlay: 'bg-black/50' }">
            <template #body>
                <div class="space-y-4">
                    <UFormField label="Closing Cash (RM)" required>
                        <UInput v-model.number="fix.cash" type="number" step="0.01" min="0" size="lg" class="w-full" />
                    </UFormField>
                    <ClosingFormFields v-if="hasClosingForm" :form="fix" />
                    <UFormField label="Reason">
                        <UInput v-model="fix.reason" maxlength="255" size="lg" class="w-full" />
                    </UFormField>
                    <p class="text-sm text-muted">Your name, the time, and the old and new amounts are kept on this session.</p>
                </div>
            </template>
            <template #footer>
                <div class="flex w-full justify-end gap-3">
                    <UButton label="Cancel" color="neutral" variant="outline" @click="fixOpen = false" />
                    <UButton label="Save" :loading="fixing" :disabled="!fixReady" @click="saveFix" />
                </div>
            </template>
        </UModal>

        <!-- End Session (v2 end-session modal) -->
        <UModal v-model:open="endOpen" title="End Session" :ui="{ overlay: 'bg-black/50', content: 'sm:max-w-2xl' }">
            <template #body>
                <div v-if="session" class="space-y-4">
                    <UAlert color="warning" variant="soft" icon="i-bx-shield" :title="`You are ending this session. This session belongs to ${session.user_name ?? 'the cashier'}.`" />
                    <div class="grid grid-cols-1 gap-6 sm:grid-cols-2">
                        <div class="space-y-4">
                            <div><p :class="dt">Total Bookings</p><p class="text-lg font-semibold text-highlighted">{{ session.total_bookings ?? 0 }}</p></div>
                            <div><p :class="dt">Total Collections</p><p class="text-lg font-semibold text-highlighted">{{ session.total_collections ?? 0 }}</p></div>
                            <div><p :class="dt">Total Codes Sold</p><p class="text-lg font-semibold text-highlighted">{{ session.total_codes ?? 0 }}</p></div>
                            <div><p :class="dt">Total Cancelled</p><p class="text-lg font-semibold text-highlighted">{{ session.total_cancelled ?? 0 }}</p></div>
                        </div>
                        <div class="space-y-4 rounded-xl bg-elevated p-4">
                            <div><p :class="dt">Opening Cash</p><p class="text-lg font-semibold text-highlighted">{{ rm(session.opening_float_sen) }}</p></div>
                            <div><p :class="dt">Current Cash (Including Float)</p><p class="text-lg font-semibold text-primary">{{ rm(session.current_cash_sen) }}</p></div>
                            <UFormField label="Closing Cash (RM)" required class="border-t border-default pt-4">
                                <UInput v-model.number="closingCash" type="number" step="0.01" min="0" size="lg" class="w-full" />
                            </UFormField>
                            <ClosingFormFields v-if="needsForm" :form="closing" />
                        </div>
                    </div>
                </div>
            </template>
            <template #footer>
                <div class="flex w-full justify-end gap-3">
                    <UButton label="Cancel" color="neutral" variant="outline" @click="endOpen = false" />
                    <UButton label="End Session & Close Register" color="error" :loading="ending" :disabled="closingCash === null || closingCash < 0 || (needsForm && !closing.valid)" @click="endSession" />
                </div>
            </template>
        </UModal>
    </div>
</template>
