<script setup lang="ts">
import { parseDate, type CalendarDate } from '@internationalized/date'

// Date field that always shows DD/MM/YYYY as one value (doc 09, "Dates and times"), whatever the
// browser's language. Like the flatpickr fields in ttklia-v2 it is read-only text: clicking it (or the
// calendar icon) opens a month picker. The model stays YYYY-MM-DD, the API's date format (doc 04).
// `min` / `max` (YYYY-MM-DD) limit the dates that can be picked; `clearable` adds an x where empty is allowed.
// Every date field of the web apps is this one, AppDateTimeInput or AppMonthInput (user, 2 Jan 2027).
// `month`: pick a month instead; the model is YYYY-MM and it shows MM/YYYY (AppMonthInput).
defineOptions({ inheritAttrs: false })
const model = defineModel<string | null>({ default: '' })
const props = defineProps<{
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    min?: string
    max?: string
    placeholder?: string
    clearable?: boolean
    disabled?: boolean
    month?: boolean
}>()
const attrs = useAttrs()
const open = ref(false)

const toDate = (s?: string | null) => {
    const day = s && /^\d{4}-\d{2}$/.test(s) ? `${s}-01` : s
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined
    try {
        return parseDate(day)
    } catch {
        return undefined
    }
}

const value = computed(() => toDate(model.value))
const minValue = computed(() => toDate(props.min))
const maxValue = computed(() => toDate(props.max))
const display = computed(() => {
    const [y, m, d] = (value.value?.toString() ?? '').split('-')
    return !y ? '' : props.month ? `${m}/${y}` : `${d}/${m}/${y}`
})
/** aria-label and title go to the field itself; the class sizes the whole. */
const rest = computed(() => Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== 'class')))

function pick(v: unknown) {
    model.value = v ? (v as CalendarDate).toString().slice(0, props.month ? 7 : 10) : ''
    open.value = false
}
</script>

<template>
    <UPopover v-model:open="open" :content="{ align: 'start' }">
        <!-- The trigger is a plain div: on the UInput itself it would turn the <input> into type="button" (centred text). -->
        <div :class="attrs.class ?? 'w-full'">
            <UInput
                v-bind="rest"
                :model-value="display"
                readonly
                :disabled="props.disabled"
                :size="props.size"
                :placeholder="props.placeholder ?? (props.month ? 'MM/YYYY' : 'DD/MM/YYYY')"
                trailing-icon="i-bx-calendar"
                class="w-full"
                :ui="{ base: 'cursor-pointer' }"
                @keydown.enter.prevent="open = true"
                @keydown.space.prevent="open = true"
            >
                <template v-if="props.clearable && display && !props.disabled" #trailing>
                    <UButton icon="i-bx-x" size="xs" color="neutral" variant="link" aria-label="Clear date" @click.stop="pick(null)" @pointerdown.stop />
                </template>
            </UInput>
        </div>
        <template v-if="!props.disabled" #content>
            <UCalendar
                :model-value="value"
                :type="props.month ? 'month' : 'date'"
                locale="en-GB"
                :week-starts-on="0"
                :min-value="minValue"
                :max-value="maxValue"
                class="p-2"
                @update:model-value="pick"
            />
        </template>
    </UPopover>
</template>
