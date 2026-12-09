import { describe, expect, it } from 'vitest'
import { emptyDay, summarizeDay } from './day'
import { analyzeBlocks, blockDurations, dayRanges, stampedMinutes } from './dayTotal'
import { LUNCH_ROUNDING_FROM, lunchRounding } from './lunchBreak'
import type { Allocation, Day, TimeBlock } from './types'

const D = '2026-12-09'
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
const day = (blocks: TimeBlock[], allocations: Allocation[] = []): Day => ({
  ...emptyDay('2026-12-09'),
  blocks,
  allocations,
})
const row = (id: string, blockId: string, mode: Allocation['mode'], value = 0): Allocation => ({
  id,
  projectId: 'p',
  activityTypeId: 'a',
  mode,
  value,
  note: '',
  blockId,
})

describe('Mittagspause auf 30 min aufrunden', () => {
  it('11:30–11:58 (28 min) → zählt ab 12:00, 2 min aufgerundet', () => {
    const blocks: TimeBlock[] = [
      { id: 'am', start: '07:00', end: '11:30' },
      { id: 'pm', start: '11:58', end: '16:30' },
    ]
    expect(lunchRounding(blocks, null, D)).toEqual({
      blockId: 'pm',
      breakStart: at('11:30'),
      returnedAt: at('11:58'),
      countsFrom: at('12:00'),
      added: 2,
    })
    // 4:30 + 4:30 statt 4:30 + 4:32
    expect(analyzeBlocks(blocks, null, D).total).toBe(540)
    expect(analyzeBlocks(blocks, null, D).perBlock).toEqual([270, 270])
  })

  it('Pause ≥ 30 min: nichts aufrunden', () => {
    expect(
      lunchRounding([
        { id: 'am', start: '07:00', end: '11:30' },
        { id: 'pm', start: '12:05', end: '16:30' },
      ], null, D),
    ).toBeNull()
  })

  it('kurze Frühstückspause (10 min) wird nie aufgerundet', () => {
    const blocks: TimeBlock[] = [
      { id: 'a', start: '07:00', end: '09:00' },
      { id: 'b', start: '09:10', end: '11:00' },
    ]
    expect(lunchRounding(blocks, null, D)).toBeNull()
    expect(analyzeBlocks(blocks, null, D).total).toBe(230)
  })

  it('längere Pause außerhalb der Mittagszeit (09:30, 20 min) wird nicht aufgerundet', () => {
    expect(
      lunchRounding([
        { id: 'a', start: '07:00', end: '09:30' },
        { id: 'b', start: '09:50', end: '12:00' },
      ], null, D),
    ).toBeNull()
  })

  it('Pause unter 15 min in der Mittagszeit (kurz weg) wird nicht aufgerundet', () => {
    expect(
      lunchRounding([
        { id: 'a', start: '07:00', end: '11:30' },
        { id: 'b', start: '11:40', end: '16:00' },
      ], null, D),
    ).toBeNull()
  })

  it('Frühstück + zu kurzer Mittag: nur der Mittag wird aufgerundet', () => {
    const blocks: TimeBlock[] = [
      { id: 'a', start: '07:00', end: '09:00' },
      { id: 'b', start: '09:10', end: '11:45' },
      { id: 'c', start: '12:10', end: '16:30' },
    ]
    expect(lunchRounding(blocks, null, D)).toMatchObject({ blockId: 'c', countsFrom: at('12:15'), added: 5 })
    expect(analyzeBlocks(blocks, null, D).perBlock).toEqual([120, 155, 255])
  })

  it('zwei Kandidaten: nur der längere wird aufgerundet (höchstens einer pro Tag)', () => {
    const blocks: TimeBlock[] = [
      { id: 'a', start: '07:00', end: '11:00' },
      { id: 'b', start: '11:16', end: '12:30' },
      { id: 'c', start: '12:55', end: '16:00' },
    ]
    expect(lunchRounding(blocks, null, D)).toMatchObject({ blockId: 'c', added: 5 })
  })

  it('eine 30-min-Pause später am Tag hebt die Aufrundung auf', () => {
    expect(
      lunchRounding([
        { id: 'a', start: '07:00', end: '11:30' },
        { id: 'b', start: '11:50', end: '13:00' },
        { id: 'c', start: '13:30', end: '16:00' },
      ], null, D),
    ).toBeNull()
  })

  it('geplante Blöcke der Vorlage werden nicht aufgerundet', () => {
    expect(
      lunchRounding([
        { id: 'am', start: '07:00', end: '11:40' },
        { id: 'pm', start: '12:03', end: '16:30', planned: true },
      ], null, D),
    ).toBeNull()
  })

  it('laufender Block nach zu kurzer Pause: zählt ab Pausenbeginn + 30 min, vorher 0', () => {
    const blocks: TimeBlock[] = [
      { id: 'am', start: '07:00', end: '11:30' },
      { id: 'pm', start: '11:58', end: null },
    ]
    expect(analyzeBlocks(blocks, at('11:59'), D).perBlock).toEqual([270, 0])
    expect(analyzeBlocks(blocks, at('12:10'), D).perBlock).toEqual([270, 10])
    expect(stampedMinutes(day(blocks), at('12:10'))).toBe(280)
  })

  it('erst ab dem Stichtag: ältere Tage bleiben unverändert', () => {
    const blocks: TimeBlock[] = [
      { id: 'am', start: '07:00', end: '11:30' },
      { id: 'pm', start: '11:58', end: '16:30' },
    ]
    expect(LUNCH_ROUNDING_FROM).toBe('2026-12-09')
    expect(lunchRounding(blocks, null, '2026-12-08')).toBeNull()
    expect(lunchRounding(blocks)).toBeNull() // ohne Datum nie
    expect(analyzeBlocks(blocks, null, '2026-12-08').total).toBe(542)
    expect(stampedMinutes({ ...day(blocks), date: '2026-11-30' })).toBe(542)
    expect(dayRanges({ ...day(blocks), date: '2026-11-30' })[1].stampedStart).toBeUndefined()
    expect(stampedMinutes({ ...day(blocks), date: '2027-01-04' })).toBe(540)
  })

  it('Zeitraum zeigt Beginn 12:00 und behält die gestempelte 11:58', () => {
    const d = day([
      { id: 'am', start: '07:00', end: '11:30' },
      { id: 'pm', start: '11:58', end: '16:30' },
    ])
    expect(dayRanges(d)[1]).toMatchObject({ start: at('12:00'), stampedStart: at('11:58'), end: at('16:30') })
    expect(blockDurations(d)[1]).toEqual({ id: 'pm', minutes: 270, planned: false, trimmed: 2 })
  })
})

