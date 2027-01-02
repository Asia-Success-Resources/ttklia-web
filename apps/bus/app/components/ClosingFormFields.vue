<script setup lang="ts">
// The paper FORM CLOSING BUS, column B only: the cashier keys in the two slips and does not see the system's figures.
// Sits under Closing Cash in the End Session and Fix Closing Amount boxes.
const props = defineProps<{ form: { card: number | null; ewallet: number | null } }>()
const f = toRef(props, 'form')
</script>

<template>
    <div class="space-y-4">
        <UFormField label="Sales Credit Card By Settlement (RM)" required>
            <UInput v-model.number="f.card" type="number" step="0.01" min="0" size="lg" class="w-full" />
        </UFormField>
        <UFormField label="Sales E-Wallet by Merchant (RM)" required>
            <UInput v-model.number="f.ewallet" type="number" step="0.01" min="0" size="lg" class="w-full" />
        </UFormField>
    </div>
</template>
