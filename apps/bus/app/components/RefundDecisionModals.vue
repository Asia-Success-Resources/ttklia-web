<script setup lang="ts">
// The popups of useRefundDecision(): confirm an approval, or give the reason for rejecting.
const props = defineProps<{ decision: ReturnType<typeof useRefundDecision> }>()
const d = props.decision
</script>

<template>
    <OpsFormModal v-model:open="d.approving.open" title="Approve Refund" :saving="d.approving.saving" :error="d.approving.error" submit-label="Approve Refund" @submit="d.submitApprove">
        <p class="col-span-full text-gray-600 dark:text-gray-300">
            Refund <span class="font-semibold text-gray-800 dark:text-white">{{ formatSen(d.approving.data.amount_sen) }}</span> to the customer?
            The system does not send the money back: refund the card at the payment provider, or hand back the cash.
        </p>
    </OpsFormModal>
    <OpsReasonModal :action="d.rejecting" />
</template>
