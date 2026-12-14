const { test, expect } = require('@playwright/test');
const { mockNetwork, makeState, makeGame, seed, stored, startGame, DAY } = require('./helpers');

// A backup made on another device: its own ids for the same people and season.
function deviceBackup(tag, { games = [], deleted } = {}) {
  const names = ['Alex', 'Sam', 'Jo', 'Riley'];
  const players = names.map((name, i) => ({ id: `${tag}-p${i}`, name, color: i, created: 0 }));
  const decks = [["Atraxa, Praetors' Voice", ['W', 'U', 'B', 'G']], ['Krenko, Mob Boss', ['R']], ['Wilson, Refined Grizzly', ['G']], ["Yuriko, the Tiger's Shadow", ['U', 'B']]]
    .map(([n, ci], i) => ({ id: `${tag}-d${i}`, playerId: `${tag}-p${i}`, name: '', tags: [], created: 0, commanders: [{ name: n, ci, art: '', img: '' }] }));
  const seasons = [{ id: `${tag}-s1`, name: 'Season 1', start: Date.now() - 80 * DAY, end: null }];
  const remap = g => ({ ...g, seasonId: `${tag}-s1`, winnerPlayerId: g.winnerPlayerId.replace('p', `${tag}-p`),
    seats: g.seats.map(x => ({ ...x, playerId: `${tag}-${x.playerId}`, deckId: `${tag}-${x.deckId}` })) });
  return { app: 'asd-mtg', version: 2, savedAt: Date.now(), deviceId: `dev-${tag}`, deviceName: `${tag} iPad`,
    players, decks, seasons, games: games.map(remap), deleted: deleted || { games: {}, players: {}, decks: {}, seasons: {} } };
}
const file = (name, data) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
async function chooseFiles(page, files) {
  await page.goto('/#/settings');
  await page.locator('#data input[type=file]').setInputFiles(files);
  await expect(page.locator('dialog')).toContainText('Restore or import');
}

