const { test, expect } = require('@playwright/test');
const { mockNetwork, makeState, makeGame, seed, watchErrors } = require('./helpers');

test.beforeEach(async ({ context }) => { await mockNetwork(context); });

test('first visit shows the welcome and a way to start a game', async ({ page }) => {
  const { expectNoErrors } = watchErrors(page);
  await page.goto('/');
  await expect(page).toHaveTitle('ASD-MTG');
  await expect(page.locator('.logo-t b')).toHaveText('ASD-MTG');
  await expect(page.locator('.logo-t small')).toHaveText('MTG Stats Tracker');
  await expect(page.getByText('Welcome.')).toBeVisible();
  await page.getByRole('link', { name: 'Start a new game' }).click();
  await expect(page).toHaveURL(/#\/new$/);
  expectNoErrors();
});

test('every section is reachable from the menu', async ({ page }) => {
  await seed(page, makeState({ games: [makeGame(1), makeGame(2, { winner: 1 })] }));
  await page.goto('/');
  for (const [name, hash, heading] of [['Players', 'players', 'Players'], ['Decks', 'decks', 'Decks'], ['Commanders', 'commanders', 'Commanders'],
    ['Games', 'games', 'Games'], ['Stats', 'stats', /^Stats/], ['New game', 'new', 'New game']]) {
    await page.locator('.nav').getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#/${hash}$`));
    await expect(page.locator('.pagehead h1')).toHaveText(heading);
  }
});

for (const [label, viewport] of [['iPad landscape', { width: 1180, height: 820 }], ['iPad portrait', { width: 820, height: 1180 }], ['phone', { width: 390, height: 844 }]]) {
  test(`Settings and Backup buttons are always on screen (${label})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    for (const loc of [page.getByRole('link', { name: 'Settings' }), page.locator('button.hbtn')]) {
      await expect(loc).toBeVisible();
      const box = await loc.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }
    // Nothing on the page should force sideways scrolling.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/#\/settings$/);
  });
}

test('the overview shows the leader, tiles and standings in win order', async ({ page }) => {
  // Sam (p1) wins 3, Alex (p0) wins 1.
  await seed(page, makeState({ games: [makeGame(1, { winner: 1 }), makeGame(2, { winner: 1 }), makeGame(3, { winner: 1 }), makeGame(4, { winner: 0 })] }));
  await page.goto('/');
  await expect(page.locator('.hero .who').first()).toHaveText('Sam');
  await expect(page.locator('.tile').first()).toContainText('4');
  const rows = page.locator('.tbl tbody tr');
  await expect(rows.first()).toContainText('Sam');
  await expect(rows.first()).toContainText('3–1');
  await expect(rows.nth(1)).toContainText('Alex');
});
