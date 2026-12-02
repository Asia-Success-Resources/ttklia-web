/** One bus entry at the gate as the API describes it (Access BusEntry::describe; v2 bus_entry_logs columns). */
export interface BusEntryRow {
    id: number
    gate: string | null
    input: string | null
    plate_number: string | null
    company_name: string | null
    trip_no: string | null
    trip_time: string | null
    express_type: string | null
    status: string
    reason: string
    message: string
    platform: string | null
    platform_charges: number | null
    payment_status: string | null
    /** DD/MM/YYYY HH:mm:ss, Malaysia time */
    created_at: string
}
