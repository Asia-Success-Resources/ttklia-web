<script setup lang="ts">
// The five drawings of the vehicle on the collection and return reports, as on paper: an MPV for
// limos, a high-roof van for vans (`form`).
// With `edit`, a click marks damage (✕, or on a van the chosen `kind`) and a click on a mark takes it off. `before` shows the marks made at collection,
// in grey, so the return only adds what is new. Marks are in percent of each drawing.
const marks = defineModel<HandoverMark[]>({ default: () => [] })
const props = defineProps<{ edit?: boolean; before?: HandoverMark[]; form?: HandoverForm; kind?: MarkKind }>()
const van = computed(() => props.form === 'van')

interface View { view: HandoverView; x: number; y: number; w: number; h: number; labelY: number }
const LIMO_VIEWS: View[] = [
    { view: 'left', x: 10, y: 14, w: 280, h: 110, labelY: 138 },
    { view: 'right', x: 310, y: 14, w: 280, h: 110, labelY: 138 },
    { view: 'top', x: 10, y: 150, w: 290, h: 124, labelY: 286 },
    { view: 'front', x: 325, y: 150, w: 124, h: 124, labelY: 286 },
    { view: 'rear', x: 466, y: 150, w: 124, h: 124, labelY: 286 },
]
const VAN_VIEWS: View[] = [
    { view: 'right', x: 10, y: 8, w: 288, h: 138, labelY: 156 },
    { view: 'front', x: 322, y: 8, w: 124, h: 138, labelY: 156 },
    { view: 'left', x: 10, y: 166, w: 288, h: 138, labelY: 314 },
    { view: 'rear', x: 322, y: 166, w: 124, h: 138, labelY: 314 },
    { view: 'top', x: 474, y: 8, w: 112, h: 290, labelY: 314 },
]
const views = computed(() => (van.value ? VAN_VIEWS : LIMO_VIEWS))
const height = computed(() => (van.value ? 320 : 292))
function add(e: MouseEvent, view: HandoverView) {
    if (!props.edit) return
    const box = (e.currentTarget as SVGGraphicsElement).getBoundingClientRect()
    const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10
    marks.value = [...marks.value, { ...(van.value ? { kind: props.kind ?? 'scratch', note: null } : {}), view, x: round(((e.clientX - box.left) / box.width) * 100), y: round(((e.clientY - box.top) / box.height) * 100) }]
}
const remove = (i: number) => props.edit && (marks.value = marks.value.filter((_, n) => n !== i))
const place = (m: HandoverMark) => {
    const v = views.value.find((o) => o.view === m.view)!
    return { x: v.x + (m.x / 100) * v.w, y: v.y + (m.y / 100) * v.h }
}
const at = (m: HandoverMark) => `translate(${place(m).x} ${place(m).y})`
/** The note is written towards the middle, so it stays on the drawing. */
const noteSide = (m: HandoverMark) => (place(m).x > 300 ? { x: -9, 'text-anchor': 'end' as const } : { x: 9, 'text-anchor': 'start' as const })
</script>

