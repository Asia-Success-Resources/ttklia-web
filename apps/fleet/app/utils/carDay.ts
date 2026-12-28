// Vehicle assignment on a day (user, 25 Dec 2026): GET /fleet/driver-cars (DriverCarController).

export interface CarTaken { driver_id: number; driver_name: string; from: string; /** null: not given back */ until: string | null }
export interface CarJob { driver_id: number; driver_name: string; kind: 'limo' | 'van'; reference: string | null; booking_uuid: string | null; pickup_at: string }
export interface CarDay {
    id: number
    plate_no: string
    type: string
    vehicle_class: string
    status: string
    blocked: boolean
    taken: CarTaken[]
    jobs: CarJob[]
}

/** The driver who has the car (the last who took it and did not give it back). */
export function carHolder(car: CarDay | null | undefined): CarTaken | null {
    return car?.taken.findLast((t) => !t.until) ?? null
}

/** Jobs driven by someone who never took this car that day: the record or the job is wrong. Only once someone took it. */
export function otherDrivers(car: CarDay): CarJob[] {
    if (!car.taken.length) return []
    return car.jobs.filter((j) => !car.taken.some((t) => t.driver_id === j.driver_id))
}
