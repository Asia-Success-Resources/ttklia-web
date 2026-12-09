<script setup lang="ts">
// Bookings: Genting van seat bookings, each with its booking ID from the start, waiting at their pickup point until put
// on a trip with a driver (user, 9 Dec 2026). Table `fleet_bookings` (service van_seat). Permission: fleet.van_seats.read
// or fleet.van_trips.read.
useHead({ title: 'Van bookings' })
</script>

<template>
    <VanBookingBoard />
</template>
