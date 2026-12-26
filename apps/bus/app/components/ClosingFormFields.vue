<script setup lang="ts">
import type { ClosingForm } from '~/composables/useClosingForm'

// The paper FORM CLOSING BUS, column B only: the cashier keys in the two slips and does not see the system's figures.
const props = defineProps<{ form: ClosingForm }>()
const f = toRef(props, 'form')
</script>

<template>
    <div class="rounded-xl border border-default p-4">
        <h4 class="mb-4 text-center text-base font-semibold text-highlighted">Form Closing Bus (RM)</h4>
        <div class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <UFormField label="Sales Credit Card By Settlement" required>
                <UInput v-model.number="f.card" type="number" step="0.01" min="0" size="lg" class="w-full" />
            </UFormField>
            <UFormField label="Sales E-Wallet by Merchant" required>
                <UInput v-model.number="f.ewallet" type="number" step="0.01" min="0" size="lg" class="w-full" />
            </UFormField>
        </div>
        <UFormField v-if="f.needsReason" class="mt-4" label="Reason for the difference" required help="For example: operator, trip date and time, seats, and what happened.">
            <UTextarea v-model="f.note" :rows="3" :maxlength="255" class="w-full" />
        </UFormField>
    </div>
</template>
