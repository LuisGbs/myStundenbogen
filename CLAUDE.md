# CLAUDE.md – Hinweise für die Weiterentwicklung

Persönliche Stundenbogen-App (React 19 + TypeScript + Vite, Daten in IndexedDB via Dexie). Wird statisch auf GitHub Pages ausgeliefert. Oberfläche und Code-Kommentare sind auf **Deutsch**.

## Grundregeln

- **Daten verlassen nie den Rechner.**
  - Keine Server, keine CDNs, keine Analytics, keine externen Schriften/Skripte.
  - Die CSP in `vite.config.ts` erzwingt das. Nicht lockern.
- **Zeiten sind immer ganze Minuten** (`Minutes` = Integer), Uhrzeiten `'HH:MM'`, Daten `'YYYY-MM-DD'` (`ISODate`).
  - Formatierung nur über `domain/duration.ts`.
  - Datumsrechnung nur über `domain/date.ts` (UTC-basiert, kein `new Date('YYYY-MM-DD')`).
- **Rechenlogik gehört nach `src/domain/`.**
  - Reine Funktionen ohne React/Dexie.
  - Jede Änderung mit Vitest-Test (`*.test.ts` daneben).
- **Datenmodell ändern** (`domain/types.ts`) heißt immer:
  1. neue `this.version(n)` in `storage/db.ts` anhängen (alte nie verändern)
  2. `SCHEMA_VERSION` in `storage/exportImport.ts` erhöhen
  3. `MIGRATIONS[n-1]` ergänzen, damit alte Sicherungsdateien importierbar bleiben
- Schreibzugriffe nur über `storage/repo.ts`. Tage immer per `updateDay(date, fn)` ändern: liest, ändert, speichert in einer Transaktion und löscht leere Tage. Nur so landet die Änderung auch im Rückgängig-Verlauf (`storage/history.ts`).
- App-Icons werden aus `public/favicon.svg` erzeugt: `node scripts/make-icons.mjs`.
- UI liest per Hooks aus `storage/hooks.ts` (`useLiveQuery`), aktualisiert sich daher automatisch.
- Texteingaben, die asynchron gespeichert werden, über `CommitInput` / `TimeInput` (`components/inputs.tsx`), nicht als einfach kontrollierte Inputs.
- Routing über Hash (`lib/router.ts`). Vite `base: './'` – funktioniert unter jedem Repo-Namen.

## Befehle

```bash
npm run check   # oxlint + tsc + vitest
npm run e2e     # Playwright gegen den Produktions-Build (CSP aktiv)
npm run build
```

In der Cloud-Umgebung nutzt Playwright das vorinstallierte Chromium unter `/opt/pw-browsers/chromium` (siehe `playwright.config.ts`).

## Fachliches

