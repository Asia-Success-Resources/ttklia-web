/**
 * The colour of a bay's number on the display screens, as the bays are marked at the terminal, so passengers can find
 * theirs: Lalaport's 1 to 6 are blue and 7 to 10 green (user, 31 Dec 2026). Null: no colour.
 */
const BAY_COLOURS: Record<string, { from: number; to: number; colour: string }[]> = {
    lalaport: [
        { from: 1, to: 6, colour: '#1668e3' },
        { from: 7, to: 10, colour: '#0f8a3c' },
    ],
}

export function bayColour(workspace: string | null | undefined, platform: string | null | undefined): string | null {
    const bay = Number.parseInt(platform ?? '', 10)
    return BAY_COLOURS[workspace ?? '']?.find((c) => bay >= c.from && bay <= c.to)?.colour ?? null
}
