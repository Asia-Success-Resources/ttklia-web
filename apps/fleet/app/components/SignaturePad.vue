<script setup lang="ts">
// Sign with a finger, pen or mouse. The model is a PNG data URL, null while empty (then the printed form is signed).
const model = defineModel<string | null>({ default: null })
const canvas = ref<HTMLCanvasElement | null>(null)
let drawing = false

function ctx() {
    const c = canvas.value!.getContext('2d')!
    c.lineWidth = 2.5
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = '#111'
    return c
}
function point(e: PointerEvent): [number, number] {
    const el = canvas.value!
    const box = el.getBoundingClientRect()
    return [((e.clientX - box.left) / box.width) * el.width, ((e.clientY - box.top) / box.height) * el.height]
}
function start(e: PointerEvent) {
    canvas.value!.setPointerCapture(e.pointerId)
    drawing = true
    const c = ctx()
    c.beginPath()
    c.moveTo(...point(e))
}
function move(e: PointerEvent) {
    if (!drawing) return
    const c = canvas.value!.getContext('2d')!
    c.lineTo(...point(e))
    c.stroke()
}
function end() {
    if (!drawing) return
    drawing = false
    model.value = canvas.value!.toDataURL('image/png')
}
function clear() {
    canvas.value!.getContext('2d')!.clearRect(0, 0, canvas.value!.width, canvas.value!.height)
    model.value = null
}
onMounted(() => {
    if (!model.value) return
    const img = new Image()
    img.onload = () => canvas.value?.getContext('2d')?.drawImage(img, 0, 0)
    img.src = model.value
})
</script>

<template>
    <!-- click.prevent: inside a <label> (OpsFormField) the click after signing would press Clear -->
    <div class="relative" @click.prevent>
        <canvas
            ref="canvas" width="480" height="140" class="h-28 w-full touch-none rounded-md border border-(--ops-border) bg-white"
            @pointerdown.prevent="start" @pointermove="move" @pointerup="end" @pointercancel="end"
        />
        <UButton v-if="model" type="button" label="Clear" size="xs" color="neutral" variant="ghost" class="absolute right-1 top-1 text-gray-600" @click.prevent="clear" />
    </div>
</template>