test.describe('merging backups from several devices', () => {
  test.beforeEach(async ({ context }) => { await mockNetwork(context); });

  test('two devices at once: same people and season are matched by name, every game comes across', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1, { winner: 0 })] }));      // this device: 1 game
    const a = deviceBackup('A', { games: [{ ...makeGame(10, { winner: 1 }), id: 'ga1' }, { ...makeGame(11, { winner: 1 }), id: 'ga2' }] });
    const b = deviceBackup('B', { games: [{ ...makeGame(20, { winner: 2 }), id: 'gb1' }] });
    await chooseFiles(page, [file('a.json', a), file('b.json', b)]);
    await expect(page.locator('dialog')).toContainText('2 backups');
    await expect(page.locator('dialog')).toContainText('A iPad');
    await expect(page.locator('dialog')).toContainText('B iPad');
    await expect(page.locator('dialog')).toContainText('adds 3 games');
    await expect(page.getByRole('button', { name: 'Replace this device’s data' })).toHaveCount(0);   // replace only for one file
    await page.getByRole('button', { name: 'Merge 2 backups into this device' }).click();
    await expect(page.locator('.toast')).toHaveText('Added 3 games');
    const s = await stored(page);
    expect(s.players.map(p => p.name).sort()).toEqual(['Alex', 'Jo', 'Riley', 'Sam']);         // no duplicates
    expect(s.decks).toHaveLength(4);
    expect(s.seasons).toHaveLength(1);
    expect(s.games).toHaveLength(4);
    // Seats now point at this device's players, decks and season.
    for (const g of s.games) {
      expect(g.seasonId).toBe('s1');
      for (const seat of g.seats) { expect(seat.playerId).toMatch(/^p\d$/); expect(seat.deckId).toMatch(/^d\d$/); }
    }
    // Stats combine: Sam won both of device A's games.
    await page.goto('/#/players/p1');
    await expect(page.locator('.pagehead p')).toContainText('2–2');
  });

  test('the same game in two backups (same id) is added once', async ({ page }) => {
    await seed(page, makeState());
    const g = { ...makeGame(5, { winner: 3 }), id: 'shared-game' };
    await chooseFiles(page, [file('a.json', deviceBackup('A', { games: [g] })), file('b.json', deviceBackup('B', { games: [g] }))]);
    await page.getByRole('button', { name: /Merge 2 backups/ }).click();
    expect((await stored(page)).games.filter(x => x.id === 'shared-game')).toHaveLength(1);
  });

  test('the same game logged separately on two devices is spotted as a duplicate', async ({ page }) => {
    const ended = Date.now() - 2 * DAY;
    await seed(page, makeState({ games: [{ ...makeGame(1, { winner: 2, ended }), id: 'mine' }] }));
    const theirs = { ...makeGame(2, { winner: 2, ended: ended + 3 * 60000 }), id: 'theirs' };          // 3 minutes apart
    const later = { ...makeGame(3, { winner: 2, ended: ended + DAY }), id: 'next-day' };               // a real second game
    await chooseFiles(page, [file('b.json', deviceBackup('B', { games: [theirs, later] }))]);
    await expect(page.locator('dialog')).toContainText('adds 1 game, skips 1 duplicate game');
    await page.getByRole('button', { name: 'Merge into this device' }).click();
    await expect(page.locator('.toast')).toHaveText('Added 1 game, skipped 1 duplicate');
    expect((await stored(page)).games.map(g => g.id).sort()).toEqual(['mine', 'next-day']);
  });

  test('a game deleted on one device stays deleted after merging another device’s backup', async ({ page }) => {
    await seed(page, makeState({ games: [{ ...makeGame(1), id: 'keep' }, { ...makeGame(2), id: 'oops' }] }));
    await page.goto('/#/games');
    await page.getByLabel('Season', { exact: true }).selectOption('all');
    const del = page.locator('.gi', { hasText: '' }).filter({ has: page.locator('.w') }).first().getByRole('button', { name: 'Delete this game' });
    // Delete the game called "oops" (the newer one is listed first).
    await del.click(); await del.click();
    let s = await stored(page);
    expect(s.deleted.games).toHaveProperty('oops');
    // Another device still has "oops" in its backup: it must not come back.
    const other = deviceBackup('B', { games: [{ ...makeGame(2), id: 'oops' }, { ...makeGame(3), id: 'new-one' }] });
    await chooseFiles(page, [file('b.json', other)]);
    await page.getByRole('button', { name: 'Merge into this device' }).click();
    s = await stored(page);
    expect(s.games.map(g => g.id).sort()).toEqual(['keep', 'new-one']);
  });

  test('deletions travel the other way too: a backup that deleted a game removes it here', async ({ page }) => {
    await seed(page, makeState({ games: [{ ...makeGame(1), id: 'g-old' }, { ...makeGame(2), id: 'g-keep' }] }));
    const other = deviceBackup('B', { deleted: { games: { 'g-old': Date.now() }, players: {}, decks: {}, seasons: {} } });
    await chooseFiles(page, [file('b.json', other)]);
    await expect(page.locator('dialog')).toContainText('removes 1 item deleted on another device');
    await page.getByRole('button', { name: 'Merge into this device' }).click();
    expect((await stored(page)).games.map(g => g.id)).toEqual(['g-keep']);
  });

  test('new games and backups carry this device’s id and name', async ({ page }) => {
    await seed(page, makeState());
    await page.goto('/#/settings');
    await page.getByLabel('Device name').fill('Game room iPad');
    await page.getByLabel('Device name').press('Tab');
    await startGame(page);
    await page.getByRole('button', { name: 'End' }).click();
    await page.getByRole('radio', { name: /Alex/ }).click();
    await page.getByRole('button', { name: 'Save game' }).click();
    const s = await stored(page);
    expect(s.deviceId).toBeTruthy();
    expect(s.games[0].device).toBe(s.deviceId);
    expect(s.games[0].id).toMatch(/^[0-9a-f-]{20,}$|^[a-z0-9]{10,}$/);   // random unique id
    await page.goto('/#/settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#data').getByRole('button', { name: 'Save backup' }).click()]);
    const d = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
    expect(d).toMatchObject({ deviceId: s.deviceId, deviceName: 'Game room iPad' });
    expect(d.deleted).toBeTruthy();
  });

  test('a stray non-backup file among several is skipped', async ({ page }) => {
    await seed(page, makeState());
    await page.goto('/#/settings');
    await page.locator('#data input[type=file]').setInputFiles([file('a.json', deviceBackup('A')), { name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"x":1}') }]);
    await expect(page.locator('.toast')).toHaveText('Skipped 1 file that isn’t an ASD-MTG backup.');
    await expect(page.locator('dialog')).toContainText('A iPad');
  });
});
