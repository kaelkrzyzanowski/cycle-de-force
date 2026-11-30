import { expect, test } from '@playwright/test';
import { importOriginTemplates } from './helpers';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { mondayOf, todayIso } from '../src/domain/dates';

const monday = mondayOf(todayIso());

async function setNumber(page: Page, label: string, value: string) {
  const field = page.getByRole('textbox', { name: label, exact: true });
  await field.fill(value);
  await field.press('Enter');
}

test('créer « Bench volume » sur 4 semaines, progression 65 → 80 %, et l’utiliser dans un nouveau cycle', async ({ page }) => {
  await importOriginTemplates(page);
  await page.goto('/#/modeles');
  await page.getByRole('button', { name: /Nouveau modèle/ }).click();
  await page.getByLabel('Nom du modèle').fill('Bench volume');
  await setNumber(page, 'Nombre de semaines', '4');
  await page.getByRole('button', { name: 'Créer le modèle' }).click();
  await expect(page.getByRole('tab')).toHaveText(['Sem. 1', 'Sem. 2', 'Sem. 3', 'Sem. 4']);

  // Semaine 1 : Développé couché 4 × 8.
  await page.getByRole('combobox', { name: 'Nom du nouvel exercice' }).fill('Développé couché');
  await page.getByRole('button', { name: /Ajouter un exercice/ }).click();
  await page.getByRole('button', { name: /Ajouter une série/ }).click();
  await expect(page.getByRole('textbox', { name: /^Reps série/ })).toHaveCount(4);

  // Copier S1 vers toutes les semaines.
  await page.getByRole('button', { name: /Copier la semaine 1 vers/ }).click();
  await page.getByRole('dialog').getByLabel('Toutes').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Copier' }).click();
  await expect(page.getByRole('status')).toHaveText('Semaine 1 copiée vers 3 semaines');

  // Progression 65 → 80 % du Bench par pas de 5.
  await page.getByRole('button', { name: /Appliquer une progression/ }).click();
  const prog = page.getByRole('dialog');
  await expect(prog.getByRole('combobox')).toHaveValue('developpe-couche');
  await expect(prog.getByRole('button', { name: 'Bench', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await setNumber(page, 'À (%)', '80');
  await expect(prog).toContainText(/Sem\. 1 65 % · Sem\. 2 70 % · Sem\. 3 75 % · Sem\. 4 80 %/);
  await prog.getByRole('button', { name: 'Appliquer', exact: true }).click();
  await page.getByRole('tab', { name: 'Sem. 3' }).click();
  await expect(page.getByRole('textbox', { name: 'Valeur de charge série 1' })).toHaveValue('75');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toHaveText('Modèle enregistré');

  // Nouveau cycle : Mardi = Bench volume, rien d'autre.
  await page.goto('/#/cycle/nouveau');
  await page.getByLabel('Nom du cycle').fill('Bloc volume');
  await page.getByLabel('Date de début').fill(monday);
  await page.getByRole('button', { name: 'Suivant' }).click();
  // Premier cycle : les max partent de zéro, on saisit celui du Bench.
  await setNumber(page, 'Bench', '115');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByLabel('Mardi').selectOption({ label: 'Bench volume' });
  for (const day of ['Jeudi', 'Samedi', 'Dimanche']) await page.getByLabel(day).selectOption('');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('7 séances seront créées.')).toBeVisible();
  await page.getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('status')).toHaveText('Bloc volume créé : 7 séances');

  // S3 : 75 % de 115 = 86 kg ; au-delà de S4, le cycle reprend la dernière semaine du modèle.
  await page.getByRole('button', { name: 'Semaine', exact: true }).click();
  await page.getByRole('button', { name: 'Période suivante' }).click();
  await page.getByRole('button', { name: 'Période suivante' }).click();
  await page.locator('.session-card-main', { hasText: 'Bench volume' }).click();
  const set1 = page.locator('.set-pill').first();
  await expect(set1).toContainText('8 × 86 kg');
  await expect(set1).toContainText(/75\s%\sB/);
  await page.screenshot({ path: 'test-results/screens/bench-volume.png' });
});

test('progression : la semaine de deload ne fait pas avancer le pourcentage', async ({ page }) => {
  await importOriginTemplates(page);
  await page.goto('/#/modeles');
  await page.getByRole('link', { name: /^Bench/ }).click();
  await page.getByRole('button', { name: /Appliquer une progression/ }).click();
  const prog = page.getByRole('dialog');
  await prog.getByRole('combobox').selectOption({ label: 'Développé couché' });
  await prog.getByLabel('Toutes').check();
  await expect(prog).toContainText(/Sem\. 1 65 % · Sem\. 2 70 % · Sem\. 3 deload · Sem\. 4 75 % · Sem\. 5 80 % · Sem\. 6 85 % · Sem\. 7 85 %/);
});

test('modifier un modèle natif, mettre à jour les séances futures, puis le réinitialiser', async ({ page }) => {
  await importOriginTemplates(page);
  await page.goto('/#/calendrier');
  await page.getByRole('button', { name: 'Créer le Bloc 0' }).click();
  await page.goto('/#/modeles');
  await page.getByRole('link', { name: /^Deadlift/ }).click();

  // Deload du Deadlift en semaine 5 : S0, puis la vague repart.
  await expect(page.getByLabel('Semaine de deload (S0)')).toHaveValue('5');
  await expect(page.getByRole('tab')).toHaveText(['Sem. 1 S3', 'Sem. 2 S4', 'Sem. 3 S5', 'Sem. 4 S6', 'Sem. 5 S0', 'Sem. 6 S1', 'Sem. 7 S2']);

  await page.getByRole('tab', { name: /^Sem\. 7/ }).click();
  const hackReps = page.locator('section', { has: page.getByRole('combobox', { name: 'Nom de l’exercice 3' }) }).getByRole('textbox', {
    name: 'Reps série 1',
  });
  await expect(page.getByRole('combobox', { name: 'Nom de l’exercice 3' })).toHaveValue('Hack Squat');
  await hackReps.fill('12');
  await hackReps.press('Tab');
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('1 séance à venir utilise ce modèle');
  await dialog.getByRole('button', { name: 'Mettre à jour ces séances' }).click();
  await expect(page.getByRole('status')).toHaveText('Modèle enregistré, 1 séance mise à jour');
  await page.screenshot({ path: 'test-results/screens/editeur-modele.png', fullPage: true });

  // Réinitialiser le natif : la S7 revient à 8 reps, et la séance future est remise d'aplomb.
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('button', { name: 'Réinitialiser le modèle natif' }).click();
  await page.getByRole('button', { name: 'Confirmer' }).click();
  await page.getByRole('tab', { name: /^Sem\. 7/ }).click();
  await expect(hackReps).toHaveValue('8');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mettre à jour ces séances' }).click();
  await expect(page.getByRole('status')).toHaveText('Modèle enregistré, 1 séance mise à jour');
});

test('renommer un modèle depuis la liste, puis une séance depuis le calendrier', async ({ page }) => {
  await importOriginTemplates(page);
  await page.goto('/#/calendrier');
  await page.getByRole('button', { name: 'Créer le Bloc 0' }).click();
  await page.goto('/#/modeles');
  await page.getByRole('button', { name: 'Renommer Bench' }).click();
  await page.getByRole('textbox', { name: 'Nom du modèle' }).fill('Développé couché');
  await page.getByRole('button', { name: 'Renommer', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Modèle renommé « Développé couché » · 7 séances renommées');
  await expect(page.getByRole('link', { name: /^Développé couché/ })).toBeVisible();

  await page.goto('/#/calendrier');
  await page.getByRole('button', { name: 'Semaine', exact: true }).click();
  const actions = page.getByRole('button', { name: /^Actions sur la séance Développé couché/ }).first();
  await actions.click();
  await page.getByRole('button', { name: 'Renommer', exact: true }).click();
  await page.getByRole('textbox', { name: 'Nom de la séance' }).fill('DC lourd');
  await page.getByRole('textbox', { name: 'Nom de la séance' }).press('Enter');
  await expect(page.getByRole('status')).toHaveText('Séance renommée « DC lourd »');
  await expect(page.locator('.session-name', { hasText: /^DC lourd$/ })).toBeVisible();
});

test('modèle modifié : alerte avant de quitter sans enregistrer ; export d’un modèle ou de tous ; catalogue classé', async ({ page }) => {
  await importOriginTemplates(page);
  await page.getByRole('link', { name: /^Bench/ }).click();
  await page.getByLabel('Nom du modèle').fill('Bench lourd');

  // Quitter par la barre du bas : l'app demande d'abord.
  await page.getByRole('link', { name: 'Stats' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Modifications non enregistrées');
  await dialog.getByRole('button', { name: 'Rester sur le modèle' }).click();
  await expect(page.getByLabel('Nom du modèle')).toHaveValue('Bench lourd');

  // Catalogue : poids du corps → Pompes, ajouté au modèle.
  await page.getByRole('button', { name: 'Catalogue' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Poids du corps', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Pompes Push-up', exact: true }).click();
  await expect(page.getByRole('combobox', { name: /Nom de l’exercice/ }).last()).toHaveValue('Pompes');

  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer et quitter' }).click();
  await expect(page).toHaveURL(/#\/stats$/);
  await page.goto('/#/modeles');
  await expect(page.getByRole('link', { name: /^Bench lourd/ })).toBeVisible();

  // Exporter ce modèle seul.
  await page.getByRole('link', { name: /^Bench lourd/ }).click();
  await page.getByRole('button', { name: 'Autres actions' }).click();
  const one = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter ce modèle' }).click();
  const single = await one;
  expect(single.suggestedFilename()).toMatch(/^modele-bench-lourd-\d{4}-\d{2}-\d{2}\.json$/);
  const singleFile = JSON.parse(await readFile(await single.path(), 'utf8')) as { kind: string; templates: { name: string }[]; exercises: { id: string }[] };
  expect(singleFile.kind).toBe('modeles');
  expect(singleFile.templates.map((t) => t.name)).toEqual(['Bench lourd']);
  expect(singleFile.exercises.map((e) => e.id)).toContain('pompes');
  expect(Object.keys(singleFile)).not.toContain('data');

  // Exporter tous les modèles.
  await page.goto('/#/modeles');
  const all = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter mes modèles' }).click();
  const allFile = JSON.parse(await readFile(await (await all).path(), 'utf8')) as { templates: unknown[] };
  expect(allFile.templates).toHaveLength(5);
});

test('rappel de séance : heure choisie dans le modèle, enregistrée et exportée', async ({ page }) => {
  await importOriginTemplates(page);
  await page.getByRole('link', { name: /^Squat/ }).click();
  await page.getByRole('checkbox', { name: 'Rappel le jour de la séance' }).check();
  const time = page.getByLabel('Heure du rappel');
  await expect(time).toHaveValue('18:00');
  await time.fill('07:30');
  await expect(page.getByText('Les notifications de rappel fonctionnent dans l’app Android.')).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toHaveText('Modèle enregistré');

  await page.goto('/#/modeles');
  await expect(page.getByRole('link', { name: /^Squat/ })).toContainText('rappel 07 h 30');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter mes modèles' }).click();
  const file = JSON.parse(await readFile(await (await download).path(), 'utf8')) as { templates: { id: string; reminderTime?: string }[] };
  expect(file.templates.find((t) => t.id === 'tpl-squat')?.reminderTime).toBe('07:30');

  // Désactiver le rappel.
  await page.getByRole('link', { name: /^Squat/ }).click();
  await page.getByRole('checkbox', { name: 'Rappel le jour de la séance' }).uncheck();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toHaveText('Modèle enregistré');
  await page.goto('/#/modeles');
  await expect(page.getByRole('link', { name: /^Squat/ })).not.toContainText('rappel');
});
