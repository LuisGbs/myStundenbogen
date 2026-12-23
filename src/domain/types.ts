/** Datum im Format 'YYYY-MM-DD' (lokales Kalenderdatum, ohne Zeitzone). */
export type ISODate = string

/** Uhrzeit im Format 'HH:MM' (24 h). */
export type ClockTime = string

/** Dauer in ganzen Minuten. Alle Zeiten werden intern so gespeichert. */
export type Minutes = number

export interface Project {
  id: string
  /** Eigener Name (wie man beim Erfassen denkt, z.B. „Rollen überarbeiten“) */
  name: string
  /** Name in der Firmensoftware; leer = wie `name` */
  officialName: string
  /** Projektnummer / Kostenstelle aus der Firmensoftware (optional). */
  code: string
  color: string
  active: boolean
  sortOrder: number
  createdAt: string
}

/**
 * Tätigkeit eines Projekts (Unter-Kostenstelle), z.B. „Engineering“ oder „Meeting“.
 * projectId null = Eintrag der Standardliste, die neue Projekte als Kopie bekommen.
 */
export interface ActivityType {
  id: string
  /** Projekt, zu dem die Tätigkeit gehört; null = Standardliste (nicht buchbar) */
  projectId: string | null
  /** Eigener Name */
  name: string
  /** Name in der Firmensoftware; leer = wie `name` */
  officialName: string
  /** Nummer der Unter-Kostenstelle (optional) */
  code: string
  /** Wird beim Buchen des Projekts vorgewählt (höchstens eine je Projekt bzw. Standardliste) */
  isDefault: boolean
  active: boolean
  sortOrder: number
}

export interface TimeBlock {
  id: string
  start: ClockTime
  /** null = Block läuft noch (eingestempelt, noch nicht ausgestempelt). */
  end: ClockTime | null
  /** Aus der Vorlage „normaler Arbeitstag“ – nur geplant, noch nicht gestempelt. */
  planned?: boolean
  /** Nur bei laufendem Block: selbst eingetragenes „voraussichtlich gehen um …“ (fehlt = Vorlage). */
  expectedEnd?: ClockTime
}

/** Ein Block der Vorlage für einen normalen Arbeitstag. */
export interface TemplateBlock {
  start: ClockTime
  end: ClockTime
}

/**
 * Wie eine Zeile ihre Zeit bekommt:
 * - duration:  feste Dauer in Minuten (value = Minuten), in der Zeitleiste gesperrt („h:mm“)
 * - timeline:  feste Dauer in Minuten, in der Zeitleiste zieh- und veränderbar
 * - percent:   Anteil an der Tageszeit (value = Prozent, z.B. 50)
 * - rest:      bekommt, was vom Tag übrig bleibt (value wird ignoriert)
 * - blockRest: bekommt, was in seinem Block übrig bleibt (value wird ignoriert)
 */
export type AllocationMode = 'duration' | 'timeline' | 'percent' | 'rest' | 'blockRest'

export interface Allocation {
  id: string
  projectId: string
  activityTypeId: string
  mode: AllocationMode
  value: number
  note: string
  /**
   * Stempel-Block, in dem die Zeile liegt (TimeBlock.id bzw. 'gesamt' bei
   * Gesamtzeit) – für jeden Modus. Im Block stehen die Zeilen in der Reihenfolge
   * des Arrays. Fehlt sie (oder ist der Block unbekannt), fließt die Zeile in den
   * Block, in dem gerade Platz ist (siehe domain/blockAssign.ts).
   */
  blockId?: string
}

export type AbsenceKind = 'vacation' | 'sick' | 'paid-other' | 'comp-time'

export interface Absence {
  kind: AbsenceKind
  /** 1 = ganzer Tag, 0.5 = halber Tag */
  share: 1 | 0.5
}

/** blocks = Stempelzeiten, total = Gesamtzeit direkt eingetragen. */
export type TimeMode = 'blocks' | 'total'

/** Was mit nicht verteilter Zeit passiert, wenn es keine Rest-Zeile gibt. */
export type FillStrategy = 'none' | 'proportional'

export interface Day {
  date: ISODate
  timeMode: TimeMode
  blocks: TimeBlock[]
  /** Nur relevant bei timeMode = 'total'. null = noch nicht eingetragen. */
  totalMinutes: Minutes | null
  allocations: Allocation[]
  fillStrategy: FillStrategy
  absence: Absence | null
  note: string
  updatedAt: string
}

/** Arbeitsort für die gesetzlichen Feiertage. */
export type HolidayRegion = 'CH-BL' | 'DE-BW' | 'DE-BY' | 'DE-RP' | 'none'

export interface CustomHoliday {
  date: ISODate
  name: string
  share: 1 | 0.5
}

export interface Settings {
  id: 'settings'
  /** Soll-Zeit pro Wochentag in Minuten, Montag zuerst (Index 0 = Mo … 6 = So). */
  weekdayTargets: Minutes[]
  holidayRegion: HolidayRegion
  /** Feiertage der Vorlage ein-/ausschalten: key → aktiv. */
  holidayOverrides: Record<string, boolean>
  customHolidays: CustomHoliday[]
  /** Früher Startwert eines Gesamtsaldos – wird nicht mehr genutzt (bleibt für alte Sicherungen im Schema). */
  balanceStart: { date: ISODate; minutes: Minutes }
  /** Ziel für „Rest auf Standardprojekt“. */
  defaultFill: { projectId: string; activityTypeId: string } | null
  /** Vorlage für noch nicht gestempelte Arbeitstage (leer = keine Vorlage). */
  dayTemplate: TemplateBlock[]
  /** Höchstarbeitszeit pro Woche (Mo–So), z.B. 45 h nach Arbeitsgesetz. */
  weeklyMaxMinutes: Minutes
  /** Aufgaben-Teil zeigen (Reiter, „Offen bei …“, Hinweis in der Zeitleiste). Aus = nur ausgeblendet, nichts gelöscht. */
  tasksEnabled: boolean
}

/**
 * Aufgabe bzw. Stichpunkt im Aufgaben-Reiter (getrennt vom Stundentracking).
 * parentId null = Aufgabe eines Projekts, sonst Stichpunkt dieser Aufgabe (nur 2 Ebenen).
 */
export interface Task {
  id: string
  projectId: string
  parentId: string | null
  title: string
  /** z.B. Ticket oder Link als Text */
  note: string
  done: boolean
  /** Wichtig/Fokus (★): steht oben – nur bei Aufgaben, nicht bei Stichpunkten */
  starred: boolean
  /** Tag, an dem abgehakt wurde */
  doneAt: ISODate | null
  /** Reihenfolge unter Geschwistern (gleiches Projekt, gleiche Aufgabe) */
  sortOrder: number
  createdAt: string
}
