// Imported, not looked up by name: Nuxt does not resolve component names in a plain .ts file, and the menu stayed empty.
import { UButton, UDropdownMenu } from '#components'
import type { DropdownMenuItem, TableColumn } from '@nuxt/ui'

/**
 * A last column with a ⋯ menu of what can be done to the row (approve, edit, revoke…). `items(row)` returns the
 * menu for that row; an empty list shows no button, so a row with nothing to do stays clean.
 */
export function actionsColumn<T>(items: (row: T) => DropdownMenuItem[]): TableColumn<T> {
    return {
        id: 'actions',
        header: '',
        meta: { class: { td: 'w-12 text-right' } },
        cell: ({ row }) => {
            const menu = items(row.original)
            if (!menu.length) return null
            return h(UDropdownMenu, { items: menu, content: { align: 'end' } }, () =>
                h(UButton, { icon: 'i-bx-dots-horizontal-rounded', color: 'neutral', variant: 'ghost', 'aria-label': 'Actions' }),
            )
        },
    }
}
