import { clockToMinutes } from './duration'
import type { ISODate, Minutes, TimeBlock } from './types'

/**
 * Pflicht-Mittagspause wie in der Firmensoftware: Wer nach weniger als 30 min aus
 * der Mittagspause zurückstempelt, dem wird die Pause auf 30 min aufgerundet – der
 * Block danach zählt erst ab Pausenbeginn + 30 min. Die gestempelte Uhrzeit bleibt
 * unverändert gespeichert, aufgerundet wird nur beim Rechnen.
 *
 * Damit eine kurze Frühstücks- oder Kaffeepause nicht versehentlich aufgerundet wird,
 * gilt eine Lücke nur dann als Mittagspause, wenn
 * - sie mindestens LUNCH_MIN_GAP Minuten lang ist und
 * - sie im Mittagsfenster (LUNCH_WINDOW_START … LUNCH_WINDOW_END) beginnt,
 * - und es an dem Tag noch keine Pause von 30 min am Stück gibt.
 * Von mehreren Kandidaten zählt die längste (bei Gleichstand die frühere) – aufgerundet
 * wird höchstens eine Pause pro Tag.
 */

/**
 * Erst ab diesem Tag wird aufgerundet – ältere Tage bleiben, wie sie damals gerechnet
 * und in die Firmensoftware übertragen wurden.
 */
export const LUNCH_ROUNDING_FROM: ISODate = '2026-12-09'

/** Mindestpause am Stück (einmal pro Tag). */
export const LUNCH_MINUTES = 30

/** Kürzere Lücken sind nie die Mittagspause (Kaffee, Frühstück, kurz weg). */
export const LUNCH_MIN_GAP = 15

/** Die Mittagspause beginnt frühestens um 11:00 … */
export const LUNCH_WINDOW_START = 11 * 60

/** … und spätestens um 14:30. */
export const LUNCH_WINDOW_END = 14 * 60 + 30

export interface LunchRounding {
  /** Block nach der Pause, dessen Beginn aufgerundet wird. */
  blockId: string
  /** Pausenbeginn (Ende des Blocks davor). */
  breakStart: Minutes
  /** Gestempelte Rückkehr (Beginn des Blocks, wie eingetragen). */
  returnedAt: Minutes
  /** Ab hier zählt der Block: Pausenbeginn + 30 min. */
  countsFrom: Minutes
  /** Aufgerundete Minuten (30 − tatsächliche Pause). */
  added: Minutes
}

/** Kann eine Pause, die zu dieser Uhrzeit beginnt, die Mittagspause sein? */
export function isLunchCandidate(breakStart: Minutes): boolean {
  return breakStart >= LUNCH_WINDOW_START && breakStart <= LUNCH_WINDOW_END
}

/**
 * Welche Pause des Tages wird auf 30 min aufgerundet? null = keine (schon eine
 * Pause ≥ 30 min, keine passende Lücke oder noch keine Rückkehr).
 * Nur echte (gestempelte) Blöcke zählen; geplante Vorlage-Blöcke bleiben, wie sie sind.
 * `nowMinutes` nur für heute: Dann zählt ein laufender Block als gültig.
 * `date` = Tag der Blöcke; ohne Datum oder vor LUNCH_ROUNDING_FROM wird nie aufgerundet.
 */
export function lunchRounding(
  blocks: TimeBlock[],
  nowMinutes: Minutes | null = null,
  date: ISODate | null = null,
): LunchRounding | null {
  if (date === null || date < LUNCH_ROUNDING_FROM) return null
  const ranges = blocks
    .filter((b) => !b.planned)
    .flatMap((b) => {
      const start = clockToMinutes(b.start)
      if (b.end === null) return nowMinutes !== null && nowMinutes >= start ? [{ id: b.id, start, end: nowMinutes }] : []
      const end = clockToMinutes(b.end)
      return end >= start ? [{ id: b.id, start, end }] : []
    })
    .sort((a, b) => a.start - b.start)

  let best: LunchRounding | null = null
  for (let i = 1; i < ranges.length; i++) {
    const breakStart = ranges[i - 1].end
    const gap = ranges[i].start - breakStart
    if (gap >= LUNCH_MINUTES) return null // Pflichtpause schon genommen
    if (gap < LUNCH_MIN_GAP || !isLunchCandidate(breakStart)) continue
    if (best && gap <= best.returnedAt - best.breakStart) continue
    best = {
      blockId: ranges[i].id,
      breakStart,
      returnedAt: ranges[i].start,
      countsFrom: breakStart + LUNCH_MINUTES,
      added: LUNCH_MINUTES - gap,
    }
  }
  return best
}

/**
 * Beginn, ab dem ein Block zählt: gestempelter Beginn bzw. – beim Block nach einer zu
 * kurzen Mittagspause – Pausenbeginn + 30 min.
 */
export function countedStart(block: TimeBlock, rounding: LunchRounding | null): Minutes {
  const start = clockToMinutes(block.start)
  return rounding && rounding.blockId === block.id ? Math.max(start, rounding.countsFrom) : start
}
