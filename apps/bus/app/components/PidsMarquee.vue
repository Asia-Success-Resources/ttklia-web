<script setup lang="ts">
// One line of text that scrolls when it is too long for its place, and stays centred when it fits, as v2's footer (user,
// 31 Dec 2026). Sizes are layout pixels, so the page's scaling does not matter.
const GAP = 48
const SPEED = 60 // pixels a second
defineProps<{ text: string }>()

const box = useTemplateRef<HTMLElement>('box')
const words = useTemplateRef<HTMLElement>('words')
const travel = ref(0)
let watcher: ResizeObserver | undefined

function measure() {
    if (!box.value || !words.value) return
    travel.value = words.value.offsetWidth > box.value.clientWidth ? words.value.offsetWidth + GAP : 0
}
onMounted(() => {
    watcher = new ResizeObserver(measure) // also when the font arrives or something appears beside it
    watcher.observe(box.value!)
    watcher.observe(words.value!)
})
onBeforeUnmount(() => watcher?.disconnect())
</script>

<template>
    <div ref="box" class="pids-marquee" :class="{ 'is-scrolling': travel }" :style="{ '--travel': `${-travel}px`, '--gap': `${GAP}px`, '--time': `${travel / SPEED}s` }">
        <span ref="words">{{ text }}</span>
        <span v-if="travel" aria-hidden="true">{{ text }}</span>
    </div>
</template>

<style>
.pids-marquee { display: flex; justify-content: center; overflow: hidden; white-space: nowrap; }
.pids-marquee > span { flex: none; }
.pids-marquee.is-scrolling { justify-content: flex-start; gap: var(--gap); }
.pids-marquee.is-scrolling > span { animation: pids-marquee var(--time) linear infinite; }
@keyframes pids-marquee { to { transform: translateX(var(--travel)); } }
</style>
