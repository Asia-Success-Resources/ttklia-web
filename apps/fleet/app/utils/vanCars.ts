// The car a driver takes on a job. No car belongs to a driver (user, 25 Dec 2026): the one they took that day (Who has
// which car, or an earlier job that day) comes first, then vans, then limos.

export interface FleetCar { id: number; plate_no: string; type: string; vehicle_class: string; blocked: boolean; status: string }
export interface PoolDriver { id: number; name: string; car: string | null; car_id: number | null; car_type: string | null; day_status: string }
export interface CarOption { label: string; value: number; plate: string; isVan: boolean; own: boolean; disabled: boolean }

/** The cars to offer for a driver; `taken` are cars already picked for the same trip. */
export function carOptions(cars: FleetCar[], driver: PoolDriver | null | undefined, taken: number[] = []): CarOption[] {
    const own = driver?.car_id ?? null
    const options = cars
        .filter((c) => (c.status !== 'retired' || c.id === own) && !taken.includes(c.id))
        .map((c) => {
            const isVan = c.type === 'van'
            const note = c.id === own ? ' · their car that day' : ''
            return { label: `${c.plate_no} · ${isVan ? 'Van' : 'Limo'}${note}${c.blocked ? ' (off the road)' : ''}`, value: c.id, plate: c.plate_no, isVan, own: c.id === own, disabled: c.blocked }
        })
    // The list may still be loading (or not have it): the car they took can always be chosen.
    if (own && driver && !taken.includes(own) && !options.some((o) => o.own)) {
        const isVan = driver.car_type === 'van'
        options.push({ label: `${driver.car} · ${isVan ? 'Van' : 'Limo'} · their car that day`, value: own, plate: driver.car ?? '', isVan, own: true, disabled: false })
    }
    return options.sort((a, b) => Number(b.own) - Number(a.own) || Number(a.disabled) - Number(b.disabled) || Number(b.isVan) - Number(a.isVan) || a.plate.localeCompare(b.plate))
}
