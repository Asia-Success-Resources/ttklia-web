<script setup lang="ts">
// The preview of an APAD document an operator uploaded, with the terminal's route highlighted on its page (user, 2 Jan
// 2027). Operator portal (Permits) and bus app (Operator Permits). `preview`: a link per page, valid 30 minutes.
export interface PermitDoc {
    type: 'permit' | 'operator_licence'; number: string | null; expires_on: string | null; file_name: string | null; file_url: string | null
    preview: string[]; highlights: { page: number; text: string; boxes: [number, number, number, number][] }[]
}
const props = defineProps<{ doc: PermitDoc | null }>()
const open = defineModel<boolean>('open', { default: false })

const failed = ref(false)
watch(() => props.doc, () => { failed.value = false })
const first = computed(() => props.doc?.highlights[0]?.page ?? null)
const boxes = (page: number) => (props.doc?.highlights ?? []).filter((h) => h.page === page).flatMap((h) => h.boxes)
// A little wider than the letters.
const place = ([x, y, w, h]: [number, number, number, number]) => ({ left: `${(x - 0.005) * 100}%`, top: `${(y - h * 0.25) * 100}%`, width: `${(w + 0.01) * 100}%`, height: `${h * 150}%` })

// Go to the highlighted route once every page above it has its height.
const loaded = ref(0)
watch([() => props.doc, open], () => { loaded.value = 0 })
const list = useTemplateRef<HTMLElement>('list')
function onLoad(page: number) {
    if (first.value === null || page > first.value) return
    if (++loaded.value === first.value) nextTick(() => list.value?.querySelector('[data-route]')?.scrollIntoView({ block: 'center' }))
}
</script>

<template>
    <UModal v-model:open="open" :title="doc?.type === 'permit' ? 'Route permit' : 'Operator licence'" :description="doc?.file_name ?? undefined" :ui="{ content: 'sm:max-w-4xl' }">
        <template #body>
            <div v-if="doc" class="space-y-4">
                <div v-if="doc.highlights.length" class="rounded-md bg-warning/10 p-3 text-sm">
                    <p class="font-medium text-highlighted">Route found on this permit</p>
                    <p v-for="(h, i) in doc.highlights" :key="i" class="text-toned">{{ h.text }} <span class="text-muted">(page {{ h.page }})</span></p>
                </div>
                <p v-if="doc.type === 'operator_licence' && doc.expires_on" class="text-sm text-toned">Licence ends on <span class="font-medium text-highlighted">{{ formatDate(doc.expires_on) }}</span></p>
                <UAlert v-if="failed" color="warning" variant="soft" icon="i-bx-alert-circle" title="A page could not be shown. Reload this page and open the preview again." />
                <p v-if="!doc.preview.length" class="text-sm text-muted">This file cannot be previewed here. Open the original file.</p>
                <div ref="list" class="space-y-3">
                    <div v-for="(src, i) in doc.preview" :key="src" class="relative overflow-hidden rounded-md border border-default bg-white">
                        <img :src="src" :alt="`Page ${i + 1}`" class="min-h-40 w-full" @load="onLoad(i + 1)" @error="failed = true">
                        <span v-for="(b, j) in boxes(i + 1)" :key="j" data-route class="pointer-events-none absolute rounded-sm bg-yellow-300/50 mix-blend-multiply" :style="place(b)" />
                    </div>
                </div>
            </div>
        </template>
        <template #footer>
            <div class="flex w-full justify-end gap-2">
                <UButton v-if="doc?.file_url" :to="doc.file_url" target="_blank" label="Open original file" icon="i-bx-arrow-out-up-right-square" color="neutral" variant="outline" />
                <UButton label="Close" color="neutral" variant="ghost" @click="open = false" />
            </div>
        </template>
    </UModal>
</template>
