import { clockToMinutes } from './duration'
import { countedStart, lunchRounding, type LunchRounding } from './lunchBreak'
import type { Day, ISODate, Minutes, TimeBlock } from './types'

export type BlockIssue =
  | { kind: 'end-before-start'; blockId: string }
  | { kind: 'overlap'; blockIds: [string, string] }
  | { kind: 'open'; blockId: string }

export interface BlockAnalysis {
  total: Minutes
  /** Dauer je Block (gleiche Reihenfolge wie die Eingabe); null = ungültig/offen. */
  perBlock: (Minutes | null)[]
  /** Gibt es einen laufenden Block, der bis „jetzt“ gezählt wird? */
  running: boolean
  issues: BlockIssue[]
  /** Zu kurze Mittagspause, auf 30 min aufgerundet (der Block danach zählt später). */
  lunch: LunchRounding | null
}

/**
 * Rechnet Stempel-Blöcke zusammen.
 * @param nowMinutes Minuten seit Mitternacht, nur für den heutigen Tag übergeben:
 *   Dann zählt ein offener Block bis jetzt. Sonst gilt ein offener Block als Fehler.
 */
export function analyzeBlocks(
  blocks: TimeBlock[],
  nowMinutes: Minutes | null = null,
  /** Tag der Blöcke – nötig, damit eine zu kurze Mittagspause aufgerundet wird (siehe lunchBreak.ts). */
  date: ISODate | null = null,
): BlockAnalysis {
  const issues: BlockIssue[] = []
  let running = false
  const ranges: { id: string; start: Minutes; end: Minutes }[] = []
  const lunch = lunchRounding(blocks, nowMinutes, date)

  const perBlock = blocks.map((b): Minutes | null => {
    const start = clockToMinutes(b.start)
    // Nach einer zu kurzen Mittagspause zählt der Block erst ab Pausenbeginn + 30 min.
    const counted = countedStart(b, lunch)
    if (b.end === null) {
      if (nowMinutes !== null && nowMinutes >= start) {
        running = true
        ranges.push({ id: b.id, start, end: nowMinutes })
        return Math.max(0, nowMinutes - counted)
      }
      issues.push({ kind: 'open', blockId: b.id })
      return null
    }
    const end = clockToMinutes(b.end)
    if (end < start) {
      issues.push({ kind: 'end-before-start', blockId: b.id })
      return null
    }
    ranges.push({ id: b.id, start, end })
    return Math.max(0, end - counted)
  })

  const sorted = [...ranges].sort((a, b) => a.start - b.start)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) {
      issues.push({ kind: 'overlap', blockIds: [sorted[i - 1].id, sorted[i].id] })
    }
  }

  const total = perBlock.reduce<number>((sum, m) => sum + (m ?? 0), 0)
  return { total, perBlock, running, issues, lunch }
}

/**
 * Gearbeitete Zeit eines Tages, oder null, wenn noch nichts eingetragen ist.
 */
export function workedMinutes(day: Day, nowMinutes: Minutes | null = null): Minutes | null {
  if (day.timeMode === 'total') return day.totalMinutes
  if (day.blocks.length === 0) return null
  return analyzeBlocks(day.blocks, nowMinutes, day.date).total
}

/**
 * Wirklich gearbeitete (gestempelte) Zeit: wie `workedMinutes`, aber ohne die grau
 * geplanten Blöcke der Vorlage. null = noch nichts gestempelt. Für Anzeigen wie
 * „Gearbeitet“, Tages- und Wochensaldo; Verteilung und Zeitleiste rechnen weiter mit
 * dem Plan (stabile Skala).
 */
export function stampedMinutes(day: Day, nowMinutes: Minutes | null = null): Minutes | null {
  if (day.timeMode === 'total') return day.totalMinutes
  const real = day.blocks.filter((b) => !b.planned)
  if (real.length === 0) return null
  return analyzeBlocks(real, nowMinutes, day.date).total
}

/** Noch geplante (nicht gestempelte) Zeit des Tages, z.B. der Nachmittag aus der Vorlage. */
export function plannedMinutes(day: Day): Minutes {
  if (day.timeMode === 'total') return 0
  const planned = day.blocks.filter((b) => b.planned)
  return planned.length ? analyzeBlocks(planned).total : 0
}

/** Block-ID, wenn der Tag nur eine Gesamtzeit hat (ein einziger Block ohne Uhrzeit). */
export const TOTAL_BLOCK_ID = 'gesamt'

/** Ein gültiger Zeitraum des Tages (Stempel-Block oder Gesamtzeit ab 0). */
export interface DayRange {
  id: string
  /** Index in day.blocks (bei Gesamtzeit: 0). */
  index: number
  start: Minutes
  end: Minutes
  running: boolean
  planned: boolean
  /** Gestempelter Beginn, falls `start` wegen zu kurzer Mittagspause aufgerundet ist. */
  stampedStart?: Minutes
}

/**
 * Gültige Zeiträume eines Tages in Eingabe-Reihenfolge: Stempel-Blöcke mit Ende
 * nach Beginn (ein laufender Block zählt bis `nowMinutes`), bei Gesamtzeit ein
 * Block mit fester ID.
 */
export function dayRanges(day: Day, nowMinutes: Minutes | null = null): DayRange[] {
  if (day.timeMode === 'total') {
    return day.totalMinutes
      ? [{ id: TOTAL_BLOCK_ID, index: 0, start: 0, end: day.totalMinutes, running: false, planned: false }]
      : []
  }
  const lunch = lunchRounding(day.blocks, nowMinutes, day.date)
  return day.blocks.flatMap((b, index): DayRange[] => {
    const stamped = clockToMinutes(b.start)
    const running = b.end === null
    const end = running ? nowMinutes : clockToMinutes(b.end!)
    // Ein eben erst begonnener Block (0 min) zählt mit – sonst flösse sein Block-Rest in einen anderen Block.
    if (end === null || end < stamped || (end === stamped && !running)) return []
    // Zu kurze Mittagspause: Der Block zählt erst ab Pausenbeginn + 30 min (höchstens bis zu seinem Ende).
    const start = Math.min(countedStart(b, lunch), end)
    if (start === end && !running) return []
    const range: DayRange = { id: b.id, index, start, end, running, planned: !!b.planned }
    if (start !== stamped) range.stampedStart = stamped
    return [range]
  })
}

/** Dauer je gültigem Block in zeitlicher Reihenfolge – für Blockzuordnung und „Rest im Block“. */
export function blockDurations(
  day: Day,
  nowMinutes: Minutes | null = null,
): { id: string; minutes: Minutes; planned: boolean; trimmed?: Minutes }[] {
  return dayRanges(day, nowMinutes)
    .sort((a, b) => a.start - b.start)
    .map((r) => {
      const size = { id: r.id, minutes: r.end - r.start, planned: r.planned }
      // durch die aufgerundete Mittagspause am Blockanfang weggefallene Minuten
      return r.stampedStart === undefined ? size : { ...size, trimmed: r.start - r.stampedStart }
    })
}
