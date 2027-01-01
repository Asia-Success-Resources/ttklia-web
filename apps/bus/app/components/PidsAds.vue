<script setup lang="ts">
// The ads beside the board on a display of the type "With ads" (user, 31 Dec 2026): one after another, an image for its
// seconds, a video to its end. Videos are muted, so they never talk over a bus's final call. A file that fails is skipped.
// An ad fills its whole area (user, 1 Jan 2027: no borders), so one of another shape loses its edges: 480 x 1080 fits exactly.
export interface PidsAd { id: number; type: string; url: string | null; duration_s: number }
const props = defineProps<{ ads: PidsAd[] }>()

const index = ref(0)
const round = ref(0) // changes with every step, so a single video starts again
const ad = computed(() => props.ads[index.value % props.ads.length] ?? null)
let timer: ReturnType<typeof setTimeout> | undefined

function next() {
    index.value = (index.value + 1) % Math.max(props.ads.length, 1)
    round.value++
}
watch([() => ad.value?.url, round], () => {
    clearTimeout(timer)
    // A video moves on when it ends; the long limit is for one that stalls.
    if (ad.value) timer = setTimeout(next, ad.value.type === 'video' ? 180_000 : Math.max(ad.value.duration_s, 3) * 1000)
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(timer))
/** Not at once: with every file failing, that would ask for them without a pause. */
function failed() {
    clearTimeout(timer)
    timer = setTimeout(next, 3000)
}
</script>

<template>
    <aside class="relative overflow-hidden bg-black">
        <Transition name="pids-fade">
            <video
                v-if="ad?.type === 'video'"
                :key="`v${ad.id}-${round}`"
                :src="ad.url ?? ''"
                class="absolute inset-0 size-full object-cover"
                autoplay
                muted
                playsinline
                @ended="next"
                @error="failed"
            />
            <img v-else-if="ad" :key="`i${ad.id}`" :src="ad.url ?? ''" alt="" class="absolute inset-0 size-full object-cover" @error="failed">
        </Transition>
    </aside>
</template>
