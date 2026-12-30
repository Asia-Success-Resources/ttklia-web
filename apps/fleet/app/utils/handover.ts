/** Van and limo collection report, return report and delivery order (user, 29 Dec 2026): the paper forms' fields. */
export type HandoverView = 'left' | 'right' | 'top' | 'front' | 'rear'
export type MarkKind = 'scratch' | 'dent' | 'crack' | 'vibrate' | 'noise'
/** `kind` and `note` are only on the van form; a limo's marks are all ✕. */
export interface HandoverMark { view: HandoverView; x: number; y: number; kind?: MarkKind; note?: string | null }
/** Vans have their own paper form, the van Checklist (user, 30 Dec 2026). Reports saved before it have no `form`: limo. */
export type HandoverForm = 'limo' | 'van'
export interface HandoverReport {
    form?: HandoverForm
    at: string
    location: string | null
    purpose?: string | null
    mileage: number | null
    fuel: number | null
    marks: HandoverMark[]
    items: Record<string, boolean>
    exterior?: string | null
    interior?: string | null
    jobs?: string[]
    symptoms?: string | null
    remarks: string | null
    person_name: string
    person_ic: string | null
    staff_name: string
    person_signature: string | null
    staff_signature: string | null
}
export interface DeliveryOrder {
    type?: string | null
    checks: string[]
    [field: string]: string | string[] | null | undefined
}
export interface Handover {
    uuid: string
    person_name: string
    vehicle: { id: number; plate_no: string; type: string; model: string }
    collected_at: string
    collection: HandoverReport
    returned_at: string | null
    return_report: HandoverReport | null
    do_no: string | null
    delivery_order: DeliveryOrder | null
}

/** "Please fill in" on the collection report, in the paper's three columns. */
export const COLLECTION_ITEMS: [string, string][][] = [
    [['road_tax', 'Original Road Tax'], ['gps', 'GPS Device - Garmin'], ['sweets', 'Sweets'], ['magazines', 'Magazines'], ['cooler_box', 'Cooler Box'], ['torch_light', 'Torch light'], ['bath_towel', 'Bath towel']],
    [['spad_license', 'Original SPAD License'], ['air_freshener', 'Air freshener'], ['tissue_box', 'Tissue box'], ['first_aid', 'First Aid Kit'], ['fire_extinguisher', 'Vehicle fire extinguisher'], ['pillows', 'Pillows with covers'], ['spare_tire', 'Workable Spare Tire & Tool Kit']],
    [['puspakom', 'Original Sijil Puspakom'], ['mineral_water', 'Mineral waters'], ['wet_towels', 'Disposal wet face/hand towels'], ['emergency_triangle', 'Emergency Triangle'], ['vomit_bag', 'Buff plastic bag (Vomit plastic bag)'], ['umbrella', 'Umbrella']],
]
export const RETURN_ITEMS: [string, string][][] = [
    [['road_tax', 'Original Road Tax'], ['spad_license', 'Original SPAD License'], ['puspakom', 'Original Sijil Puspakom'], ['emergency_triangle', 'Emergency Triangle'], ['first_aid', 'First Aid Kit'], ['fire_extinguisher', 'Vehicle fire extinguisher']],
]
/** "Equipment List" on the van checklist, in its two columns. */
export const VAN_ITEMS: [string, string][][] = [
    [['disc_player', 'Disc Player'], ['antenna', 'Antenna'], ['booklet', 'Booklet'], ['spare_tyre', 'Spare Tyre']],
    [['tool_kits', 'Tool Kits'], ['jack', 'Jack Assy'], ['cigarette_lighter', 'Cigarette Lighter'], ['wheel_cap', 'Wheel Cap']],
]
/** "Jobs Classification" on the van checklist, in its three columns. */
export const VAN_JOBS: [string, string][][] = [
    [['engine', 'Engine'], ['transmission', 'Transmission'], ['electrical', 'Electrical']],
    [['air_cond', 'Air Cond'], ['brake_system', 'Brake System'], ['suspension', 'Suspension']],
    [['cooling_system', 'Cooling System'], ['body_work', 'Body work'], ['wheel_work', 'Wheel work']],
]
/** The van checklist's damage marks, with the path of each symbol around 0,0. */
export const MARK_KINDS: { value: MarkKind; label: string; path: string; solid?: boolean }[] = [
    { value: 'scratch', label: 'Scratch', path: 'M-5 -5 L5 5 M5 -5 L-5 5' },
    { value: 'dent', label: 'Dent', path: 'M-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0' },
    { value: 'crack', label: 'Crack', path: 'M-4.5 -4.5 h9 v9 h-9 Z' },
    { value: 'vibrate', label: 'Vibrate', path: 'M0 -5.5 L5.5 4.5 H-5.5 Z' },
    { value: 'noise', label: 'Noise', path: 'M-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0', solid: true },
]
export const markKind = (m: HandoverMark) => MARK_KINDS.find((k) => k.value === m.kind) ?? MARK_KINDS[0]!
export const VIEW_LABELS: Record<HandoverView, string> = { left: 'Left side', right: 'Right side', top: 'Top', front: 'Front', rear: 'Rear' }
export const DO_TYPES = [
    { label: 'Chauffeur Driver', value: 'chauffeur_driver' }, { label: 'Car Leasing', value: 'car_leasing' },
    { label: 'Car Selling', value: 'car_selling' }, { label: 'Car Rental', value: 'car_rental' },
]
/** The delivery order's tick boxes, left then right column. */
export const DO_CHECKS: [string, string][][] = [
    [['road_tax', 'Road Tax'], ['insurance_cover_note', 'Insurance Cover Note'], ['ap_custom_duty', 'Photocopy AP & Custom Duty Paid'], ['registration_card', 'Photocopy Registration Card'], ['gps', 'GPS Device-Garmin']],
    [['spare_wheel', 'Spare Wheel / Tyre / Tools Bag'], ['standard_tools', 'Standard Tools / Jack & Handle'], ['good_condition', 'Vehicle Received In Good Condition'], ['tissue', 'Tissue'], ['mineral_water', 'Mineral Water']],
]
export const DO_FIELDS: [string, string][] = [
    ['to', 'To'], ['position', 'Position'], ['model', 'Model'], ['colour', 'Colour'], ['chassis_no', 'Chassis no.'], ['engine_no', 'Engine no.'],
    ['year', 'Year of manufacture'], ['smart_tag_no', 'Smart Tag no.'], ['tng_card_no', "Touch 'n Go card no."], ['card_balance', 'Card balance'],
    ['petrol_card_no', 'Petrol card no.'], ['other', 'Other'], ['remarks', 'Remarks'],
]

/** The tank in eighths: 0 = E, 4 = ½, 8 = F. */
export const fuelText = (f: number | null | undefined) => (f === null || f === undefined ? '—' : ({ 0: 'E', 4: '½', 8: 'F' } as Record<number, string>)[f] ?? `${f}/8`)
