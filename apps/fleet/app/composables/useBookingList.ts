import type { ListColumn } from '~/utils/fleetReports'

/**
 * The filters of a ttklia-v2 booking report, over the rows already loaded: driver, plate and which columns to show
 * (none ticked = all, as v2).
 */
export function useBookingList<T extends { drivers: string[]; plates: string[] }>(rows: () => T[], columns: ListColumn<T>[]) {
    const driver = ref<string>()
    const plate = ref<string>()
    const picked = ref<string[]>(columns.map((c) => c.key))
    const names = (key: 'drivers' | 'plates') => [...new Set(rows().flatMap((r) => r[key]))].sort()
    const drivers = computed(() => names('drivers'))
    const plates = computed(() => names('plates'))
    // A driver or plate not in the new days would leave an empty list with nothing to show why.
    watch(drivers, (list) => { if (driver.value && !list.includes(driver.value)) driver.value = undefined })
    watch(plates, (list) => { if (plate.value && !list.includes(plate.value)) plate.value = undefined })
    return {
        driver, plate, picked, drivers, plates,
        columnItems: columns.map((c) => ({ label: c.label, value: c.key })),
        shown: computed(() => (picked.value.length ? columns.filter((c) => picked.value.includes(c.key)) : columns)),
        filtered: computed(() => rows().filter((r) => (!driver.value || r.drivers.includes(driver.value)) && (!plate.value || r.plates.includes(plate.value)))),
    }
}
