import { expect, test } from '@playwright/test'

test('zu kurze Mittagspause: auf 30 min aufgerundet, gestempelte Zeit bleibt sichtbar, Projekt passt sich an', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Neu beginnen' }).click()
  await page.goto('/#/projekte')
  await page.getByLabel('Projektname', { exact: true }).first().fill('Revit')
  await page.getByRole('button', { name: 'Anlegen' }).click()
  await expect(page.locator('.item-row input[aria-label="Projektname"]')).toHaveValue('Revit')

  // Vorlage 07:00–11:33 + 12:03–16:30; Nachmittag (4:27) komplett auf Revit
  await page.goto('/#/tag/2026-12-16')
  const timeline = page.getByTestId('timeline')
  await timeline.getByTestId('timeline-chip-Revit').dragTo(timeline.getByTestId('timeline-block-1'))
  const slider = timeline.getByTestId('segment-Revit · Büro').getByRole('slider')
  await expect(slider).toHaveAttribute('aria-valuenow', '267')

  // Gestempelt: 07:00–11:30, zurück schon um 11:58 (28 min Pause), gegangen 16:25
  await page.getByLabel('Block 1 Ende').fill('11:30')
  await page.getByLabel('Block 1 Ende').press('Enter')
  await page.getByLabel('Block 2 Beginn').fill('11:58')
  await page.getByLabel('Block 2 Beginn').press('Enter')
  await page.getByLabel('Block 2 Ende').fill('16:25')
  await page.getByLabel('Block 2 Ende').press('Enter')

  // 11:58 bleibt stehen, gezählt wird ab 12:00
  await expect(page.getByLabel('Block 2 Beginn')).toHaveValue('11:58')
  await expect(page.getByTestId('lunch-rounding')).toHaveText('Mittag 0:28 → 0:30 · zählt ab 12:00')
  // 4:30 + 4:25 (statt 4:27)
  await expect(page.getByTestId('worked-total')).toHaveText('8:55')
  await expect(timeline.locator('.timeline__labels')).toContainText('11:58→12:00–16:25')
  // Revit hatte 4:27 im Nachmittag – der hat jetzt nur noch 4:25: um genau 2 min gekürzt, nichts ragt über
  await expect(slider).toHaveAttribute('aria-valuenow', '265')
  await expect(timeline.locator('.is-overflow')).toHaveCount(0)
  await expect(page.getByTestId('alloc-result')).toHaveText('4:25')
  await expect(page.getByTestId('alloc-trimmed')).toHaveText('−0:02 Mittag')

  // Mit 30 min Pause gibt es nichts aufzurunden
  await page.getByLabel('Block 2 Beginn').fill('12:00')
  await page.getByLabel('Block 2 Beginn').press('Enter')
  await expect(page.getByTestId('lunch-rounding')).toHaveCount(0)
  await expect(page.getByTestId('worked-total')).toHaveText('8:55')

  // Kurze Pause außerhalb der Mittagszeit wird nicht aufgerundet
  await page.getByLabel('Block 1 Ende').fill('09:30')
  await page.getByLabel('Block 1 Ende').press('Enter')
  await page.getByLabel('Block 2 Beginn').fill('09:50')
  await page.getByLabel('Block 2 Beginn').press('Enter')
  await expect(page.getByTestId('lunch-rounding')).toHaveCount(0)
  await expect(page.getByTestId('worked-total')).toHaveText('9:05')
})
