import { describe, expect, it } from 'vitest'
import { emptyDay, summarizeDay } from './day'
import { blockDurations, TOTAL_BLOCK_ID } from './dayTotal'
import type { Allocation, Day } from './types'

const alloc = (id: string, mode: Allocation['mode'], value: number, blockId?: string): Allocation => ({
  id,
  projectId: id,
  activityTypeId: 'buero',
  mode,
  value,
  note: '',
  ...(blockId ? { blockId } : {}),
})

describe('summarizeDay mit „Rest im Block“', () => {
  const day: Day = {
    ...emptyDay('2026-10-20'),
    blocks: [
      { id: 'am', start: '07:00', end: '11:33' },
      { id: 'pm', start: '12:03', end: null },
    ],
    allocations: [alloc('a', 'duration', 60, 'am'), alloc('r', 'blockRest', 0, 'am'), alloc('n', 'blockRest', 0, 'pm')],
  }

  it('Blockdauern: ungültige/offene Blöcke fehlen, laufender Block bis jetzt, Gesamtzeit mit fester ID', () => {
    expect(blockDurations(day)).toEqual([{ id: 'am', minutes: 273, planned: false }])
    expect(blockDurations(day, 14 * 60)).toEqual([
      { id: 'am', minutes: 273, planned: false },
      { id: 'pm', minutes: 117, planned: false },
    ])
    expect(blockDurations({ ...emptyDay('2026-10-20'), timeMode: 'total', totalMinutes: 498 })).toEqual([
      { id: TOTAL_BLOCK_ID, minutes: 498, planned: false },
    ])
  })

  it('geplanter Block (Vorlage): sein freier Platz ist „geplant“, nicht „offen“', () => {
    const withPlan = {
      ...day,
      blocks: [
        { id: 'am', start: '07:00', end: null },
        { id: 'pm', start: '12:03', end: '16:30', planned: true },
      ],
      allocations: [alloc('a', 'duration', 60, 'am'), alloc('r', 'blockRest', 0, 'am')],
    }
    // 07:00–09:35 voll verteilt, Nachmittag (4:27) nur geplant → kein „offen“
    const full = summarizeDay(withPlan, 9 * 60 + 35).allocation
    expect(full.allocated).toBe(155)
    expect(full.planned).toBe(267)
    expect(full.open).toBe(0)
    expect(full.status).toBe('ok')
    // ohne Block-Rest bleibt nur der gestempelte Rest offen
    const partial = summarizeDay({ ...withPlan, allocations: [alloc('a', 'duration', 60, 'am')] }, 9 * 60 + 35).allocation
    expect(partial.planned).toBe(267)
    expect(partial.open).toBe(95)
    expect(partial.status).toBe('open')
    // eine Zeile im geplanten Block verringert „geplant“
    const inPlan = summarizeDay(
      { ...withPlan, allocations: [...withPlan.allocations, alloc('p', 'duration', 60, 'pm')] },
      9 * 60 + 35,
    ).allocation
    expect(inPlan.planned).toBe(207)
    expect(inPlan.status).toBe('ok')
  })

  it('laufender Block: sein Blockrest wächst mit der Uhr', () => {
    expect(summarizeDay(day, 14 * 60).allocation.minutes).toEqual({ a: 60, r: 213, n: 117 })
    expect(summarizeDay(day, 15 * 60).allocation.minutes.n).toBe(177)
  })
})
