import { expect, test } from '@playwright/test'

test('Aufgaben-Teil ausschalten: Reiter, „Offen bei …“ und Zeitleisten-Hinweis weg, Aufgaben bleiben erhalten', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-28T08:00:00+01:00') })
  await page.goto('/')
  await page.getByRole('button', { name: 'Neu beginnen' }).click()
  await page.goto('/#/projekte')
  await page.getByLabel('Projektname', { exact: true }).first().fill('Epis')
  await page.getByRole('button', { name: 'Anlegen' }).click()
  await expect(page.locator('.item-row input[aria-label="Projektname"]')).toHaveValue('Epis')

  const tab = page.getByRole('link', { name: 'Aufgaben', exact: true })
  const preview = page.getByTestId('task-preview')
  const panelHint = page.getByTestId('panel-open-tasks')
  const segment = page.getByTestId(/^(segment|locked)-Epis/)
  const noteField = page.getByLabel('Notiz (gerade)')

  // Standard: an
  await page.goto('/#/tag/2026-10-28')
  await page.getByTestId('now-chip-Epis').click()
  await preview.getByLabel('Aufgabe für Epis notieren').fill('Pläne prüfen')
  await preview.getByLabel('Aufgabe für Epis notieren').press('Enter')
  await expect(preview).toContainText('Pläne prüfen')
  await page.clock.runFor('01:00:00')
  await segment.first().click()
  await expect(panelHint).toBeVisible()

  // Ausschalten
  await page.getByRole('link', { name: 'Einstellungen' }).click()
  const toggle = page.getByLabel('Aufgaben anzeigen')
  await expect(toggle).toBeChecked()
  await page.locator('.switch', { has: toggle }).click()
  await expect(toggle).not.toBeChecked()
  await expect(tab).toHaveCount(0)
  await page.screenshot({ path: 'test-results/aufgaben-schalter.png', fullPage: true })

  // Gilt auch nach dem Neuladen, am Tag und für alte Links
  await page.goto('/#/tag/2026-10-28')
  await page.reload()
  await expect(noteField).toBeVisible()
  await expect(noteField).not.toHaveAttribute('placeholder', /Aufgabe/)
  await expect(preview).toHaveCount(0)
  await segment.first().click()
  await expect(page.getByTestId('segment-panel')).toBeVisible()
  await expect(panelHint).toHaveCount(0)
  await page.screenshot({ path: 'test-results/aufgaben-aus-tag.png', fullPage: true })
  await page.goto('/#/aufgaben')
  await expect(page.getByText('Die Aufgaben sind ausgeschaltet.')).toBeVisible()

  // Wieder einschalten: alles noch da
  await page.locator('.card').getByRole('link', { name: 'Einstellungen' }).click()
  await page.locator('.switch', { has: toggle }).click()
  await expect(tab).toBeVisible()
  await page.goto('/#/tag/2026-10-28')
  await expect(preview).toContainText('Pläne prüfen')
})
