<script setup lang="ts">
// Limo imports on one page (user, 29 Dec 2026), a card for each file format. A format's reader, API and wording live in
// its own component, so a change to one does not touch the other.
useHead({ title: 'Import limo bookings' })
</script>

<template>
    <div>
        <OpsBreadcrumb title="Import limo bookings" />
        <LimoImportSheet />
        <LimoImportV1 class="mt-6" />
    </div>
</template>
