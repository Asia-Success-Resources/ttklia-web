// The car a driver takes on a van trip (user, 23 Dec 2026: "when choosing driver, admin also can choose which vehicle to
// use. Of course first option is the car assigned to them"): the driver's own car first, then vans, then limos.

export interface FleetCar { id: number; plate_no: string; type: string; vehicle_class: string; blocked: boolean; status: string }
export interface PoolDriver { id: number; name: string; usual_vehicle: string | null; usual_vehicle_id: number | null; usual_vehicle_type: string | null; day_status: string }
export interface CarOption { label: string; value: number; plate: string; isVan: boolean; own: boolean; disabled: boolean }

/** The cars to offer for a driver; `taken` are cars already picked for the same trip. */
export function carOptions(cars: FleetCar[], driver: PoolDriver | null | undefined, taken: number[] = []): CarOption[] {
    const own = driver?.usual_vehicle_id ?? null
    const options = cars
        .filter((c) => (c.status !== 'retired' || c.id === own) && !taken.includes(c.id))
        .map((c) => {
            const isVan = c.type === 'van'
            const note = c.id === own ? ' · assigned car' : ''
            return { label: `${c.plate_no} · ${isVan ? 'Van' : 'Limo'}${note}${c.blocked ? ' (off the road)' : ''}`, value: c.id, plate: c.plate_no, isVan, own: c.id === own, disabled: c.blocked }
        })
    // The list may still be loading (or not have it): the driver's own car can always be chosen.
    if (own && driver && !taken.includes(own) && !options.some((o) => o.own)) {
        const isVan = driver.usual_vehicle_type === 'van'
        options.push({ label: `${driver.usual_vehicle} · ${isVan ? 'Van' : 'Limo'} · assigned car`, value: own, plate: driver.usual_vehicle ?? '', isVan, own: true, disabled: false })
    }
    return options.sort((a, b) => Number(b.own) - Number(a.own) || Number(a.disabled) - Number(b.disabled) || Number(b.isVan) - Number(a.isVan) || a.plate.localeCompare(b.plate))
}
