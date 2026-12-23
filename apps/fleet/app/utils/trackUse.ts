/** A booking or trip of a vehicle (API VehicleUse). `from` and `to` include the drive to the pickup and back. */
export interface TrackJob {
    kind: 'limo' | 'van' | 'taxi'
    reference: string
    driver: string | null
    from: string
    to: string
}

/** One drive no booking or trip covers (GET /fleet/tracking/unbooked). */
export interface UnbookedDrive {
    vehicle_id: number
    plate_no: string
    from: string
    to: string
    minutes: number
    km: number
    top_speed_kmh: number
    start: { lat: number; lng: number }
    end: { lat: number; lng: number }
    last_job: TrackJob | null
    next_job: TrackJob | null
}

export const jobName = (job: TrackJob) => (job.driver ? `${job.reference}, ${job.driver}` : job.reference)

/** What a vehicle is on now, in words. */
export function jobText(r: { job: TrackJob | null; unbooked: boolean }): string {
    if (r.job) return `Booking ${jobName(r.job)}`
    return r.unbooked ? 'In use without a booking' : 'No booking now'
}
