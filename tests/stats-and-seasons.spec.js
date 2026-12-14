const { test, expect } = require('@playwright/test');
const { mockNetwork, makeState, makeGame, seed, stored, DAY } = require('./helpers');

test.beforeEach(async ({ context }) => { await mockNetwork(context); });

const twoSeasons = () => makeState({
  seasons: [
    { id: 's1', name: 'Season 1', start: Date.now() - 120 * DAY, end: Date.now() - 40 * DAY },
    { id: 's2', name: 'Season 2', start: Date.now() - 40 * DAY, end: null },
  ],
  games: [
    makeGame(1, { season: 's1', ended: Date.now() - 100 * DAY, winner: 0 }),
    makeGame(2, { season: 's1', ended: Date.now() - 90 * DAY, winner: 0 }),
    makeGame(3, { season: 's2', ended: Date.now() - 10 * DAY, winner: 2, method: 'Drain' }),
  ],
  ui: { season: 's2' },
});

test.describe('stats pages', () => {
  test('players page: cards and head-to-head', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1, { winner: 0 }), makeGame(2, { winner: 0 }), makeGame(3, { winner: 1 })] }));
    await page.goto('/#/players');
    await expect(page.locator('.gcard').first()).toContainText('Alex');
    await expect(page.locator('.gcard').first()).toContainText('67%');
    // Alex's win rate against Sam: 2 of 3.
    const alexRow = page.locator('.h2h tbody tr', { hasText: 'Alex' });
    await expect(alexRow.locator('td').nth(1)).toHaveText('67%');
  });

  test('player and deck detail pages', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1, { winner: 1, turns: 9 })] }));
    await page.goto('/#/players/p1');
    await expect(page.locator('.pagehead h1')).toHaveText('Sam');
    await expect(page.locator('.tile', { hasText: 'Avg win turn' })).toContainText('9.0');
    await page.goto('/#/decks/d1');
    await expect(page.locator('.pagehead h1')).toHaveText('Krenko, Mob Boss');
    await expect(page.locator('.gi')).toHaveCount(1);
  });

  test('commanders page: colour filter, search and sort', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1, { winner: 1 }), makeGame(2, { winner: 1 })] }));
    await page.goto('/#/commanders');
    await expect(page.locator('.gcard')).toHaveCount(4);
    await page.getByRole('button', { name: 'Red' }).click();
    await expect(page.locator('.gcard')).toHaveCount(1);
    await expect(page.locator('.gcard')).toContainText('Krenko');
    await page.getByRole('button', { name: 'Red' }).click();
    await page.getByLabel('Search commanders').fill('yuri');
    await expect(page.locator('.gcard')).toHaveCount(1);
    await page.getByLabel('Search commanders').fill('');
    await page.getByLabel('Sort commanders').selectOption('az');
    await expect(page.locator('.gcard .nm').first()).toHaveText("Atraxa, Praetors' Voice");
  });

  test('stats page: how games end, turn order, colours', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1, { winner: 0, method: 'Combo' }), makeGame(2, { winner: 0, method: 'Combo' }), makeGame(3, { winner: 3, method: 'Drain' })] }));
    await page.goto('/#/stats');
    await expect(page.locator('section', { hasText: 'How games end' }).locator('.barrow').first()).toContainText('Combo');
    await expect(page.locator('.seatgrid > div').first()).toContainText('67%');        // went first: 2 of 3
    await expect(page.locator('section', { hasText: 'Which colours do we play?' })).toContainText('Green');
  });
});

