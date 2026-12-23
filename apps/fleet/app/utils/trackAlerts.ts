/** One tracker alert (GET /fleet/tracking/alerts). `type` is TrackExtreme's own wording. */
export interface TrackAlert {
    id: string
    vehicle_id: number
    plate_no: string
    tracker_id: string
    type: string
    at: string
    lat: number | null
    lng: number | null
    speed_kmh: number | null
}

/** "Speed Alert(gma:>100 kph)" → "Speed Alert": the limits differ by login, the kind of alert is the same. */
export const alertKind = (type: string) => type.replace(/\s*\(.*$/, '').trim() || type

let audio: AudioContext | null = null
/** Two short tones for a new alert. A browser keeps quiet until the page was clicked once; that is not an error. */
export function alertSound() {
    try {
        audio ??= new AudioContext()
        const start = audio.currentTime
        for (const [i, hz] of [880, 660].entries()) {
            const tone = audio.createOscillator()
            const volume = audio.createGain()
            tone.frequency.value = hz
            volume.gain.value = 0.08
            tone.connect(volume).connect(audio.destination)
            tone.start(start + i * 0.18)
            tone.stop(start + i * 0.18 + 0.14)
        }
    } catch {
        // No sound on this device.
    }
}
