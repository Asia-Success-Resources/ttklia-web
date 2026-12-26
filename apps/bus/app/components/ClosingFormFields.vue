<script setup lang="ts">
import type { ClosingForm } from '~/composables/useClosingForm'

// The two columns of the paper FORM CLOSING BUS: A is filled by the system, B from the two slips.
const props = defineProps<{ form: ClosingForm }>()
const f = toRef(props, 'form')
const box = 'mt-1 rounded-md border border-default bg-elevated px-3 py-2 text-base font-semibold text-highlighted'
</script>

<template>
    <div class="rounded-xl border border-default p-4">
        <h4 class="mb-4 text-center text-base font-semibold text-highlighted">Form Closing Bus (RM)</h4>
        <div class="grid grid-cols-2 gap-x-6 gap-y-4">
            <div class="text-center font-bold text-highlighted">A</div>
            <div class="text-center font-bold text-highlighted">B</div>
            <div><p class="text-sm font-medium">Sales Credit Card System</p><p :class="box">{{ formatSen(f.cardSystem) }}</p></div>
            <UFormField label="Sales Credit Card By Settlement" required>
                <UInput v-model.number="f.card" type="number" step="0.01" min="0" size="lg" class="w-full" />
            </UFormField>
            <div><p class="text-sm font-medium">Sales E-Wallet by System</p><p :class="box">{{ formatSen(f.ewalletSystem) }}</p></div>
            <UFormField label="Sales E-Wallet by Merchant" required>
                <UInput v-model.number="f.ewallet" type="number" step="0.01" min="0" size="lg" class="w-full" />
            </UFormField>
            <div><p class="text-sm font-medium">Total</p><p :class="box">{{ formatSen(f.totalA) }}</p></div>
            <div><p class="text-sm font-medium">Total</p><p :class="box">{{ f.totalB === null ? '—' : formatSen(f.totalB) }}</p></div>
            <div>
                <p class="text-sm font-medium">Total A - B</p>
                <p :class="[box, f.difference ? '!text-error' : '']">{{ f.difference === null ? '—' : formatSen(f.difference) }}</p>
            </div>
        </div>
        <UFormField v-if="f.difference" class="mt-4" label="Reason for the difference" required help="For example: operator, trip date and time, seats, and what happened.">
            <UTextarea v-model="f.note" :rows="3" :maxlength="255" class="w-full" />
        </UFormField>
    </div>
</template>
