// What the limo import screen (components/LimoImport.vue) needs from a file format. Each format is separate (user,
// 29 Dec 2026: "separate by format"): a component, a reader and an API controller of its own, so a change to one leaves the
// other as it is.
//   Daily trip sheet  components/LimoImportSheet.vue  utils/limoSheet.ts  LimoSheetImportController
//   v1 export         components/LimoImportV1.vue     utils/limoV1.ts     LimoV1ImportController

/** One booking of the file, as the preview shows it. */
export interface LimoImportRow {
    /** The file's row (1-based), for staff to find it. */
    line: number
    time: string
    rsvn: string
    from: string
    to: string
    plate: string
    driver: string
    flight: string
    remark: string
    /** The status colour (#rrggbb) of a format that has one. */
    color: string | null
    /** The row as the format's API takes it. */
    send: unknown[]
}
export interface LimoImportDay {
    /** YYYY-MM-DD */
    date: string
    /** The sheet it came from, for a file with one sheet per day. */
    sheet?: string
    rows: LimoImportRow[]
    skipped: { line: number; reason: string; text: string }[]
}
/** What a format's reader found; `problem` is shown when there is nothing to import. */
export interface LimoImportFile { days: LimoImportDay[]; note?: string; problem?: { title: string; description: string } }