- Soll-Zeit: 41,5 h/Woche = 8:18 Mo–Fr, Höchstarbeitszeit 45 h/Woche; Vorlage „normaler Arbeitstag“ 07:00–11:33 + 12:03–16:30 (9:00, bewusst +0:42 Überstunden).
- Datenbank-Updates (Dexie `.upgrade`) arbeiten mit festen Konstanten (z.B. `TEMPLATE_9H`), nie mit dem aktuellen Standardwert – sonst ändern alte Migrationen ihr Verhalten.
- Einstellungen, die auf dem bisherigen Wert aufbauen, über `changeSettings(fn)` speichern (nicht `updateSettings` mit dem angezeigten Stand).
- Feiertage: je nach Arbeitsort (`domain/holidays.ts`: CH-BL, DE-BW, DE-BY, DE-RP), Soll und Wochenübersicht in `domain/target.ts` (bewusst kein Gesamtsaldo).
- Urlaub, Krankheit, Überstundenabbau sind in der Firmensoftware normale Projekte – keine Sonderlogik dafür bauen.
- Buchungsziel: Projekt + Tätigkeit. Tätigkeiten gehören zu einem Projekt (`ActivityType.projectId`, `code` = Unter-Kostenstelle); `projectId` null = Standardliste, die neue Projekte als Kopie bekommen (`createProject`), nie buchbar. Auswahl/Projektwechsel nur über `domain/activities.ts` (`activitiesOf`, `defaultActivityId`, `withProject`). Umstellung alter Daten: `splitActivitiesPerProject` (`domain/legacy.ts`, Dexie v10 + Sicherung 8→9). Projektliste Format 2 schreibt `activityTypes` weiter für ältere Versionen.
- Drei Felder: `name` = eigener Name (überall beim Erfassen/Aufgaben), `officialName` (leer = `name`) + `code` = Firmensoftware (Monat, Excel, kleiner Hinweis am Tag). Anzeige nur über `domain/labels.ts` (`officialName`, `officialLabel`, `bookingTarget`). Umstellung: `addOfficialName` (Dexie v11, Sicherung 9→10, bisheriger Name wird offizieller); Projektliste Format 3.
- Standard-Tätigkeit: `ActivityType.isDefault` (höchstens eine je Gruppe, setzen nur über `toggleDefaultActivity`; inaktive nie Standard). Wirksam über `effectiveDefault` (markierte aktive, sonst erste aktive) bzw. `defaultActivityId` – neue Zeilen/Segmente/„Gerade“ nehmen den Standard, nur der Projektwechsel einer Zeile bevorzugt den gleichen Namen. Dexie v12, Sicherung 10→11.
- Gearbeitet vs. geplant: „Gearbeitet“, Tagessaldo und Woche zählen nur Gestempeltes (`stampedMinutes`); geplante Vorlage-Blöcke stehen nur als Hinweis daneben (`plannedMinutes`). Verteilung, Zeitleiste (Skala) und die Vorhersage rechnen weiter mit dem Plan (`workedMinutes`, `weekSummary(…, includePlanned)`). Wochenbalken je Tag: `weekBreakdown` (vergangen = gestempelt, heute = gestempelt + Rest bis „Geplant“ + Vorlage, kommend = Eintrag bzw. Vorlage als geplant).
- Aufgaben-Zähler: `openTaskCounts` liefert `{ starred, other }` je Projekt.
- „Gerade“-Notiz: schreibt `Allocation.note` der laufenden Buchung (über `onChange`/`updateDay`, also im Rückgängig-Verlauf). ▶ an Aufgaben hängt den Titel per `appendNote` (`domain/notes.ts`, „ · “-getrennt, ohne Dubletten) an – bewusst keine Verknüpfung im Datenmodell. Gleiches Projekt nochmal = neuer Abschnitt: `startWorkingOn(…, { split: true })` (alter wird `timeline` mit Zeit + Notiz, 0 Minuten entfällt).
- Lineares Blockmodell: Jede Zeile gehört zu einem Block (`domain/blockAssign.ts`: gültige `blockId`, sonst Fluss in den Block mit Platz); Reihenfolge im `allocations`-Array = Reihenfolge im Block. Modi: `duration` (h:mm, oben gesperrt), `timeline` (oben ziehbar), `percent`, `rest` (Tag), `blockRest` (Block). Moduswechsel verschieben nichts. Verschieben/Einfügen nur über `moveAllocation`/`insertSegment` (`domain/timeline.ts`).
- Klick auf einen Projekt-Chip der Zeitleiste: nur `fillOpenTime` (füllt freie Zeit, ändert nie vorhandene Zeilen; voller Tag → null + Hinweis). Platz machen darf nur Ziehen (`insertSegment`). Kontext im `onChange` immer frisch über `placementContext(d, …)`, nie aus der Anzeige. Tages-Rest → Zeitleiste über `splitRestToTimeline` (ein Segment je Block).
- „Voraussichtlich gehen“ (`domain/forecast.ts`): `TimeBlock.expectedEnd` nur bei laufendem Block, sonst Vorlage; wirksam nie vor jetzt. Die Zeitleiste zeichnet bis dahin (`displayMinutes`, Segment `future`), verteilt wird nur bis jetzt.
- „Gehen um“ (`domain/endTimes.ts`): Pflichtpause einmal täglich ≥ 30 min am Stück (`MIN_BREAK_MINUTES`); Ziel = Arbeitszeit der Vorlage.
- Mittagspause (`domain/lunchBreak.ts`): Lücke ≥ 15 min mit Beginn 11:00–14:30 und < 30 min wird auf 30 min aufgerundet (höchstens eine pro Tag, keine, wenn schon eine Pause ≥ 30 min da ist, nur echte Blöcke, erst ab `LUNCH_ROUNDING_FROM` = 2026-12-09 – dafür bekommt `analyzeBlocks` das Datum). Gespeichert bleibt die gestempelte Zeit; `analyzeBlocks`/`dayRanges` zählen den Block ab `countsFrom` (`DayRange.stampedStart`, `BlockSize.trimmed`). Feste Zeilen in so einem Block kürzt `resolveAllocations` vom Blockanfang her um den Überhang, höchstens um `trimmed`.
- „Gerade aktiv“ (`domain/nowWorking.ts`) hat kein eigenes Datenfeld: aktiv = `blockRest` im laufenden Block.
- Aufgaben (`Task`, Tabelle `tasks`, `domain/tasks.ts`): getrennt vom Stundentracking; `parentId` null = Aufgabe, sonst Stichpunkt (nur 2 Ebenen); Reihenfolge je Geschwistergruppe über `sortOrder`. Schreiben nur über `repo.ts` (`createTask`, `setTaskDone`, `deleteTask`/`restoreTasks`, `reorderTask`). Nicht im Rückgängig-Verlauf (dafür „Rückgängig“-Toast).
- Aufgaben-Teil abschaltbar: `Settings.tasksEnabled` (Standard an, Dexie v13, Sicherung 11→12). Aus = nur ausblenden, nie löschen; neue Stellen, die Aufgaben zeigen, müssen den Schalter beachten.
- Aufgaben als Text (`domain/taskText.ts`): Markdown-Format `# Projekt` / `- [ ] Aufgabe` / eingerückt Stichpunkt / `!!` = ★ / `> Notiz`. Parser ist tolerant und meldet Unbekanntes mit Zeilennummer; `formatTaskText` → `parseTaskText` muss verlustfrei bleiben (Test). `llmPrompt` hängt die aktiven Projekte an – Formatänderungen dort und im Info-Dialog (`TaskTransferDialogs.tsx`) mitziehen. Import nur über `importTasks` (eine Transaktion, Rückgängig über `undoTaskImport`).
- Verteilung (`domain/allocation.ts`), in dieser Reihenfolge:
  1. feste Dauern und Prozentwerte; `blockRest` bekommt, was in seinem Block neben allen festen Zeilen frei ist
  2. Rest-Zeilen teilen sich den Rest; ohne Rest-Zeile wird optional proportional aufgefüllt
  3. Largest-Remainder-Rundung, sodass die Summe minutengenau stimmt
- Fahrplan: siehe README.
