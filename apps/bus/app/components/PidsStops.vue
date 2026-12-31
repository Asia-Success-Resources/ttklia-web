<script setup lang="ts">
// Where a bus goes, on the display screens. A bus with several stops (a trip with child trips) shows them one at a time
// on the faces of a box that turns upwards (user, 31 Dec 2026). `turn` comes from the page, so all boxes turn together.
const props = defineProps<{ stops: string[]; turn: number }>()
const index = computed(() => props.turn % Math.max(props.stops.length, 1))
</script>

<template>
    <div v-if="stops.length < 2" class="pids-stop-single">{{ stops[0] ?? '' }}</div>
    <div v-else class="pids-cube">
        <Transition name="pids-cube">
            <div :key="index" class="pids-cube-face"><span>{{ stops[index] }}</span></div>
        </Transition>
    </div>
</template>

<style>
.pids-stop-single { overflow: hidden; text-align: center; line-height: 1.12; }
.pids-cube { --h: var(--cube-h, 72px); position: relative; width: 100%; height: var(--h); perspective: 700px; }
.pids-cube-face {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 0 10px;
    border: 1px solid #333; border-radius: 6px; background: linear-gradient(#202020, #0f0f0f); text-align: center; line-height: 1.12;
    backface-visibility: hidden; transform-origin: 50% 50% calc(var(--h) / -2);
}
.pids-cube-face > span { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.pids-cube-enter-active, .pids-cube-leave-active { transition: transform 0.7s cubic-bezier(0.45, 0, 0.3, 1), filter 0.7s linear; }
.pids-cube-enter-from { transform: rotateX(-90deg); filter: brightness(0.3); }
.pids-cube-leave-to { transform: rotateX(90deg); filter: brightness(0.3); }
</style>
