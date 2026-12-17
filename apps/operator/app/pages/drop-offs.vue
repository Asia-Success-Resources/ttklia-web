<script setup lang="ts">
// Drop-off Declaration (user, 17/12/2026: "Every entry bus will be deducted RM10 regardless trips existed or not. Exception
// only when bus operator declare for drop off only"; then: charge the first entry, the second (pickup) free): the
// operator declares a bus coming in to drop off; it pays RM10 on its first entry that day and its second is free
// (DropOffDeclarations, bus-common). Permission: operator.drop_offs.read / write.
useHead({ title: 'Drop-off Declaration' })
const { can } = useMe()
</script>

<template>
    <DropOffDeclarations scope="operator" :can-write="can('operator.drop_offs.write')" />
</template>
