<script setup lang="ts">
// Drop-off Only (user, 17/12/2026: "Every entry bus will be deducted RM10 regardless trips existed or not. Exception
// only when bus operator declare for drop off only"): the operator declares a bus that only comes in to drop off; its
// entry that day is not charged (DropOffDeclarations, bus-common). Permission: operator.drop_offs.read / write.
useHead({ title: 'Drop-off Only' })
const { can } = useMe()
</script>

<template>
    <DropOffDeclarations scope="operator" :can-write="can('operator.drop_offs.write')" />
</template>
