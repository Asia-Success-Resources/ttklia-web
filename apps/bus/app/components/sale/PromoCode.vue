<script setup lang="ts">
// Promo code above the total of a booking or tour order (user, 30 Dec 2026). Before the order exists, the discount is
// quoted on the fares (GET /bus/promo-quote) and asked again when they change; the code is then sent with the order.
// With `order` (seats held), it is put on or taken off that order (POST /orders/{uuid}/promo), which works the total out.
const props = defineProps<{ type: 'booking' | 'tour'; amountSen: number; order?: string | null; disabled?: boolean }>()
const emit = defineEmits<{ order: [order: unknown] }>()
/** The code in use, as the API names it; null without one. */
const code = defineModel<string | null>({ default: null })
const discount = defineModel<number>('discount', { default: 0 })
const busy = defineModel<boolean>('busy', { default: false })

const api = useApi()
const { slug } = useWorkspace()
const path = (p: string) => api.workspacePath(slug.value ?? '', p)
const text = ref('')
const error = ref<string | null>(null)
// Only the latest quote counts: the ticket count can change while one is loading.
let asked = 0

const reason = (e: unknown) => toProblem(e)?.detail ?? 'Unable to check the promo code.'

async function quote(value: string) {
    const id = ++asked
    busy.value = true
    error.value = null
    try {
        const res = await api.get<{ data: { code: string; discount_sen: number } }>(path('/bus/promo-quote'), { code: value, type: props.type, amount_sen: props.amountSen })
        if (id !== asked) return
        code.value = res.data.code
        discount.value = res.data.discount_sen
        text.value = ''
    } catch (e) {
        if (id !== asked) return
        code.value = null
        discount.value = 0
        text.value = value
        error.value = reason(e)
    } finally {
        if (id === asked) busy.value = false
    }
}

async function setOnOrder(value: string | null) {
    busy.value = true
    error.value = null
    try {
        const res = await api.post<{ data: { promo_code: string | null } }>(path(`/orders/${props.order}/promo`), { code: value })
        code.value = res.data.promo_code
        text.value = ''
        emit('order', res.data)
    } catch (e) {
        error.value = reason(e)
    } finally {
        busy.value = false
    }
}

function apply() {
    const value = text.value.trim()
    if (!value || busy.value || props.disabled) return
    return props.order ? setOnOrder(value) : quote(value)
}

function remove() {
    if (props.order) return setOnOrder(null)
    asked++
    busy.value = false
    code.value = null
    discount.value = 0
    error.value = null
}

watch(() => props.amountSen, (amount) => {
    if (props.order || !code.value) return
    if (amount > 0) quote(code.value)
    else discount.value = 0
})
// The sale was finished or started again.
watch(code, (value) => {
    if (!value && !error.value) text.value = ''
})
</script>

<template>
    <div class="border-t border-(--ops-border) pt-3">
        <div v-if="code" class="flex items-center justify-between gap-3">
            <dt class="text-sm font-medium text-gray-500 dark:text-gray-400">Promo code</dt>
            <dd class="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
                {{ code }}
                <UButton size="xs" variant="ghost" color="error" icon="i-bx-x" aria-label="Remove promo code" :loading="busy" @click="remove" />
            </dd>
        </div>
        <UFormField v-else label="Promo Code" :error="error ?? undefined">
            <div class="flex gap-2">
                <UInput
                    v-model="text"
                    placeholder="Enter promo code"
                    size="lg"
                    class="flex-1"
                    maxlength="40"
                    autocomplete="off"
                    :ui="{ base: 'uppercase placeholder:normal-case' }"
                    @update:model-value="error = null"
                    @keydown.enter.prevent="apply"
                />
                <UButton label="Apply" size="lg" variant="outline" :loading="busy" :disabled="disabled || !text.trim() || (!order && amountSen <= 0)" @click="apply" />
            </div>
        </UFormField>
    </div>
</template>