<template>
    <svg :viewBox="`0 0 600 ${height}`" class="w-full bg-white text-black" role="img" aria-label="Vehicle drawings with damage marks">
        <defs>
            <g id="handover-side" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
                <path d="M6 82 L8 62 Q30 50 62 46 L100 14 Q108 8 122 8 L250 8 Q264 9 268 22 L274 60 L274 84 Q272 90 264 90 L250 90 A24 24 0 0 0 202 90 L92 90 A24 24 0 0 0 44 90 L14 90 Q7 90 6 82 Z" />
                <circle cx="68" cy="90" r="18" /><circle cx="68" cy="90" r="9" /><circle cx="226" cy="90" r="18" /><circle cx="226" cy="90" r="9" />
                <path d="M74 46 L106 18 L130 18 L130 46 Z M137 18 L190 18 L190 46 L137 46 Z M197 18 L250 18 L258 46 L197 46 Z" />
                <path d="M133 16 L133 88 M193 16 L193 66 M62 46 L272 50 M120 56 h9 M140 56 h9 M8 66 l14 -5 l2 8 l-15 3 Z M272 54 h-7 v14 h8" />
            </g>
        </defs>
        <rect x="1" y="1" width="598" :height="height - 2" fill="none" stroke="currentColor" stroke-width="1" />
        <g v-if="van" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
            <g id="handover-van-side" transform="translate(10 8) scale(0.4)" stroke-width="3.2">
                <path d="M22 4 L300 14 Q400 22 440 34 Q466 44 486 66 L596 186 Q660 206 688 244 L700 262 L716 268 L714 306 L660 310 A56 56 0 0 0 554 300 L188 294 A58 58 0 0 0 72 288 L10 282 Q0 280 0 262 L8 250 L10 120 Z" />
                <path d="M20 38 L300 50 Q420 54 450 62 L486 66 M10 244 L70 250 M190 262 L540 274 M30 162 L440 180 L580 196" />
                <path d="M36 92 L172 96 Q184 96 184 108 L182 160 L62 156 Q46 156 42 140 Z M202 98 H250 Q254 98 254 104 V166 H202 Q198 166 198 160 V104 Q198 98 202 98 Z M274 100 L418 108 Q428 109 428 118 L424 180 L278 170 Q270 170 270 160 V108 Q270 100 274 100 Z M452 110 Q500 104 520 120 L574 184 L560 192 L472 182 Q454 180 454 164 Z" />
                <path d="M190 90 V288 M260 60 V292 M260 60 L436 74 V180 L446 296 M438 74 L450 110 M578 190 V250 M408 210 h16 v20 h-16 Z M458 212 h16 v20 h-16 Z M548 156 h12 v28 h-14 Z M600 188 L640 202 M650 262 L712 262 M656 280 H714 M668 214 L696 256 L684 252 Z M12 200 h10 v44 h-10 Z" />
                <circle cx="130" cy="286" r="50" /><circle cx="130" cy="286" r="28" /><circle cx="130" cy="286" r="8" />
                <circle cx="607" cy="302" r="46" /><circle cx="607" cy="302" r="26" /><circle cx="607" cy="302" r="8" />
            </g>
            <use href="#handover-van-side" transform="translate(308 158) scale(-1 1)" />
            <g transform="translate(322 8) scale(0.4)" stroke-width="3.2">
                <path d="M68 6 H266 L280 90 L288 210 L286 300 H32 L30 210 L38 90 Z M66 34 H268 M62 80 H274 M56 90 H278 L284 158 H48 Z M146 84 H210 V92 H146 Z" />
                <path d="M46 170 H286 M66 212 H268 L262 240 H72 Z M70 222 H266 M71 231 H264 M32 202 L62 212 L70 238 L36 236 Z M286 202 L274 212 L264 238 L284 236 Z M34 246 H286 M78 258 H254 V286 H84 Z M82 270 H254 M40 260 h22 l4 24 h-20 Z M280 260 h-16 l-2 24 h14 Z" />
                <path d="M36 300 V342 H64 V300 M256 300 V342 H282 V300 M36 140 H28 V134 H8 Q0 134 2 146 L4 168 Q6 174 14 174 H28 V146 M284 140 H288 V134 H302 Q310 134 308 146 L306 168 Q304 174 298 174 H288 V146" />
            </g>
            <g transform="translate(322 166) scale(0.4)" stroke-width="3.2">
                <path d="M62 4 H258 L272 90 L282 200 L280 296 H34 L32 200 L42 90 Z M58 38 H264 M66 50 H256 V76 H62 Z M172 50 V270" />
                <path d="M78 88 H158 Q164 88 164 96 V168 Q164 176 156 176 H74 Q66 176 66 168 L70 96 Q70 88 78 88 Z M190 88 H246 Q254 88 254 96 L256 168 Q256 176 248 176 H188 Q180 176 180 168 V96 Q180 88 190 88 Z" />
                <path d="M66 206 H160 V240 H66 Z M184 200 h14 v26 h-14 Z M34 252 H282 M34 272 H282 M38 194 h12 v52 h-12 Z M278 194 h-12 v52 h12 Z M70 282 h22 v8 h-22 Z M234 282 h22 v8 h-22 Z" />
                <path d="M38 296 V340 H68 V296 M250 296 V340 H276 V296 M40 140 H30 V128 H12 Q4 128 6 140 L8 162 Q10 168 16 168 H30 V146 M276 140 H284 V128 H298 Q306 128 304 140 L302 162 Q300 168 294 168 H284 V146" />
            </g>
            <g transform="translate(474 8) scale(0.415)" stroke-width="3">
                <path d="M24 150 Q24 60 44 34 Q76 4 135 4 Q194 4 226 34 Q246 60 246 150 L244 690 Q136 700 26 690 Z M42 60 Q60 22 135 20 Q210 22 228 60 M40 108 Q135 72 230 108 L218 182 H52 Z M42 60 L40 108 M228 60 L230 108" />
                <path d="M38 186 V672 H232 V186 M24 144 L2 150 V160 H24 M246 144 L268 150 V160 H246 M24 454 H4 V628 H24 M246 454 H264 V628 H246" />
                <circle cx="188" cy="192" r="13" /><path d="M175 192 h26" />
                <path d="M50 204 H140 V262 H50 Z M50 262 V280 H140 V262 M162 204 H212 V262 H162 Z M162 262 V280 H212 V262" />
                <path d="M46 304 H226 V360 H46 Z M91 304 V360 M136 304 V360 M181 304 V360 M46 360 V378 H226 V360" />
                <path d="M84 400 H226 V456 H84 Z M131 400 V456 M178 400 V456 M84 456 V474 H226 V456" />
                <path d="M42 498 H82 V554 H42 Z M42 554 V572 H82 V554 M136 498 H226 V554 H136 Z M181 498 V554 M136 554 V572 H226 V554" />
                <path d="M46 594 H226 V650 H46 Z M91 594 V650 M136 594 V650 M181 594 V650 M46 650 V666 H226 V650" />
            </g>
        </g>
        <template v-else>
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
        </template>
        <text v-for="v in views" :key="v.view" :x="v.x + v.w / 2" :y="v.labelY" text-anchor="middle" font-size="9" fill="#666">{{ VIEW_LABELS[v.view] }}</text>
        <rect
            v-for="v in views" :key="`hit-${v.view}`" :x="v.x" :y="v.y" :width="v.w" :height="v.h" fill="transparent"
            :class="props.edit ? 'cursor-crosshair' : ''" @click="add($event, v.view)"
        />
        <g v-for="(m, i) in props.before ?? []" :key="`b${i}`" :transform="at(m)" stroke="#9ca3af" stroke-width="2.4" fill="none" pointer-events="none">
            <path :d="markKind(m).path" :fill="markKind(m).solid ? '#9ca3af' : 'none'" />
            <text v-if="m.note" v-bind="noteSide(m)" y="3" font-size="10" font-weight="600" fill="#6b7280" stroke="white" stroke-width="3" paint-order="stroke">{{ m.note }}</text>
        </g>
        <g v-for="(m, i) in marks" :key="i" :transform="at(m)" stroke="#1d4ed8" stroke-width="2.4" fill="none" :class="props.edit ? 'cursor-pointer' : ''" @click.stop="remove(i)">
            <circle r="9" fill="transparent" stroke="none" /><path :d="markKind(m).path" :fill="markKind(m).solid ? '#1d4ed8' : 'none'" />
            <text v-if="m.note" v-bind="noteSide(m)" y="3" font-size="10" font-weight="600" fill="#1d4ed8" stroke="white" stroke-width="3" paint-order="stroke" pointer-events="none">{{ m.note }}</text>
        </g>
    </svg>
</template>
