<script setup lang="ts">
// Bus Entry Logs (ttklia-v2 admin/bus/bus-entry-logs): the gate's log in v2's columns. Bus → Bus Entries shows the same list (v2's
// backend.ttklia.com/admin/bus/lalaport-bus/bus-entry-logs). Permission: bus.buses_entries.read.
useHead({ title: 'Bus Entry Logs' })
</script>

<template>
    <BusEntryLogList />
</template>
