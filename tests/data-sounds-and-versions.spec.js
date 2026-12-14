const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { mockNetwork, makeState, makeGame, basePlayers, seed, stored, startGame, DAY } = require('./helpers');

const ROOT = path.join(__dirname, '..');

// ---------------------------------------------------------------------------
// Backup, import and CSV
// ---------------------------------------------------------------------------
test.describe('backup and transfer', () => {
  test.beforeEach(async ({ context }) => { await mockNetwork(context); });

  async function download(page, click) {
    const [dl] = await Promise.all([page.waitForEvent('download'), click()]);
    return { name: dl.suggestedFilename(), text: fs.readFileSync(await dl.path(), 'utf8') };
  }

  test('a backup holds every season, player, deck and game', async ({ page }) => {
    await seed(page, makeState({
      seasons: [{ id: 's1', name: 'Season 1', start: 0, end: Date.now() - 10 * DAY }, { id: 's2', name: 'Season 2', start: Date.now() - 10 * DAY, end: null }],
      games: [makeGame(1, { season: 's1' }), makeGame(2, { season: 's2' })],
    }));
    await page.goto('/#/settings');
    const { name, text } = await download(page, () => page.locator('#data').getByRole('button', { name: 'Save backup' }).click());
    expect(name).toMatch(/^asd-mtg-backup-\d{4}-\d{2}-\d{2}_\d{4}\.json$/);
    const d = JSON.parse(text);
    expect(d.app).toBe('asd-mtg');
    expect(d.seasons).toHaveLength(2);
    expect(d.games).toHaveLength(2);
    expect(d.players).toHaveLength(4);
    expect(d.decks).toHaveLength(4);
    expect((await stored(page)).lastBackup).toBeGreaterThan(Date.now() - 60000);
  });

  test('the header Backup button works from any page', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1)] }));
    await page.goto('/#/players');
    const { name } = await download(page, () => page.locator('button.hbtn').click());
    expect(name).toMatch(/^asd-mtg-backup-/);
  });

  function backupFile(over = {}) {
    const s = makeState();
    return Object.assign({ app: 'asd-mtg', version: 2, savedAt: Date.now() - DAY, players: s.players, decks: s.decks, seasons: s.seasons, games: [makeGame(1), makeGame(2)], settings: s.settings }, over);
  }
  async function importFile(page, data) {
    await page.goto('/#/settings');
    await page.locator('#data input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  }

  test('merge adds only what’s missing and keeps everything already here', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1), makeGame(9)] }));
    const extra = { id: 'p9', name: 'Casey', color: 4, created: 0 };
    await importFile(page, backupFile({ players: [...basePlayers(), extra] }));
    await expect(page.locator('dialog')).toContainText('adds 1 game, adds 1 player');
    await page.getByRole('button', { name: 'Merge into this device' }).click();
    await expect(page.locator('.toast')).toHaveText('Added 1 game');
    const s = await stored(page);
    expect(s.games.map(g => g.id).sort()).toEqual(['g1', 'g2', 'g9']);
    expect(s.players.map(p => p.name)).toContain('Casey');
  });

  test('merge takes the newer edit of a player', async ({ page }) => {
    const players = basePlayers(); players[0] = { ...players[0], name: 'Alex Old', updated: 1 };
    await seed(page, makeState({ players }));
    const newer = basePlayers(); newer[0] = { ...newer[0], name: 'Alexandra', updated: Date.now() };
    await importFile(page, backupFile({ players: newer }));
    await page.getByRole('button', { name: 'Merge into this device' }).click();
    expect((await stored(page)).players[0].name).toBe('Alexandra');
  });

  test('replace makes an exact copy, after a confirm', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(7), makeGame(8), makeGame(9)] }));
    await importFile(page, backupFile());
    await page.getByRole('button', { name: 'Replace this device’s data' }).click();
    await page.getByRole('button', { name: 'Yes, replace' }).click();
    const s = await stored(page);
    expect(s.games.map(g => g.id).sort()).toEqual(['g1', 'g2']);
  });

  test('old Dial Counter backups still import; other files are refused', async ({ page }) => {
    await seed(page, makeState());
    await importFile(page, backupFile({ app: 'dial-counter' }));
    await expect(page.locator('dialog')).toContainText('Restore or import');
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    await page.locator('#data input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
    await expect(page.locator('.toast')).toHaveText('That file isn’t an ASD-MTG backup.');
  });

  test('backup reminder after 5 new games, and it can be turned off', async ({ page }) => {
    await seed(page, makeState({ lastBackup: Date.now() - 20 * DAY, games: [1, 2, 3, 4, 5].map(i => makeGame(i, { ended: Date.now() - i * DAY })) }));
    await page.goto('/');
    await expect(page.getByText('Time for a backup.')).toBeVisible();
    await expect(page.locator('button.hbtn')).toHaveClass(/due/);
    await page.goto('/#/settings');
    await page.locator('label[for=sw-remind]').click();
    await page.goto('/');
    await expect(page.getByText('Time for a backup.')).toHaveCount(0);
  });

  test('CSV export: one row per player per game, safe against spreadsheet formulas', async ({ page }) => {
    const players = basePlayers(); players[1] = { ...players[1], name: '=SUM(A1)' };
    await seed(page, makeState({ players, games: [makeGame(1, { winner: 1 })] }));
    await page.goto('/#/settings');
    const { name, text } = await download(page, () => page.getByRole('button', { name: 'Export CSV' }).click());
    expect(name).toMatch(/^asd-mtg-games-/);
    const lines = text.trim().split('\n');
    expect(lines[0]).toContain('game_id,season,started');
    expect(lines).toHaveLength(5);
    expect(text).toContain(",'=SUM(A1),");
    expect(lines[2]).toContain(',yes,');
  });
});