test.describe('seasons', () => {
  test('the season picker filters every page', async ({ page }) => {
    await seed(page, twoSeasons());
    await page.goto('/');
    await expect(page.locator('.tile').first()).toContainText('1');     // Season 2: 1 game
    await expect(page.locator('.hero .who').first()).toHaveText('Jo');
    await page.getByLabel('Season', { exact: true }).selectOption('s1');
    await expect(page.locator('.tile').first()).toContainText('2');
    await expect(page.locator('.hero .who').first()).toHaveText('Alex');
    await page.getByLabel('Season', { exact: true }).selectOption('all');
    await expect(page.locator('.tile').first()).toContainText('3');
  });

  test('start a new season: old one closes, new games go into it', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1)] }));
    await page.goto('/#/settings');
    await page.getByRole('button', { name: 'Start a new season' }).click();
    await page.getByLabel('New season name').fill('Winter League');
    await page.getByRole('button', { name: 'Start season' }).click();
    await expect(page.getByLabel('Season', { exact: true }).locator('option:checked')).toHaveText('Winter League (current)');
    const s = await stored(page);
    expect(s.seasons).toHaveLength(2);
    expect(s.seasons[0].end).toBeTruthy();
    expect(s.seasons[1]).toMatchObject({ name: 'Winter League', end: null });
  });

  test('rename a season, change its start date, delete an empty one', async ({ page }) => {
    await seed(page, makeState({ seasons: [
      { id: 's1', name: 'Season 1', start: Date.now() - 90 * DAY, end: Date.now() - 30 * DAY },
      { id: 's2', name: 'Season 2', start: Date.now() - 30 * DAY, end: null },
    ], games: [makeGame(1, { season: 's2' })] }));
    await page.goto('/#/settings');
    const row = name => page.locator('.panelbox .row', { hasText: name });
    await row('Season 2').getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Season name').fill('Fall League');
    await page.getByLabel('Start date').fill('2026-11-01');
    await page.locator('dialog').getByRole('button', { name: 'Save' }).click();
    let s = await stored(page);
    const fall = s.seasons.find(x => x.id === 's2');
    expect(fall.name).toBe('Fall League');
    expect(new Date(fall.start).toDateString()).toBe(new Date(2026, 10, 1).toDateString());
    expect(s.seasons.find(x => x.id === 's1').end).toBe(fall.start);     // previous season ends where this starts

    // Season 1 has no games, so it can be deleted (with a confirm).
    await row('Season 1').getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Delete season' }).click();
    await page.getByRole('button', { name: 'Yes, delete it' }).click();
    s = await stored(page);
    expect(s.seasons.map(x => x.name)).toEqual(['Fall League']);
  });

  test('a season with games can’t be deleted', async ({ page }) => {
    await seed(page, twoSeasons());
    await page.goto('/#/settings');
    await page.locator('.panelbox .row', { hasText: 'Season 1' }).getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('button', { name: 'Delete season' })).toHaveCount(0);
    await expect(page.locator('dialog')).toContainText('can’t be deleted');
  });

  test('move a game to another season from the Games page', async ({ page }) => {
    await seed(page, twoSeasons());
    await page.goto('/#/games');
    await page.getByLabel('Season', { exact: true }).selectOption('all');
    await page.getByLabel('Season for this game').first().selectOption({ label: 'Season 1' });
    await expect(page.locator('.toast')).toHaveText('Moved to Season 1');
    const s = await stored(page);
    expect(s.games.filter(g => g.seasonId === 's1')).toHaveLength(3);
  });

  test('Seasons summary on Stats, tap a season to open it', async ({ page }) => {
    await seed(page, twoSeasons());
    await page.goto('/#/stats');
    await page.getByLabel('Season', { exact: true }).selectOption('all');
    const rows = page.locator('section', { has: page.getByRole('heading', { name: 'Seasons' }) }).locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Season 2');
    await expect(rows.nth(1)).toContainText('Alex (2 wins');
    await rows.nth(1).click();
    await expect(page.locator('.pagehead h1')).toHaveText('Stats · Season 1');
  });

  test('games log: delete needs a second tap', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1), makeGame(2)] }));
    await page.goto('/#/games');
    const del = page.getByRole('button', { name: 'Delete this game' }).first();
    await del.click();
    await expect(del).toHaveText('Delete?');
    await del.click();
    await expect(page.locator('.gi')).toHaveCount(1);
  });
});
