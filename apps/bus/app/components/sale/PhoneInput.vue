<script setup lang="ts">
// Phone number with its country code picked from a list (user, 17/12/2026: "phone number has the country code to choose
// from the dropdown"). The model is the full number, +<code><number> (the leading 0 of the number dropped), which the
// API keeps as given (OpsOrderController::phone). Malaysia first.
const model = defineModel<string>({ default: '' })

const COUNTRIES = [
    ['Malaysia', '60'], ['Singapore', '65'], ['Thailand', '66'], ['Indonesia', '62'], ['Brunei', '673'], ['Philippines', '63'],
    ['Vietnam', '84'], ['Cambodia', '855'], ['Laos', '856'], ['Myanmar', '95'], ['China', '86'], ['Hong Kong', '852'],
    ['Taiwan', '886'], ['Japan', '81'], ['South Korea', '82'], ['India', '91'], ['Bangladesh', '880'], ['Pakistan', '92'],
    ['Nepal', '977'], ['Sri Lanka', '94'], ['Saudi Arabia', '966'], ['United Arab Emirates', '971'], ['Australia', '61'],
    ['New Zealand', '64'], ['United Kingdom', '44'], ['United States / Canada', '1'],
] as const
const items = COUNTRIES.map(([name, c]) => ({ label: `+${c} ${name}`, value: c as string }))
// Longest code first, so +673 is not read as +67…
const byLength = [...COUNTRIES].map(([, c]) => c).sort((a, b) => b.length - a.length)

const code = ref('60')
const local = ref('')

// Split a number set from outside (Copy from, a reset) into code + number.
watch(model, (v) => {
    if (v === compose()) return
    const digits = (v ?? '').replace(/\D/g, '')
    const found = (v ?? '').startsWith('+') ? byLength.find((c) => digits.startsWith(c)) : undefined
    if (found) {
        code.value = found
        local.value = digits.slice(found.length)
    } else {
        local.value = digits
    }
}, { immediate: true })

function compose(): string {
    const digits = local.value.replace(/\D/g, '').replace(/^0+/, '')
    return digits ? `+${code.value}${digits}` : ''
}
watch([code, local], () => { model.value = compose() })
</script>

<template>
    <div class="flex w-full gap-2">
        <USelectMenu v-model="code" :items="items" value-key="value" class="w-28 shrink-0" :search-input="{ placeholder: 'Country…' }">
            <template #default>+{{ code }}</template>
        </USelectMenu>
        <UInput v-model="local" inputmode="tel" placeholder="12 345 6789" class="w-full" />
    </div>
</template>
