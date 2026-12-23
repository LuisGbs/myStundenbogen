import { addDays, formatDateLong, isISODate, todayISO, weekStart } from '../../domain/date'
import { emptyDay, summarizeDay } from '../../domain/day'
import { plannedMinutes, stampedMinutes } from '../../domain/dayTotal'
import { endTimes, templateMinutes } from '../../domain/endTimes'
import { expectedEnd, forecastWorked, runningRest } from '../../domain/forecast'
import { holidayOn, type Holiday } from '../../domain/holidays'
import { withPlannedBlocks } from '../../domain/plan'
import { targetMinutes, weekBreakdown, weekSummary } from '../../domain/target'
import { layoutTimeline } from '../../domain/timeline'
import type { Day, ISODate } from '../../domain/types'
import { Icon } from '../../components/Icon'
import { useNow } from '../../lib/browser'
import { href, navigate } from '../../lib/router'
import { useActivityTypes, useDay, useDaysInRange, useProjects, useSettings } from '../../storage/hooks'
import { updateDay } from '../../storage/repo'
import { AllocationSection } from './AllocationSection'
import { DayTimeline } from './DayTimeline'
import { NowWorking } from './NowWorking'
import { TimeSection, type DayBalance } from './TimeSection'
import './day.css'

export function DayPage({ date }: { date: ISODate }) {
  const stored = useDay(date)
  const projects = useProjects()
  const activityTypes = useActivityTypes()
  const settings = useSettings()

  const today = todayISO()
  const isToday = date === today
  const hasRunningBlock = !!stored?.blocks.some((b) => b.end === null)
  const monday = weekStart(date)
  // Auch an anderen Tagen derselben Woche läuft heute im Wochenbalken mit
  const todayInWeek = today >= monday && today <= addDays(monday, 6)
  const now = useNow(isToday ? (hasRunningBlock ? 20_000 : 60_000) : todayInWeek ? 60_000 : null)
  const weekDays = useDaysInRange(monday, addDays(monday, 6))

  if (stored === undefined || !projects || !activityTypes || !settings || !weekDays) return null

  // Noch nichts gestempelt → Vorlage „normaler Arbeitstag“ als geplant zeigen.
  const day = withPlannedBlocks(stored ?? emptyDay(date), settings)
  const nowMinutes = isToday ? now.getHours() * 60 + now.getMinutes() : null
  const summary = summarizeDay(day, nowMinutes)
  // Laufender Block: voraussichtliches Gehen (eingetragen oder aus der Vorlage), nie vor jetzt.
  const expected = nowMinutes === null ? null : expectedEnd(day, settings.dayTemplate ?? [], nowMinutes)
  const timelineBlocks = layoutTimeline(day, summary.allocation, nowMinutes, expected)?.blocks ?? []
  const holiday = holidayOn(date, settings)
  const target = targetMinutes(date, settings, holiday)
  // Oben zählt nur Gestempeltes – geplante Blöcke (Vorlage) sind noch nicht gearbeitet.
  // Verteilung und Zeitleiste rechnen weiter mit dem Plan (stabile Skala).
  const recorded = stored ? stampedMinutes(day, nowMinutes) : null
  // Noch geplant: graue Vorlage-Blöcke + Rest des laufenden Blocks bis „voraussichtlich gehen“
  const planned = plannedMinutes(day) + runningRest(expected, nowMinutes)
  // Woche: heute immer mit echter Uhrzeit und Rest bis „voraussichtlich gehen“ – auch wenn ein
  // anderer Tag angezeigt wird
  const realNow = now.getHours() * 60 + now.getMinutes()
  const todayStored = weekDays.find((d) => d.date === today)
  const todayExpected = isToday
    ? expected
    : todayStored
      ? expectedEnd(withPlannedBlocks(todayStored, settings), settings.dayTemplate ?? [], realNow)
      : null
  const balance: DayBalance = {
    target,
    dayDiff: (recorded ?? 0) - target,
    recorded: recorded !== null,
    week: weekSummary(weekDays, date, settings, today, realNow),
    // Wochenbalken Tag für Tag: gestempelt blau, Rest von heute und kommende Tage hellgrau
    weekBars: weekBreakdown(weekDays, date, settings, today, realNow, todayExpected?.end ?? null),
    forecast: expected && {
      expected,
      worked: forecastWorked(day, expected.end),
      dayDiff: forecastWorked(day, expected.end) - target,
      week: weekSummary(weekDays, date, settings, today, expected.end, true),
    },
    // Heute: bis wann für Soll bzw. Ziel (Vorlage, z.B. 9:00) arbeiten – mit 30 min Pause
    endTimes: nowMinutes === null ? null : endTimes(stored ?? emptyDay(date), nowMinutes),
    goal: templateMinutes(settings.dayTemplate ?? []),
  }
  // Erste Änderung übernimmt den geplanten Tag mit (Projekte hängen dann an den Plan-Blöcken).
  const change = (fn: (day: Day) => Day) => void updateDay(date, (d) => fn(withPlannedBlocks(d, settings)))

  return (
    <div className="page page--narrow day-page">
      <DayNavigation date={date} isToday={isToday} holiday={holiday} />
      <TimeSection
        day={day}
        isToday={isToday}
        nowMinutes={nowMinutes}
        worked={recorded}
        planned={planned}
        balance={balance}
        onChange={change}
      />
      {isToday && (
        <NowWorking
          day={day}
          result={summary.allocation}
          projects={projects}
          activityTypes={activityTypes}
          tasksEnabled={settings.tasksEnabled}
          onChange={change}
        />
      )}
      <DayTimeline
        key={date} // Auswahl und Meldungen gehören zum Tag
        day={day}
        result={summary.allocation}
        projects={projects}
        activityTypes={activityTypes}
        nowMinutes={nowMinutes}
        forecast={expected}
        tasksEnabled={settings.tasksEnabled}
        onChange={change}
      />
      <AllocationSection
        day={day}
        result={summary.allocation}
        projects={projects}
        activityTypes={activityTypes}
        settings={settings}
        timelineBlocks={timelineBlocks}
        onChange={change}
      />
    </div>
  )
}

function DayNavigation({ date, isToday, holiday }: { date: ISODate; isToday: boolean; holiday: Holiday | null }) {
  return (
    <div className="day-nav">
      <a className="icon-btn" href={href.day(addDays(date, -1))} aria-label="Vorheriger Tag" title="Vorheriger Tag">
        <Icon name="chevron-left" size={20} />
      </a>
      <h1 className="day-nav__date">{formatDateLong(date)}</h1>
      <a className="icon-btn" href={href.day(addDays(date, 1))} aria-label="Nächster Tag" title="Nächster Tag">
        <Icon name="chevron-right" size={20} />
      </a>
      {holiday && (
        <span className="badge badge--holiday" data-testid="holiday-badge" title={holiday.note}>
          Feiertag: {holiday.name}
          {holiday.share < 1 ? ' (½)' : ''}
        </span>
      )}
      <div className="day-nav__spacer" />
      {!isToday && (
        <a className="btn btn--ghost" href={href.today()}>
          Heute
        </a>
      )}
      <input
        type="date"
        className="input day-nav__picker"
        aria-label="Datum wählen"
        value={date}
        onChange={(e) => isISODate(e.target.value) && navigate(href.day(e.target.value))}
      />
    </div>
  )
}
