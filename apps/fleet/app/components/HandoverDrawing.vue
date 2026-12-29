<script setup lang="ts">
// The five drawings of the vehicle on the collection and return reports, one MPV outline for van and limo as on paper.
// With `edit`, a click marks damage (✕) and a click on a mark takes it off. `before` shows the marks made at collection,
// in grey, so the return only adds what is new. Marks are in percent of each drawing.
const marks = defineModel<HandoverMark[]>({ default: () => [] })
const props = defineProps<{ edit?: boolean; before?: HandoverMark[] }>()

const VIEWS: { view: HandoverView; label: string; x: number; y: number; w: number; h: number }[] = [
    { view: 'left', label: 'Left side', x: 10, y: 14, w: 280, h: 110 },
    { view: 'right', label: 'Right side', x: 310, y: 14, w: 280, h: 110 },
    { view: 'top', label: 'Top', x: 10, y: 150, w: 290, h: 124 },
    { view: 'front', label: 'Front', x: 325, y: 150, w: 124, h: 124 },
    { view: 'rear', label: 'Rear', x: 466, y: 150, w: 124, h: 124 },
]
function add(e: MouseEvent, view: HandoverView) {
    if (!props.edit) return
    const box = (e.currentTarget as SVGGraphicsElement).getBoundingClientRect()
    const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10
    marks.value = [...marks.value, { view, x: round(((e.clientX - box.left) / box.width) * 100), y: round(((e.clientY - box.top) / box.height) * 100) }]
}
const remove = (i: number) => props.edit && (marks.value = marks.value.filter((_, n) => n !== i))
const at = (m: HandoverMark) => {
    const v = VIEWS.find((o) => o.view === m.view)!
    return `translate(${v.x + (m.x / 100) * v.w} ${v.y + (m.y / 100) * v.h})`
}
</script>

<template>
    <svg viewBox="0 0 600 292" class="w-full bg-white text-black" role="img" aria-label="Vehicle drawings with damage marks">
        <defs>
            <g id="handover-side" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
                <path d="M6 82 L8 62 Q30 50 62 46 L100 14 Q108 8 122 8 L250 8 Q264 9 268 22 L274 60 L274 84 Q272 90 264 90 L250 90 A24 24 0 0 0 202 90 L92 90 A24 24 0 0 0 44 90 L14 90 Q7 90 6 82 Z" />
                <circle cx="68" cy="90" r="18" /><circle cx="68" cy="90" r="9" /><circle cx="226" cy="90" r="18" /><circle cx="226" cy="90" r="9" />
                <path d="M74 46 L106 18 L130 18 L130 46 Z M137 18 L190 18 L190 46 L137 46 Z M197 18 L250 18 L258 46 L197 46 Z" />
                <path d="M133 16 L133 88 M193 16 L193 66 M62 46 L272 50 M120 56 h9 M140 56 h9 M8 66 l14 -5 l2 8 l-15 3 Z M272 54 h-7 v14 h8" />
            </g>
        </defs>
        <rect x="1" y="1" width="598" height="290" fill="none" stroke="currentColor" stroke-width="1" />
        <use href="#handover-side" x="10" y="14" />
        <use href="#handover-side" transform="translate(590 14) scale(-1 1)" />
        <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
            <g transform="translate(10 150)">
                <path d="M26 8 Q6 14 4 62 Q6 110 26 116 L268 114 Q284 112 286 96 L286 28 Q284 12 268 10 Z" />
                <path d="M74 14 Q58 62 74 110 L104 98 Q94 62 104 26 Z M104 26 L262 22 L262 102 L104 98 M270 26 V98 M84 8 l-6 -7 h10 l5 7 M84 116 l-6 7 h10 l5 -7" />
                <path d="M112 17 L176 16 M184 16 L256 15 M112 107 L176 108 M184 108 L256 109" />
            </g>
            <g transform="translate(325 150)">
                <path d="M22 8 Q62 0 102 8 L112 52 L114 100 L10 100 L12 52 Z M28 14 Q62 8 96 14 L103 48 L21 48 Z" />
                <path d="M36 60 H88 V74 H36 Z M36 65 H88 M36 70 H88 M14 60 L32 62 L32 72 L13 70 Z M110 60 L92 62 L92 72 L111 70 Z M46 82 H78 V91 H46 Z M12 78 H112 M12 46 l-11 -3 v11 l11 2 M112 46 l11 -3 v11 l-11 2" />
                <path d="M14 100 V118 H30 V100 M94 100 V118 H110 V100" />
            </g>
            <g transform="translate(466 150)">
                <path d="M22 8 Q62 0 102 8 L112 52 L114 100 L10 100 L12 52 Z M28 14 Q62 8 96 14 L101 44 L23 44 Z" />
                <path d="M14 52 L26 52 L28 76 L12 76 Z M110 52 L98 52 L96 76 L112 76 Z M44 58 H80 V70 H44 Z M12 82 H112 M30 90 H94 M12 46 l-11 -3 v11 l11 2 M112 46 l11 -3 v11 l-11 2" />
                <path d="M14 100 V118 H30 V100 M94 100 V118 H110 V100" />
            </g>
        </g>
        <text v-for="v in VIEWS" :key="v.view" :x="v.x + v.w / 2" :y="v.view === 'left' || v.view === 'right' ? 138 : 286" text-anchor="middle" font-size="9" fill="#666">{{ v.label }}</text>
        <rect
            v-for="v in VIEWS" :key="`hit-${v.view}`" :x="v.x" :y="v.y" :width="v.w" :height="v.h" fill="transparent"
            :class="props.edit ? 'cursor-crosshair' : ''" @click="add($event, v.view)"
        />
        <g v-for="(m, i) in props.before ?? []" :key="`b${i}`" :transform="at(m)" stroke="#9ca3af" stroke-width="2.4" pointer-events="none"><path d="M-5 -5 L5 5 M5 -5 L-5 5" /></g>
        <g v-for="(m, i) in marks" :key="i" :transform="at(m)" stroke="#1d4ed8" stroke-width="2.4" :class="props.edit ? 'cursor-pointer' : ''" @click.stop="remove(i)">
            <circle r="9" fill="transparent" stroke="none" /><path d="M-5 -5 L5 5 M5 -5 L-5 5" />
        </g>
    </svg>
</template>
