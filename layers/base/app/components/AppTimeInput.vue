<script setup lang="ts">
// Time field typed as hour : minute, with AM / PM when the workspace uses 12-hour times (useTimeFormat).
// The hour takes 24-hour input as in ttklia-v2 (user, 14 Dec 2026): 13–23 turns into 1–11 PM straight away,
// 12 into 12 PM and 0 into 12 AM; 1–11 fills AM first (staff can switch it to PM).
// AM / PM stays empty until an hour is typed. "a" / "p" in either box picks AM / PM.
// The model is "HH:MM" in 24 hours (what the API takes, as <input type="time"> gave), or "" until complete.
const model = defineModel<string>({ default: '' })
const props = defineProps<{ size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; disabled?: boolean }>()

const clock = useTimeFormat()
const hour12 = computed(() => clock.hour12.value)

const hourText = ref('')
const minuteText = ref('')
const meridiem = ref<'AM' | 'PM' | ''>('')
const minuteEl = useTemplateRef<{ inputRef?: HTMLInputElement }>('minuteInput')

const pad = (n: number) => String(n).padStart(2, '0')

/** The 24-hour value of what is typed, or null while incomplete. */
function value24(): string | null {
    if (hourText.value === '' || minuteText.value === '') return null
    const h = Number(hourText.value)
    const m = Number(minuteText.value)
    if (!Number.isInteger(h) || !Number.isInteger(m) || m > 59) return null
    if (!hour12.value) return h <= 23 ? `${pad(h)}:${pad(m)}` : null
    if (h < 1 || h > 12 || !meridiem.value) return null
    const h24 = meridiem.value === 'AM' ? h % 12 : (h % 12) + 12
    return `${pad(h24)}:${pad(m)}`
}

function emit() {
    const v = value24() ?? ''
    if (v !== model.value) model.value = v
}

/** A whole hour typed: in 12-hour mode turn 0 and 12–23 into 12-hour + AM / PM, and fill AM for 1–11. */
function settleHour() {
    if (hourText.value === '') return
    const h = Number(hourText.value)
    if (!hour12.value) {
        hourText.value = String(Math.min(h, 23))
        return
    }
    if (h === 0) {
        hourText.value = '12'
        meridiem.value = 'AM'
    } else if (h === 12) {
        meridiem.value = 'PM'
    } else if (h > 12) {
        hourText.value = String(Math.min(h, 23) - 12)
        meridiem.value = 'PM'
    } else {
        meridiem.value = 'AM'
    }
}

function onHour(raw: string | number) {
    const digits = String(raw ?? '').replace(/\D/g, '').slice(0, 2)
    hourText.value = digits
    // Complete after two digits, or after one that no second digit can follow (3–9: no hour 30+).
    if (digits.length === 2 || (digits.length === 1 && Number(digits) >= 3)) {
        settleHour()
        settled = true
        minuteEl.value?.inputRef?.focus()
        minuteEl.value?.inputRef?.select()
    }
    emit()
}

function onMinute(raw: string | number) {
    const digits = String(raw ?? '').replace(/\D/g, '').slice(0, 2)
    // 6–9 cannot start a two-digit minute: it is that minute.
    minuteText.value = digits.length === 1 && Number(digits) >= 6 ? `0${digits}` : digits
    if (minuteText.value.length === 2 && Number(minuteText.value) > 59) minuteText.value = '59'
    emit()
}

// Settled already when the hour was completed by typing; on blur only a 1- or 2-digit hour left as typed.
let settled = false
function onHourBlur() {
    if (!settled) settleHour()
    settled = false
    if (hourText.value.length === 1 && !hour12.value) hourText.value = pad(Number(hourText.value))
    emit()
}

function onMinuteBlur() {
    if (minuteText.value.length === 1) minuteText.value = pad(Number(minuteText.value))
    emit()
}

function pick(m: 'AM' | 'PM') {
    meridiem.value = m
    emit()
}

function onKey(e: KeyboardEvent) {
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || /\d/.test(e.key)) return
    e.preventDefault()
    const k = e.key.toLowerCase()
    if (hour12.value && (k === 'a' || k === 'p')) pick(k === 'a' ? 'AM' : 'PM')
    else if (k === ':' && e.target !== minuteEl.value?.inputRef) minuteEl.value?.inputRef?.focus()
}

// Follow the model when it is set from outside (cleared after a save, or a value given).
watch(
    [model, hour12],
    ([v]) => {
        if (v === (value24() ?? '')) return
        const m = /^(\d{1,2}):(\d{2})/.exec(v ?? '')
        if (!m) {
            hourText.value = ''
            minuteText.value = ''
            meridiem.value = ''
            return
        }
        const h = Number(m[1])
        minuteText.value = m[2]!
        if (hour12.value) {
            hourText.value = String(h % 12 === 0 ? 12 : h % 12)
            meridiem.value = h < 12 ? 'AM' : 'PM'
        } else {
            hourText.value = pad(h)
        }
    },
    { immediate: true },
)
</script>

<template>
    <div class="flex w-full items-center gap-2">
        <UInput
            :model-value="hourText"
            :size="props.size"
            :disabled="props.disabled"
            inputmode="numeric"
            maxlength="2"
            placeholder="HH"
            aria-label="Hour"
            class="w-16"
            :ui="{ base: 'text-center tabular-nums' }"
            @update:model-value="onHour"
            @blur="onHourBlur"
            @keydown="onKey"
            @focus="(e: FocusEvent) => (e.target as HTMLInputElement).select()"
        />
        <span class="font-semibold">:</span>
        <UInput
            ref="minuteInput"
            :model-value="minuteText"
            :size="props.size"
            :disabled="props.disabled"
            inputmode="numeric"
            maxlength="2"
            placeholder="MM"
            aria-label="Minute"
            class="w-16"
            :ui="{ base: 'text-center tabular-nums' }"
            @update:model-value="onMinute"
            @blur="onMinuteBlur"
            @keydown="onKey"
            @focus="(e: FocusEvent) => (e.target as HTMLInputElement).select()"
        />
        <UFieldGroup v-if="hour12" :size="props.size">
            <UButton
                v-for="m in ['AM', 'PM'] as const"
                :key="m"
                :label="m"
                :disabled="props.disabled"
                :color="meridiem === m ? 'primary' : 'neutral'"
                :variant="meridiem === m ? 'solid' : 'outline'"
                @click="pick(m)"
            />
        </UFieldGroup>
    </div>
</template>
