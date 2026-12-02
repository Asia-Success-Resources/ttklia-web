/** One row of the bus entry gate's log (bus_entry_logs, v2's columns and wording; BusEntryLog::present). */
export interface BusEntryRow {
    id: number
    input: string | null
    plate_number: string | null
    company_name: string | null
    trip_time: string | null
    express_type: string | null
    status: string
    message: string
    /** "10.00", as v2 */
    platform_charges: string | null
    payment_status: string | null
    /** YYYY-MM-DD HH:MM:SS, Malaysia time (as v2) */
    created_at: string
}
