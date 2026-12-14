// Shared test helpers: fake network, seeded data, and small utilities.
const { expect } = require('@playwright/test');

const KEY = 'dialcounter.v2';
const DAY = 86400000;

// ---------------------------------------------------------------------------
// A small fake Scryfall. Card names and colour identities are real cards;
// the images are tiny generated PNGs.
// ---------------------------------------------------------------------------
const CARDS = [
  { name: "Atraxa, Praetors' Voice", ci: ['W', 'U', 'B', 'G'], type: 'Legendary Creature — Phyrexian Angel Horror', keywords: ['Flying', 'Vigilance', 'Deathtouch', 'Lifelink', 'Proliferate'] },
  { name: 'Tymna the Weaver', ci: ['W', 'B'], type: 'Legendary Creature — Human Cleric', keywords: ['Lifelink', 'Partner'], oracle: 'Lifelink\nPartner' },
  { name: 'Thrasios, Triton Hero', ci: ['U', 'G'], type: 'Legendary Creature — Merfolk Wizard', keywords: ['Partner'], oracle: 'Partner' },
  { name: 'Wilson, Refined Grizzly', ci: ['G'], type: 'Legendary Creature — Bear Warrior', keywords: ['Choose a background', 'Reach', 'Trample', 'Ward'], oracle: 'Choose a Background' },
  { name: 'Raised by Giants', ci: ['G'], type: 'Legendary Enchantment — Background', keywords: [] },
  { name: 'Pir, Imaginative Rascal', ci: ['G'], type: 'Legendary Creature — Human', keywords: ['Partner with'], oracle: 'Partner with Toothy, Imaginary Friend (When this creature enters, target player may put Toothy into their hand from their library, then shuffle.)' },
  { name: 'Toothy, Imaginary Friend', ci: ['U'], type: 'Legendary Creature — Illusion', keywords: ['Partner with'], oracle: 'Partner with Pir, Imaginative Rascal (When this creature enters, target player may put Pir into their hand from their library, then shuffle.)' },
  { name: 'Krenko, Mob Boss', ci: ['R'], type: 'Legendary Creature — Goblin Warrior', keywords: [] },
  { name: "Yuriko, the Tiger's Shadow", ci: ['U', 'B'], type: 'Legendary Creature — Human Ninja', keywords: ['Ninjutsu'] },
];
const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
function cardJson(c) {
  return {
    object: 'card', id: slug(c.name), name: c.name, color_identity: c.ci, keywords: c.keywords, type_line: c.type,
    oracle_text: c.oracle || '', artist: 'Test Artist',
    image_uris: { art_crop: `https://cards.scryfall.io/art_crop/${slug(c.name)}.png`, small: `https://cards.scryfall.io/small/${slug(c.name)}.png` },
  };
}
function scryfallSearch(q) {
  q = q.toLowerCase();
  let pool = CARDS;
  if (q.includes('t:background')) pool = CARDS.filter(c => c.type.includes('Background'));
  else if (q.includes('keyword:partner')) pool = CARDS.filter(c => c.keywords.includes('Partner'));
  else if (/!"[^"]+"/.test(q)) { const exact = q.match(/!"([^"]+)"/)[1]; pool = CARDS.filter(c => c.name.toLowerCase() === exact); }
  else pool = CARDS.filter(c => !c.type.includes('Background'));
  const words = q.replace(/\S*:"[^"]*"|\S*:\S+|!"[^"]*"/g, '').split(/\s+/).filter(w => w && !w.startsWith('-'));
  return pool.filter(c => words.every(w => c.name.toLowerCase().includes(w)));
}
// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#888"/></svg>';

/**
 * Route every outside request the app makes to local fakes.
 * soundFiles: names returned for the repository's sounds/ folder (null = folder missing).
 */
async function mockNetwork(context, { soundFiles = null, scryfallDown = false } = {}) {
  await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('https://api.scryfall.com/**', async r => {
    if (scryfallDown) return r.abort();
    const q = new URL(r.request().url()).searchParams.get('q') || '';
    const data = scryfallSearch(q).map(cardJson);
    if (!data.length) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"object":"error","code":"not_found"}' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ object: 'list', data }) });
  });
  await context.route('https://cards.scryfall.io/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await context.route('https://svgs.scryfall.io/**', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }));
  await context.route('https://api.github.com/**', r => {
    if (soundFiles == null) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
    const list = soundFiles.map(name => ({ type: 'file', name })).concat([{ type: 'file', name: 'README.md' }]);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) });
  });
}

