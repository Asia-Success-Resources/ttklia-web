import type { Directive } from 'vue'

/**
 * v-popover-fit="{ top, anchor }" keeps a teleported `fixed` popover inside the window. `top` is where it would open
 * (the cell's bottom + gap), `anchor` the cell's top. It opens below the cell; when the list does not fit there it opens
 * above (sets `data-above`, so a caret can flip with `group-data-[above]:`); when it fits on neither side it takes the
 * side with more room and scrolls inside. The element that scrolls is the child marked `data-popover-scroll`, else the
 * popover itself. It also keeps a `-translate-x-1/2` popover from running off the left or right edge.
 */
interface Fit {
    top: number
    anchor: number
}

const GAP = 8
const MARGIN = 8

function fit(el: HTMLElement, value: Fit | undefined) {
    if (!value) return
    const scroller = el.querySelector<HTMLElement>('[data-popover-scroll]') ?? el
    scroller.style.maxHeight = ''
    if (scroller === el) el.style.overflowY = ''
    delete el.dataset.above

    const vw = window.innerWidth
    const vh = window.innerHeight
    const half = el.offsetWidth / 2
    const left = parseFloat(el.style.left)
    if (!Number.isNaN(left)) el.style.left = `${Math.min(Math.max(left, half + MARGIN), vw - half - MARGIN)}px`

    const height = el.offsetHeight
    const below = vh - value.top - MARGIN
    el.style.top = `${value.top}px`
    if (height <= below) return

    const above = value.anchor - GAP - MARGIN
    let room = below // stays below, scrolling
    if (height <= above || above > below) {
        room = Math.min(height, above)
        el.dataset.above = ''
        el.style.top = `${value.anchor - GAP - room}px`
    }
    if (room < height) {
        // Cap the scrolling part so the whole popover is `room` tall.
        scroller.style.maxHeight = `${Math.max(scroller.offsetHeight - (height - room), 64)}px`
        scroller.style.overflowY = 'auto'
    }
}

const popoverFit: Directive<HTMLElement, Fit | undefined> = {
    mounted: (el, binding) => fit(el, binding.value),
    updated: (el, binding) => {
        // Re-place only when the popover moves to another cell: an edit inside it (typing a value) must not move it.
        if (binding.value?.top !== binding.oldValue?.top || binding.value?.anchor !== binding.oldValue?.anchor) fit(el, binding.value)
    },
}

export default defineNuxtPlugin((nuxtApp) => {
    nuxtApp.vueApp.directive('popover-fit', popoverFit)
})