// ---------------------------------------------------------------------------
// Over-time sounds
// ---------------------------------------------------------------------------
test.describe('over-time sounds', () => {
  // Record what the app plays: decoded files (buffer sources) or the chime (oscillators).
  const SPY = () => {
    window.__played = [];
    const C = window.AudioContext;
    window.AudioContext = class extends C {
      createBufferSource() { const s = super.createBufferSource(); const st = s.start.bind(s); s.start = (...a) => { window.__played.push('file'); return st(...a); }; return s; }
      createOscillator() { window.__played.push('chime'); return super.createOscillator(); }
    };
  };
  const WAV = (() => { // 0.1 s of silence, 8 kHz mono 16-bit
    const n = 800, b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
    b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b;
  })();

  test('no .wav files: the chime plays', async ({ page, context }) => {
    await mockNetwork(context, { soundFiles: [] });
    await page.addInitScript(SPY);
    await page.goto('/#/settings');
    await expect(page.getByLabel('Over-time sound').locator('option').first()).toHaveText('Sounds folder (empty, so the chime plays)');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__played)).toContain('chime');
  });

  test('with .wav files: they’re listed and one plays; a specific file can be chosen', async ({ page, context }) => {
    await mockNetwork(context, { soundFiles: ['gong.wav', 'horn.wav'] });
    await context.route('**/sounds/*.wav', r => r.fulfill({ status: 200, contentType: 'audio/wav', body: WAV }));
    await page.addInitScript(SPY);
    await page.goto('/#/settings');
    const pick = page.getByLabel('Over-time sound');
    await expect(pick.locator('option')).toHaveText(['Random from sounds folder (2)', 'Built-in chime', 'gong', 'horn']);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__played)).toContain('file');
    await pick.selectOption('horn.wav');
    await expect.poll(async () => ((await stored(page)) || {}).settings?.alertSound).toBe('horn.wav');
    await pick.selectOption('chime');
    await page.evaluate(() => { window.__played.length = 0; });
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__played)).toEqual(expect.arrayContaining(['chime']));
  });

  test('plays when a turn runs past the limit', async ({ page, context }) => {
    await mockNetwork(context, { soundFiles: [] });
    await page.addInitScript(SPY);
    await page.clock.install({ time: new Date('2026-12-14T19:00:00') });
    await seed(page, makeState({ settings: { ...makeState().settings, alertHere: true, turnLimit: 60 } }));
    await startGame(page);
    await page.locator('.tap.plus').first().dispatchEvent('pointerdown');    // a touch unlocks audio
    await page.locator('.tap.plus').first().dispatchEvent('pointerup');
    await page.evaluate(() => { window.__played.length = 0; });
    await page.clock.runFor('01:05');
    await expect.poll(() => page.evaluate(() => window.__played)).toContain('chime');
  });
});

// ---------------------------------------------------------------------------
// Versions and iPad behaviour
// ---------------------------------------------------------------------------
test.describe('versions', () => {
  test.beforeEach(async ({ context }) => { await mockNetwork(context); });
  const version = () => fs.readFileSync(path.join(ROOT, 'version.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];

  test('version.js is the single source: footer, Settings and changelog agree', async ({ page }) => {
    const v = version();
    expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')).toContain(`## ${v} `);
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    expect(sw).toContain("importScripts('./version.js')");
    expect(sw).toContain("'./version.js'");
    await page.goto('/#/settings');
    await expect(page.locator('.sitefoot a').last()).toHaveText(`Version ${v}`);
    await expect(page.locator('.panelbox', { hasText: 'About' })).toContainText(`Version ${v}`);
  });

  test('Check for updates: says when up to date, and spots a newer version', async ({ page }) => {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.locator('.toast')).toHaveText(`You’re on the latest version (${version()})`);
    await page.route('**/version.js?check=*', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: "self.APP_VERSION = '99.0.0';" }));
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.locator('.toast')).toHaveText('Version 99.0.0 is available. Reloading…');
  });

  test('a new version says so once after it first opens', async ({ page }) => {
    await page.addInitScript(() => { if (!sessionStorage.getItem('__v')) { sessionStorage.setItem('__v', 1); localStorage.setItem('dialcounter.version', '0.0.1'); } });
    await page.goto('/');
    await expect(page.locator('.toast')).toHaveText(`Updated to version ${version()}`);
    await page.reload();
    await page.waitForTimeout(1000);
    await expect(page.locator('.toast')).toHaveCount(0);
  });

  test('manifest and icons use the ASD-MTG name', async ({ request }) => {
    const m = await (await request.get('/manifest.webmanifest')).json();
    expect(m.name).toBe('ASD-MTG');
    for (const icon of m.icons) expect((await request.get('/' + icon.src)).status()).toBe(200);
    expect((await request.get('/apple-touch-icon.png')).status()).toBe(200);
  });
});

test.describe('iPad behaviour', () => {
  test.beforeEach(async ({ context }) => { await mockNetwork(context); });

  test('double-tap zoom is off everywhere; the table blocks pinch so many fingers can tap', async ({ page }) => {
    await seed(page, makeState());
    await page.goto('/');
    expect(await page.locator('meta[name=viewport]').getAttribute('content')).toContain('maximum-scale=1');
    expect(await page.evaluate(() => getComputedStyle(document.body).touchAction)).toBe('manipulation');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.nav a')).touchAction)).toBe('manipulation');
    await startGame(page);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.tap')).touchAction)).toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.panel')).touchAction)).toBe('none');
  });

  test('text boxes use 16px text, so iPad doesn’t zoom in when typing', async ({ page }) => {
    await page.goto('/#/commanders');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('input[type=search]')).fontSize)).toBe('16px');
  });
});