// ---------------------------------------------------------------------------
// Seeded data
// ---------------------------------------------------------------------------
const NAMES = ['Alex', 'Sam', 'Jo', 'Riley', 'Casey', 'Morgan'];
const DECKS = [
  ["Atraxa, Praetors' Voice", ['W', 'U', 'B', 'G'], ['Counters']],
  ['Krenko, Mob Boss', ['R'], ['Tokens', 'Aggro']],
  ['Wilson, Refined Grizzly', ['G'], ['Voltron']],
  ["Yuriko, the Tiger's Shadow", ['U', 'B'], ['Typal']],
  ['Tymna the Weaver', ['W', 'B'], ['Combo']],
  ['Thrasios, Triton Hero', ['U', 'G'], ['Combo']],
];
function basePlayers(n = 4) { return NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name, color: i, created: 0 })); }
function baseDecks(n = 4) {
  return DECKS.slice(0, n).map(([name, ci, tags], i) => ({
    id: `d${i}`, playerId: `p${i}`, name: '', tags, created: 0, retired: false,
    commanders: [{ name, id: slug(name), ci, art: '', img: '', artist: '' }],
  }));
}
/** A finished game. winner = seat index; times = [avgSeconds, longestSeconds] per seat (optional). */
function makeGame(i, { season = 's1', ended, winner = 0, n = 4, turns = 8, method = 'Combo', times } = {}) {
  const end = ended || Date.now() - (30 - i) * DAY;
  return {
    id: `g${i}`, seasonId: season, started: end - 3600000, ended: end, turns, format: 'commander', startingLife: 40, firstIndex: 0,
    seats: Array.from({ length: n }, (_, k) => {
      const t = times && times[k];
      return {
        playerId: `p${k}`, deckId: `d${k}`, seat: k + 1, order: k + 1, finalLife: k === winner ? 20 : 0, poison: 0, maxCmd: 0,
        outOnTurn: k === winner ? null : turns - 1, won: k === winner,
        turnsTaken: t ? 2 : 0, totalTurnSeconds: t ? t[0] * 2 : 0, longestTurnSeconds: t ? t[1] : 0,
      };
    }),
    winnerPlayerId: winner == null ? null : `p${winner}`, method,
  };
}
function makeState(over = {}) {
  const n = over.n || 4;
  return Object.assign({
    v: 2, players: basePlayers(n), decks: baseDecks(n),
    seasons: [{ id: 's1', name: 'Season 1', start: Date.now() - 90 * DAY, end: null }],
    games: [], live: null,
    setup: { format: 'commander', life: 40, seats: basePlayers(n).map((p, i) => ({ playerId: p.id, deckId: `d${i}`, color: i })) },
    settings: { sound: false, turnLimit: 180, alertRepeat: 60, alertHere: false, backupReminder: true, showTurnTimes: true, alertSound: 'auto' },
    ui: { season: 's1' }, lastBackup: Date.now(),
  }, over);
}
/** Put state into localStorage before the app loads (once per tab, so reloads keep the app's own saves). */
async function seed(page, state) {
  await page.addInitScript(([key, json]) => {
    if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1'); localStorage.setItem(key, json); }
  }, [KEY, JSON.stringify(state)]);
}
async function stored(page) { return page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY); }

/** Collect uncaught page errors; call expectNoErrors() at the end of a test. */
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { errors, expectNoErrors: () => expect(errors, 'uncaught errors in the page').toEqual([]) };
}

// ---------------------------------------------------------------------------
// Game table helpers
// ---------------------------------------------------------------------------
/** Start a game from the New game page using the seeded seats. */
async function startGame(page) {
  await page.goto('/#/new');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('.table')).toBeVisible();
}
const panel = (page, name) => page.locator('.panel').filter({ has: page.locator('.who b', { hasText: new RegExp(`^${name}$`) }) });
const life = (page, name) => panel(page, name).locator('.life');
async function tap(page, name, which, times = 1) {
  const b = panel(page, name).locator(which === '+' ? '.tap.plus' : '.tap.minus');
  for (let i = 0; i < times; i++) { await b.dispatchEvent('pointerdown', { pointerId: 1 }); await b.dispatchEvent('pointerup', { pointerId: 1 }); }
}
const activeName = page => page.locator('.turninfo b');

module.exports = {
  KEY, DAY, CARDS, mockNetwork, makeState, makeGame, basePlayers, baseDecks, seed, stored, watchErrors,
  startGame, panel, life, tap, activeName,
};
