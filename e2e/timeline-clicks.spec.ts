import { expect, test, type Page } from '@playwright/test'

const DATE = '2026-10-14'

/** Zwei gestempelte Blöcke à 4:00 und drei Projekte. */
async function setup(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Neu beginnen' }).click()
  await page.goto('/#/projekte')
  for (const name of ['Revit', 'Boxer', 'Epis']) {
    await page.getByLabel('Projektname', { exact: true }).first().fill(name)
    await page.getByRole('button', { name: 'Anlegen' }).click()
    await expect(page.locator('.item-row input[aria-label="Projektname"]').last()).toHaveValue(name)
  }
  await page.goto(`/#/tag/${DATE}`)
  await page.getByLabel('Block 1 Beginn').fill('07:00')
  await page.getByLabel('Block 1 Ende').fill('11:00')
  await page.getByLabel('Block 2 Beginn').fill('12:00')
  await page.getByLabel('Block 2 Ende').fill('16:00')
  await expect(page.getByTestId('worked-total')).toHaveText('8:00')
  const timeline = page.getByTestId('timeline')
  return {
    timeline,
    panel: page.getByTestId('segment-panel'),
    rows: page.getByTestId('alloc-row'),
    chip: (name: string) => timeline.getByTestId(`timeline-chip-${name}`),
    segment: (name: string) => timeline.getByTestId(`segment-${name} · Büro`),
  }
}

test('Klick auf ein Projekt füllt nur freie Zeit und teilt kein vorhandenes Segment', async ({ page }) => {
  const { timeline, panel, rows, chip, segment } = await setup(page)

  await chip('Revit').click()
  await expect(segment('Revit')).toContainText('4:00')
  await panel.getByRole('button', { name: 'Rest im Block' }).click()
  await expect(panel.getByTestId('panel-blockrest')).toHaveText('4:00')

  // Vormittag ist durch „Rest im Block“ voll → der freie Nachmittag wird gefüllt, Revit bleibt ganz
  await chip('Boxer').click()
  await expect(timeline.getByTestId('timeline-block-1').getByTestId('segment-Boxer · Büro')).toContainText('4:00')
  await expect(segment('Revit')).toContainText('4:00')
  await expect(page.getByTestId('day-status')).toContainText('8:00 vollständig verteilt')

  // Voller Tag: nichts ändert sich, Hinweis statt Überraschung
  await chip('Epis').click()
  await expect(timeline.getByText('Keine freie Zeit mehr')).toBeVisible()
  await expect(rows).toHaveCount(2)
  await expect(segment('Revit')).toContainText('4:00')
  await page.screenshot({ path: 'test-results/zeitleiste-voll.png', fullPage: true })

  // Bewusst hineinziehen geht weiter: der Block-Rest macht Platz
  await chip('Epis').dragTo(timeline.getByTestId('timeline-block-0'), { targetPosition: { x: 5, y: 20 } })
  await expect(segment('Epis')).toContainText('2:00')

  // Der Hinweis gehört zum Tag
  await chip('Epis').click()
  await expect(timeline.getByText('Keine freie Zeit mehr')).toBeVisible()
  await page.getByRole('link', { name: 'Nächster Tag' }).click()
  await expect(timeline).toBeVisible()
  await expect(timeline.getByText('Keine freie Zeit mehr')).toHaveCount(0)
})

test('Schneller Doppelklick und wackelige Klicks', async ({ page }) => {
  const { panel, rows, chip, segment, timeline } = await setup(page)

  // Doppelklick vergibt dieselbe Zeit nicht zweimal
  await chip('Revit').dblclick()
  await expect(rows).toHaveCount(2)
  await expect(page.getByTestId('day-status')).toContainText('8:00 vollständig verteilt')
  await rows.nth(1).getByRole('button', { name: 'Zeile entfernen' }).click()
  await expect(rows).toHaveCount(1)

  // Klick mit Wackeln (> 5 px, aber auf dem Chip) zählt als Klick
  const c = (await chip('Boxer').boundingBox())!
  await page.mouse.move(c.x + 8, c.y + c.height / 2)
  await page.mouse.down()
  await page.mouse.move(c.x + 20, c.y + c.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(segment('Boxer')).toContainText('4:00')

  // Klick auf den rechten Rand mit leichtem Wackeln ändert die Dauer nicht, wählt aber aus
  await panel.getByLabel('Dauer im Block').fill('3:02')
  await panel.getByLabel('Dauer im Block').press('Enter')
  const slider = segment('Boxer').getByRole('slider')
  await expect(slider).toHaveAttribute('aria-valuenow', '182')
  await panel.getByRole('button', { name: 'Schließen' }).click()
  const h = (await slider.boundingBox())!
  await page.mouse.move(h.x + h.width / 2, h.y + 20)
  await page.mouse.down()
  await page.mouse.move(h.x + h.width / 2 - 3, h.y + 20, { steps: 3 })
  await page.mouse.up()
  await expect(panel).toContainText('Boxer')
  await expect(slider).toHaveAttribute('aria-valuenow', '182')

  // Segment kurz angestoßen und an derselben Stelle losgelassen → ausgewählt
  await panel.getByRole('button', { name: 'Schließen' }).click()
  const s = (await segment('Boxer').boundingBox())!
  await page.mouse.move(s.x + 30, s.y + 20)
  await page.mouse.down()
  await page.mouse.move(s.x + 40, s.y + 20, { steps: 4 })
  await page.mouse.up()
  await expect(panel).toContainText('Boxer')

  // Tastatur: Enter auf dem Chip füllt den Rest
  await chip('Epis').press('Enter')
  await expect(segment('Epis')).toContainText('0:58')
  await expect(timeline.getByText('offen')).toHaveCount(0)
})

test('Tages-Rest auf die Zeitleiste übernehmen: je Block ein Segment', async ({ page }) => {
  const { timeline, panel, rows } = await setup(page)
  await page.getByLabel('Projekt hinzufügen').selectOption({ label: 'Revit' })
  await timeline.getByTestId('locked-Revit · Büro').click()
  await panel.getByRole('button', { name: 'Auf Zeitleiste übernehmen' }).click()
  await expect(rows).toHaveCount(2)
  await expect(timeline.getByTestId('timeline-block-0').getByTestId('segment-Revit · Büro')).toContainText('4:00')
  await expect(timeline.getByTestId('timeline-block-1').getByTestId('segment-Revit · Büro')).toContainText('4:00')
  await expect(page.getByTestId('day-status')).toContainText('8:00 vollständig verteilt')
})
