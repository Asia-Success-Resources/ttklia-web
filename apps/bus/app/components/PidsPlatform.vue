<script setup lang="ts">
// One bay on a platform screen, as v2's /platforms/{codes} (wide) and /vplatforms/{codes} (tall): the next bus there,
// its trip number, where it goes, when it leaves and its status (user, 31 Dec 2026). `half`: two bays share the screen.
defineProps<{
    platform: string
    /** The bay's colour at the terminal (utils/bayColour.ts). */
    colour: string | null
    row: { trip_no: string | null; operator: string | null; logo_url: string | null; estimated_at: string | null } | null
    stops: string[]
    turn: number
    time: string
    /** The scheduled time, struck through, when the bus is late. */
    oldTime: string
    statusClass: string
    labels: { platform: string; leaves: string; status: string; statusText: string; none: string }
    tall: boolean
    half: boolean
}>()
</script>

<template>
    <section class="pp" :class="{ 'pp-tall': tall, 'pp-half': half }">
        <div class="pp-head">
            <div v-if="tall" class="pp-name" :class="{ 'pp-bay': colour }" :style="{ backgroundColor: colour ?? undefined }">{{ labels.platform }} {{ platform }}</div>
            <div class="pp-logo-space">
                <div v-if="row?.logo_url" class="pp-logo"><img :src="row.logo_url" alt=""></div>
                <div v-else-if="row" class="pp-operator">{{ row.operator }}</div>
            </div>
            <div v-if="!tall" class="pp-number" :class="{ 'pp-bay': colour }" :style="{ backgroundColor: colour ?? undefined }">{{ platform }}</div>
        </div>
        <div class="pp-rule" />
        <div v-if="row" class="pp-body">
            <div class="pp-trip">{{ row.trip_no }}</div>
            <PidsStops :stops="stops" :turn="turn" class="pp-dest" />
            <div class="pp-leaves">
                <span>{{ labels.leaves }}</span>
                <span class="pp-time"><s v-if="oldTime">{{ oldTime }}</s> {{ time }}</span>
            </div>
            <div class="pp-status"><b>{{ labels.status }}:</b> <span :class="statusClass">{{ labels.statusText }}</span></div>
        </div>
        <div v-else class="pp-none">{{ labels.none }}</div>
    </section>
</template>

<style>
.pp { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; padding: 36px 48px; font-weight: 600; line-height: 1.1; }
.pp + .pp { border-left: 4px solid #666; }
.pp-head { display: flex; flex: none; align-items: center; gap: 40px; height: 270px; }
.pp-logo-space { display: flex; flex: 1; justify-content: center; min-width: 0; }
.pp-logo { display: flex; align-items: center; justify-content: center; width: 100%; max-width: 820px; height: 250px; padding: 16px 28px; border-radius: 14px; background: #fff; }
.pp-logo img { width: 100%; height: 100%; object-fit: contain; }
.pp-operator { overflow: hidden; font-size: 110px; text-overflow: ellipsis; white-space: nowrap; }
.pp-number { flex: none; min-width: 180px; font-size: 270px; font-weight: 800; line-height: 1; text-align: right; }
.pp-rule { flex: none; height: 3px; margin: 30px 0; background: #ddd; }
.pp-body { display: grid; flex: 1; grid-template: 'trip leaves' auto 'dest leaves' auto 'status status' auto / minmax(0, 1fr) auto; align-content: space-evenly; column-gap: 60px; }
.pp-trip { grid-area: trip; overflow: hidden; font-size: 116px; text-overflow: ellipsis; white-space: nowrap; }
.pp-dest { --cube-h: 170px; perspective-origin: 15% 50%; grid-area: dest; align-self: center; color: #bb86fc; font-size: 96px; }
.pp-dest.pids-stop-single, .pp-dest .pids-cube-face { justify-content: flex-start; text-align: left; }
.pp-leaves { display: flex; grid-area: leaves; flex-direction: column; justify-content: space-between; text-align: right; text-transform: uppercase; font-size: 116px; }
.pp-time { color: #ffc477; font-size: 104px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pp-time s { color: #888; font-size: 0.55em; }
.pp-status { grid-area: status; font-size: 96px; }
.pp-status > b { font-weight: inherit; text-transform: uppercase; }
.pp-status > span { display: inline-block; }
.pp-none { display: flex; flex: 1; align-items: center; justify-content: center; color: #b5b5b5; font-size: 64px; text-align: center; }

.pp-bay { padding: 0 32px; border-radius: 24px; text-align: center; }
.pp-tall .pp-bay { padding: 16px 30px; }

/* Two bays side by side: one column each */
.pp-half:not(.pp-tall) .pp-head { height: 200px; }
.pp-half:not(.pp-tall) .pp-logo { height: 180px; }
.pp-half:not(.pp-tall) .pp-number { min-width: 120px; font-size: 200px; }
.pp-half:not(.pp-tall) .pp-operator { font-size: 70px; }
.pp-half:not(.pp-tall) .pp-body { grid-template: 'trip' auto 'dest' auto 'leaves' auto 'status' auto / minmax(0, 1fr); }
.pp-half:not(.pp-tall) .pp-trip { font-size: 84px; }
.pp-half:not(.pp-tall) .pp-dest { --cube-h: 130px; font-size: 66px; }
.pp-half:not(.pp-tall) .pp-leaves { flex-flow: row wrap; align-items: baseline; justify-content: flex-start; gap: 0 28px; font-size: 72px; text-align: left; }
.pp-half:not(.pp-tall) .pp-time { font-size: 72px; }
.pp-half:not(.pp-tall) .pp-status { font-size: 66px; }

/* A portrait screen: bays under each other */
.pp-tall { padding: 28px 40px; }
.pp-tall + .pp-tall { border-top: 4px solid #ff2f34; border-left: 0; }
.pp-tall .pp-head { justify-content: space-between; height: 160px; }
.pp-tall .pp-name { flex: none; font-size: 92px; font-weight: 800; }
.pp-tall .pp-logo-space { justify-content: flex-end; }
.pp-tall .pp-logo { width: 340px; height: 140px; padding: 10px 16px; }
.pp-tall .pp-operator { font-size: 44px; }
.pp-tall .pp-rule { margin: 16px 0; }
.pp-tall .pp-body { grid-template: 'trip' auto 'dest' auto 'leaves' auto 'status' auto / minmax(0, 1fr); }
.pp-tall .pp-trip { font-size: 80px; }
.pp-tall .pp-dest { --cube-h: 110px; font-size: 68px; }
.pp-tall .pp-leaves { flex-direction: row; align-items: baseline; justify-content: flex-start; gap: 24px; font-size: 68px; text-align: left; }
.pp-tall .pp-time { font-size: 68px; }
.pp-tall .pp-status { font-size: 68px; }
.pp-tall:not(.pp-half) .pp-trip { font-size: 120px; }
.pp-tall:not(.pp-half) .pp-dest { --cube-h: 170px; font-size: 92px; }
.pp-tall:not(.pp-half) :is(.pp-leaves, .pp-time, .pp-status) { font-size: 88px; }
</style>