describe('Projekte nach aufgerundeter Mittagspause', () => {
  const blocks: TimeBlock[] = [
    { id: 'am', start: '07:00', end: '11:30' },
    { id: 'pm', start: '11:58', end: '16:30' },
  ]

  it('„Rest im Block“ schrumpft mit, alles exakt verteilt', () => {
    const d = day(blocks, [row('x', 'am', 'blockRest'), row('y', 'pm', 'blockRest')])
    const { worked, allocation } = summarizeDay(d)
    expect(worked).toBe(540)
    expect(allocation.minutes).toEqual({ x: 270, y: 270 })
    expect(allocation).toMatchObject({ allocated: 540, open: 0, status: 'ok' })
  })

  it('feste Zeilen, die den Block genau füllten, werden vom Blockanfang her gekürzt', () => {
    // Nachmittag war 11:58–16:30 = 4:32 komplett auf Zeitleiste verteilt (2:00 + 2:32)
    const d = day(blocks, [row('x', 'am', 'blockRest'), row('y', 'pm', 'timeline', 120), row('z', 'pm', 'timeline', 152)])
    const { allocation } = summarizeDay(d)
    expect(allocation.minutes).toEqual({ x: 270, y: 118, z: 152 })
    expect(allocation).toMatchObject({ allocated: 540, open: 0, status: 'ok' })
  })

  it('kurze erste Zeile: Kürzung geht in die nächste über', () => {
    const d = day(blocks, [row('x', 'am', 'blockRest'), row('y', 'pm', 'timeline', 1), row('z', 'pm', 'duration', 271)])
    const { allocation } = summarizeDay(d)
    expect(allocation.minutes).toEqual({ x: 270, y: 0, z: 270 })
    expect(allocation.status).toBe('ok')
  })

  it('Platz im Block reicht noch: feste Zeilen bleiben unverändert', () => {
    const d = day(blocks, [row('x', 'am', 'blockRest'), row('y', 'pm', 'timeline', 60), row('z', 'pm', 'blockRest')])
    const { allocation } = summarizeDay(d)
    expect(allocation.minutes).toEqual({ x: 270, y: 60, z: 210 })
  })

  it('schon vorher überbucht: es wird höchstens um die aufgerundeten Minuten gekürzt', () => {
    const d = day(blocks, [row('x', 'am', 'blockRest'), row('y', 'pm', 'timeline', 300)])
    const { allocation } = summarizeDay(d)
    expect(allocation.minutes).toEqual({ x: 270, y: 298 })
    expect(allocation).toMatchObject({ open: -28, status: 'over' })
  })

  it('Tages-Rest bekommt die gekürzte Zeit', () => {
    const d = day(blocks, [row('x', 'am', 'duration', 270), row('y', 'pm', 'rest')])
    expect(summarizeDay(d).allocation.minutes).toEqual({ x: 270, y: 270 })
  })
})
