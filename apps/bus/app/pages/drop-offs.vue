<script setup lang="ts">
// Drop-off Declaration (user, 17/12/2026): buses an operator declared for drop-off; the first entry that day pays RM10, the second is free.
// Terminal staff see and manage every operator's declarations here (DropOffDeclarations, bus-common).
// Permission: bus.manual_entries.read / write.
useHead({ title: 'Drop-off Declaration' })
const { can } = useMe()
</script>

<template>
    <DropOffDeclarations scope="staff" :can-write="can('bus.manual_entries.write')" />
</template>
