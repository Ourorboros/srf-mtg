/* ASD-MTG: Commander life counter, game log and pod stats. */
(() => {
'use strict';

// =====================================================================
// Constants & helpers
// =====================================================================
const KEY = 'dialcounter.v2';
const APP_VERSION = window.APP_VERSION || 'dev';
const REPO_URL = 'https://github.com/Ourorboros/srf-mtg';

// Six player colours, as far apart as possible both on screen and on the puck's LED ring:
// the three primaries and three secondaries. A table never repeats one (max 6 players).
const PALETTE = [
  { name: 'Red',     css: '#b3261e', led: [255, 0, 0] },
  { name: 'Blue',    css: '#2a3fd0', led: [0, 0, 255] },
  { name: 'Green',   css: '#1e8a3c', led: [0, 255, 0] },
  { name: 'Magenta', css: '#a62a96', led: [255, 0, 200] },
  { name: 'Yellow',  css: '#b08a00', led: [255, 170, 0] },
  { name: 'Cyan',    css: '#0b9a9a', led: [0, 220, 255] },
];
const FORMATS = {
  commander: { title: 'Commander', life: 40 },
  standard:  { title: 'Standard',  life: 20 },
  custom:    { title: 'Custom',    life: 30 },
};
const ARCHETYPES = ['Aggro', 'Aristocrats', 'Artifacts', 'Big Mana', 'Blink', 'Burn', 'Combo', 'Control', 'Counters',
  'Discard', 'Enchantress', 'Equipment', 'Group Hug', 'Group Slug', 'Lands', 'Lifegain', 'Midrange', 'Mill',
  'Reanimator', 'Sacrifice', 'Spellslinger', 'Stax', 'Theft', 'Tokens', 'Treasure', 'Typal', 'Voltron'];
const METHODS = ['Combat damage', 'Commander damage', 'Combo', 'Drain', 'Burn', 'Poison', 'Mill', 'Alt win con', 'Concession'];
const COLOR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const GUILDS = {
  '': 'Colorless', W: 'Mono-White', U: 'Mono-Blue', B: 'Mono-Black', R: 'Mono-Red', G: 'Mono-Green',
  WU: 'Azorius', UB: 'Dimir', BR: 'Rakdos', RG: 'Gruul', WG: 'Selesnya', WB: 'Orzhov', UR: 'Izzet', BG: 'Golgari', WR: 'Boros', UG: 'Simic',
  WUB: 'Esper', UBR: 'Grixis', BRG: 'Jund', WRG: 'Naya', WUG: 'Bant', WBG: 'Abzan', URG: 'Temur', WBR: 'Mardu', WUR: 'Jeskai', UBG: 'Sultai',
  WUBR: 'Yore-Tiller', UBRG: 'Glint-Eye', WBRG: 'Dune-Brood', WURG: 'Ink-Treader', WUBG: 'Witch-Maw', WUBRG: 'Five-Color',
};
const WUBRG = 'WUBRG';

const DELETABLE = ['games', 'players', 'decks', 'seasons'];
const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const pal = i => PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length];
const signed = n => n > 0 ? '+' + n : n < 0 ? '−' + (-n) : '0';
const pct = (w, g) => g ? Math.round((w / g) * 100) + '%' : '—';
const clock = s => {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};
// Turn-time summary for a finished game seat, or for a player in the live game.
const seatTimes = s => s && s.turnsTaken > 0 ? { n: s.turnsTaken, avg: s.totalTurnSeconds / s.turnsTaken, longest: s.longestTurnSeconds || 0 } : null;
const timesText = t => t ? `avg ${clock(t.avg)} \u00b7 longest ${clock(t.longest)}` : '';
const showTimes = () => S.settings.showTurnTimes !== false;
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const fmtShort = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const ciKey = ci => WUBRG.split('').filter(c => (ci || []).includes(c)).join('');

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'style') e.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, String(v));
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}
const SVGNS = 'http://www.w3.org/2000/svg';
const ICONS = {
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  dice: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01',
  next: 'M5 12h13m-5-6 6 6-6 6', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  sliders: 'M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M1 14h6m2-6h6m2 8h6', crown: 'M3 18h18l-2-10-5 4-2-6-2 6-5-4z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z', shield: 'M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  heart: 'M12 20s-7-4.4-9.3-8.6C1 8 3 4.5 6.5 4.5c2 0 3.4 1.2 4.5 2.6 1.1-1.4 2.5-2.6 4.5-2.6C19 4.5 21 8 19.3 11.4 17 15.6 12 20 12 20z',
  close: 'M6 6l12 12M18 6 6 18',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  save: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2', plus: 'M12 5v14M5 12h14', home: 'M3 11l9-8 9 8v10H3z',
};
function icon(name, filled) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('d', ICONS[name]); p.setAttribute('fill', filled ? 'currentColor' : 'none');
  p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2');
  p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  s.append(p);
  return s;
}
function pips(ci) {
  const box = el('span', { class: 'pips', 'aria-label': 'Colour identity: ' + (GUILDS[ciKey(ci)] || ciKey(ci)) });
  const k = ciKey(ci) || 'C';
  for (const c of k.split('')) {
    const img = el('img', { src: `https://svgs.scryfall.io/card-symbols/${c}.svg`, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => {
      const fall = { W: '#f8f1d6', U: '#3b82c4', B: '#3d3540', R: '#d4553b', G: '#3c8a52', C: '#b9b4ab' };
      img.replaceWith(el('i', { style: `background:${fall[c] || '#888'}` }));
    });
    box.append(img);
  }
  return box;
}
function avatar(p) {
  return el('span', { class: 'avatar', style: `background:${p ? pal(p.color).css : '#555'}`, 'aria-hidden': 'true', text: ((p && p.name) || '?').slice(0, 1).toUpperCase() });
}
function bgImg(src) {
  if (!src) return null;
  const i = el('img', { class: 'bgimg', src, alt: '', loading: 'lazy', decoding: 'async' });
  i.addEventListener('error', () => i.remove());
  return i;
}
function spark(values, w, h) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('width', w); s.setAttribute('height', h);
  s.setAttribute('class', 'spark'); s.setAttribute('aria-hidden', 'true');
  if (values.length > 1) {
    const max = 1, min = 0;
    const pts = values.map((v, i) => `${(i / (values.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 2 - (v - min) / (max - min) * (h - 4)).toFixed(1)}`);
    const pl = document.createElementNS(SVGNS, 'polyline');
    pl.setAttribute('points', pts.join(' ')); pl.setAttribute('fill', 'none');
    pl.setAttribute('stroke', '#e9c05b'); pl.setAttribute('stroke-width', '1.6'); pl.setAttribute('stroke-linejoin', 'round');
    s.append(pl);
    const last = pts[pts.length - 1].split(',');
    const dot = document.createElementNS(SVGNS, 'circle');
    dot.setAttribute('cx', last[0]); dot.setAttribute('cy', last[1]); dot.setAttribute('r', '2.4'); dot.setAttribute('fill', '#e9c05b');
    s.append(dot);
  }
  return s;
}
let toastTimer = null;
function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = el('div', { class: 'toast', role: 'status', text: msg });
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 3200);
}

// =====================================================================
// Saved data
// =====================================================================
function fresh() {
  const season = { id: uid(), name: 'Season 1', start: Date.now(), end: null };
  return {
    v: 2, players: [], decks: [], seasons: [season], games: [], live: null,
    setup: { format: 'commander', life: 40, seats: [] },
    settings: { sound: true, turnLimit: 180, alertRepeat: 60, alertHere: true, backupReminder: true, showTurnTimes: true, alertSound: 'auto' },
    ui: { season: season.id }, lastBackup: null,
    deviceId: uid(), deviceName: '', deleted: { games: {}, players: {}, decks: {}, seasons: {} },
  };
}
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; }
  const base = fresh();
  if (!d || typeof d !== 'object' || d.v !== 2) return base;
  const out = Object.assign(base, d);
  out.settings = Object.assign(fresh().settings, d.settings || {});
  out.setup = Object.assign(fresh().setup, d.setup || {});
  out.ui = Object.assign({ season: 'all' }, d.ui || {});
  for (const k of ['players', 'decks', 'seasons', 'games']) if (!Array.isArray(out[k])) out[k] = [];
  if (!out.seasons.length) out.seasons = fresh().seasons;
  if (!out.deviceId) out.deviceId = uid();
  out.deleted = Object.assign({ games: {}, players: {}, decks: {}, seasons: {} }, d.deleted || {});
  if (out.live && !Array.isArray(out.live.players)) out.live = null;
  return out;
}
let S = load();
let saveTimer = null;
function save(now) {
  clearTimeout(saveTimer);
  const write = () => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('Couldn’t save on this device. Storage may be full or blocked.'); }
  };
  if (now) write(); else saveTimer = setTimeout(write, 250);
}
window.addEventListener('pagehide', () => { commitAll(); save(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { commitAll(); save(true); } });
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

function forget(kind, id) { S.deleted[kind][id] = Date.now(); S[kind] = S[kind].filter(x => x.id !== id); }
const playerById = id => S.players.find(p => p.id === id);
const deckById = id => S.decks.find(d => d.id === id);
const currentSeason = () => S.seasons.find(s => !s.end) || S.seasons[S.seasons.length - 1];
const deckTitle = d => d ? (d.name || d.commanders.map(c => c.name).join(' / ') || 'Untitled deck') : 'No deck';
const commanderLine = d => d && d.commanders.length ? d.commanders.map(c => c.name).join(' / ') : '';
const deckArt = d => (d && d.commanders[0] && d.commanders[0].art) || '';
const deckCI = d => { const s = new Set(); if (d) for (const c of d.commanders) for (const x of (c.ci || [])) s.add(x); return [...s]; };

// =====================================================================
// Scryfall
// =====================================================================
const SF = {
  cache: new Map(),
  async search(q) {
    if (this.cache.has(q)) return this.cache.get(q);
    const url = 'https://api.scryfall.com/cards/search?order=edhrec&unique=cards&q=' + encodeURIComponent(q);
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (r.status === 404) { this.cache.set(q, []); return []; }
    if (!r.ok) throw new Error('Scryfall answered ' + r.status);
    const j = await r.json();
    const out = (j.data || []).slice(0, 24).map(c => this.card(c));
    this.cache.set(q, out);
    return out;
  },
  card(c) {
    const face = (c.card_faces && c.card_faces[0]) || {};
    const iu = c.image_uris || face.image_uris || {};
    const oracle = [c.oracle_text || '', ...(c.card_faces || []).map(f => f.oracle_text || '')].join('\n');
    return {
      id: c.id, name: c.name, ci: c.color_identity || [], type: c.type_line || face.type_line || '',
      art: iu.art_crop || '', img: iu.small || iu.normal || '', artist: c.artist || face.artist || '',
      pair: pairing(c, oracle),
    };
  },
};
function pairing(c, oracle) {
  const kw = (c.keywords || []).map(k => k.toLowerCase());
  const type = (c.type_line || '').toLowerCase();
  if (kw.includes('choose a background') || /choose a background/i.test(oracle)) return { label: 'Background', q: 't:background' };
  const m = oracle.match(/Partner with ([^\n(]+?)\s*(?:\(|\n|$)/);
  if (m) return { label: 'Partner', q: `!"${m[1].trim()}"`, exact: m[1].trim() };
  if (kw.includes('friends forever')) return { label: 'Friends forever', q: 'keyword:"friends forever"' };
  if (kw.includes("doctor's companion")) return { label: 'Doctor', q: 't:"time lord" t:doctor' };
  if (type.includes('time lord') && type.includes('doctor')) return { label: "Doctor's companion", q: 'keyword:"doctor\'s companion"' };
  if (kw.includes('partner')) return { label: 'Partner', q: 'keyword:partner -keyword:"partner with"' };
  if (type.includes('background')) return { label: 'Commander', q: 'is:commander o:"choose a background"' };
  return null;
}

// =====================================================================
// Stats
// =====================================================================
function seasonGames(sel) {
  const s = sel || S.ui.season;
  const gs = s === 'all' ? S.games : S.games.filter(g => g.seasonId === s);
  return gs.slice().sort((a, b) => a.ended - b.ended);
}
function seasonLabel(sel) {
  const s = sel || S.ui.season;
  if (s === 'all') return 'all time';
  const x = S.seasons.find(z => z.id === s);
  return x ? x.name : 'all time';
}
function playerStats(gs) {
  const m = new Map();
  for (const g of gs) for (const st of g.seats) {
    if (!m.has(st.playerId)) m.set(st.playerId, { id: st.playerId, games: 0, wins: 0, trend: [], decks: new Map(), last: 0, results: [] });
    const r = m.get(st.playerId);
    r.games++; if (st.won) r.wins++;
    r.trend.push(r.wins / r.games);
    r.results.push(!!st.won);
    r.last = Math.max(r.last, g.ended);
    if (st.deckId) r.decks.set(st.deckId, (r.decks.get(st.deckId) || 0) + 1);
  }
  for (const r of m.values()) {
    let best = null, n = 0;
    for (const [d, c] of r.decks) if (c > n) { n = c; best = d; }
    r.topDeck = best ? deckById(best) : null;
    let streak = 0;
    for (let i = r.results.length - 1; i >= 0 && r.results[i]; i--) streak++;
    r.streak = streak;
    const tags = new Map();
    for (const [d, c] of r.decks) { const dk = deckById(d); if (dk) for (const t of dk.tags || []) tags.set(t, (tags.get(t) || 0) + c); }
    r.tags = [...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
  }
  return [...m.values()].filter(r => playerById(r.id)).sort((a, b) => (b.wins - a.wins) || (b.wins / b.games - a.wins / a.games) || (b.games - a.games));
}
function deckStats(gs) {
  const m = new Map();
  for (const g of gs) for (const st of g.seats) {
    if (!st.deckId) continue;
    if (!m.has(st.deckId)) m.set(st.deckId, { id: st.deckId, games: 0, wins: 0, winTurns: [], last: 0 });
    const r = m.get(st.deckId);
    r.games++; if (st.won) { r.wins++; if (g.turns) r.winTurns.push(g.turns); }
    r.last = Math.max(r.last, g.ended);
  }
  return m;
}
function commanderStats(gs) {
  const m = new Map();
  for (const g of gs) for (const st of g.seats) {
    const d = deckById(st.deckId);
    if (!d || !d.commanders.length) continue;
    const key = commanderLine(d).toLowerCase();
    if (!m.has(key)) m.set(key, { key, name: commanderLine(d), ci: deckCI(d), art: deckArt(d), games: 0, wins: 0, winTurns: [], pilots: new Map(), tags: new Map() });
    const r = m.get(key);
    r.games++; if (st.won) { r.wins++; if (g.turns) r.winTurns.push(g.turns); }
    r.pilots.set(st.playerId, (r.pilots.get(st.playerId) || 0) + 1);
    for (const t of d.tags || []) r.tags.set(t, (r.tags.get(t) || 0) + 1);
  }
  for (const r of m.values()) {
    let best = null, n = 0;
    for (const [p, c] of r.pilots) if (c > n) { n = c; best = p; }
    r.topPilot = playerById(best);
    r.tagList = [...r.tags.keys()].slice(0, 3);
  }
  return [...m.values()];
}
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

// =====================================================================
// Sound
// =====================================================================
let audio = null;
function ensureAudio() {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch (e) { audio = null; }
}
function beep(freq, start, dur, vol, type) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type || 'sine'; o.frequency.value = freq;
  const t0 = audio.currentTime + start;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(audio.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
const click = () => { if (S.settings.sound) beep(1900, 0, 0.03, 0.07, 'triangle'); };
// ---------------------------------------------------------------------
// Over-time sounds: any .wav files in the site's sounds/ folder.
// GitHub Pages can't list a folder, so the list comes from the GitHub API
// (public repository), with sounds/sounds.json as a fallback.
// No .wav files there means the built-in chime plays instead.
// ---------------------------------------------------------------------
const SOUND_CACHE = 'asdmtg.sounds';
const Sounds = {
  list: null, buffers: new Map(), checked: false, busy: null,
  init() {
    try { const c = JSON.parse(localStorage.getItem(SOUND_CACHE) || 'null'); if (c && Array.isArray(c.files)) this.list = c.files; } catch (e) {}
    this.refresh();
  },
  refresh() {
    if (this.busy) return this.busy;
    this.busy = (async () => {
      let files = null;
      try {
        const m = REPO_URL.match(/github\.com\/([^/]+)\/([^/]+)/);
        const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}/contents/sounds?ref=main`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
        if (r.status === 404) files = [];
        else if (r.ok) files = (await r.json()).filter(f => f.type === 'file' && /\.wav$/i.test(f.name)).map(f => f.name);
      } catch (e) {}
      if (files == null) {
        try { const r = await fetch('sounds/sounds.json', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (Array.isArray(j)) files = j.filter(n => /\.wav$/i.test(n)); } } catch (e) {}
      }
      if (files != null) {
        files.sort((a, b) => a.localeCompare(b));
        this.list = files;
        try { localStorage.setItem(SOUND_CACHE, JSON.stringify({ files, at: Date.now() })); } catch (e) {}
      }
      this.checked = true; this.busy = null;
      for (const row of soundRows) if (row.isConnected) row._redraw();
      return this.list || [];
    })();
    return this.busy;
  },
  url: name => 'sounds/' + encodeURIComponent(name),
  async buffer(name) {
    if (this.buffers.has(name)) return this.buffers.get(name);
    if (!audio) return null;
    const r = await fetch(this.url(name));
    if (!r.ok) throw new Error('missing');
    const buf = await audio.decodeAudioData(await r.arrayBuffer());
    this.buffers.set(name, buf);
    return buf;
  },
  async play(name) {
    ensureAudio();
    try {
      const buf = await this.buffer(name);
      if (!buf) throw new Error('no audio');
      const src = audio.createBufferSource(), g = audio.createGain();
      g.gain.value = 0.9; src.buffer = buf; src.connect(g).connect(audio.destination); src.start();
      return true;
    } catch (e) { chime(); return false; }
  },
  // Which file the current setting points at, or null for the chime.
  pick() {
    const files = this.list || [], choice = S.settings.alertSound || 'auto';
    if (choice === 'chime' || !files.length) return null;
    if (choice !== 'auto' && files.includes(choice)) return choice;
    return files[Math.floor(Math.random() * files.length)];
  },
};
const soundRows = new Set();
function overTimeSound() { const f = Sounds.pick(); if (f) Sounds.play(f); else chime(); }
function soundRow() {
  const box = el('div');
  const draw = () => {
    box.textContent = '';
    const files = Sounds.list || [];
    const sel = el('select', { class: 'sel', 'aria-label': 'Over-time sound' },
      el('option', { value: 'auto', text: files.length ? `Random from sounds folder (${files.length})` : 'Sounds folder (empty, so the chime plays)' }),
      el('option', { value: 'chime', text: 'Built-in chime' }),
      files.map(f => el('option', { value: f, text: f.replace(/\.wav$/i, '') })));
    sel.value = S.settings.alertSound || 'auto';
    if (sel.value !== (S.settings.alertSound || 'auto')) sel.value = 'auto';
    sel.addEventListener('change', () => { S.settings.alertSound = sel.value; save(); ensureAudio(); overTimeSound(); });
    box.append(el('div', { class: 'row' }, el('span', { class: 'lab', text: 'Sound when a turn runs long' }),
      el('div', { class: 'chips', style: 'gap:8px' }, sel,
        el('button', { class: 'btn sm', type: 'button', onclick: () => { ensureAudio(); overTimeSound(); } }, 'Play'),
        el('button', { class: 'btn sm', type: 'button', onclick: async () => { toast('Checking the sounds folder…'); const f = await Sounds.refresh(); toast(f.length ? `Found ${f.length} sound${f.length === 1 ? '' : 's'}` : 'No .wav files in the sounds folder'); } }, 'Refresh'))),
      el('p', { class: 'hint', text: Sounds.checked || Sounds.list ? (files.length ? `Using .wav files from the sounds folder: ${files.join(', ')}.` : 'Add .wav files to the sounds folder of the GitHub repository and they’ll show up here. Until then, the chime plays.') : 'Checking the sounds folder…' }));
  };
  draw(); box._redraw = draw; soundRows.add(box);
  return box;
}
const chime = () => { beep(880, 0, 0.9, 0.25); beep(698.5, 0.32, 0.9, 0.25); beep(587.3, 0.64, 1.3, 0.28); };

// =====================================================================
// Live game engine
// =====================================================================
function liveTimes(g, p, now) {
  const done = (g.turnTimes || []).filter(t => t.id === p.id).map(t => t.seconds);
  const act = g.players[g.activeIndex];
  const cur = act && act.id === p.id && g.turnStarted ? Math.max(0, (now - g.turnStarted) / 1000) : null;
  if (!done.length && cur == null) return null;
  return { n: done.length, avg: done.length ? done.reduce((a, b) => a + b, 0) / done.length : null, longest: Math.max(0, ...done, cur || 0) };
}
const maxCmd = p => Math.max(0, ...Object.values(p.cmd || {}));
function outReason(g, p) {
  if (p.conceded) return 'Conceded';
  if (p.life <= 0) return 'Out of life';
  if (p.poison >= 10) return '10 poison';
  if (g.format === 'commander' && maxCmd(p) >= 21) return '21 commander damage';
  return null;
}
const alive = g => g.players.filter(p => !outReason(g, p));
const lastStanding = g => { const a = alive(g); return a.length === 1 ? a[0] : null; };
const turnStart = g => g.turnStarted || g.started;
const findP = id => S.live && S.live.players.find(p => p.id === id);
function logAdd(g, text) { g.log.push({ t: Date.now(), text }); if (g.log.length > 600) g.log.splice(0, g.log.length - 600); }
function refreshOuts(g) {
  for (const p of g.players) {
    const r = outReason(g, p);
    if (r && p.outOnTurn == null) { p.outOnTurn = g.turn; logAdd(g, `${p.name} is out: ${r}`); }
    else if (!r && p.outOnTurn != null) { p.outOnTurn = null; logAdd(g, `${p.name} is back in`); }
  }
}
let undoStack = [];
const pending = new Map();
function snapshot() { undoStack.push(JSON.stringify(S.live)); if (undoStack.length > 300) undoStack.shift(); }
function commit(id) {
  const pd = pending.get(id);
  if (!pd) return;
  clearTimeout(pd.timer); pending.delete(id);
  const g = S.live, p = findP(id);
  if (!g || !p) return;
  if (pd.delta) logAdd(g, `${p.name} ${signed(pd.delta)} life → ${p.life}`);
  refreshOuts(g); save(); updateGame();
}
function commitAll() { for (const id of [...pending.keys()]) commit(id); }
function mutate(text, fn) {
  commitAll();
  const g = S.live; if (!g) return;
  snapshot(); fn(g);
  if (text) logAdd(g, text);
  refreshOuts(g); save(); updateGame();
}
function adjustLife(id, delta) {
  const p = findP(id);
  if (!p || !delta) return;
  let pd = pending.get(id);
  if (!pd) { snapshot(); pd = { delta: 0, timer: null }; pending.set(id, pd); }
  p.life += delta; pd.delta += delta;
  clearTimeout(pd.timer);
  pd.timer = setTimeout(() => commit(id), 1500);
  click(); save(); updatePanel(id); updateControls(); refreshSheet();
}
function adjustCounter(id, key, label, delta) {
  const p = findP(id); if (!p) return;
  const nv = Math.max(0, (p[key] || 0) + delta);
  if (nv === (p[key] || 0)) return;
  mutate(`${p.name}: ${label} ${nv}`, () => { findP(id)[key] = nv; });
  click();
}
function commanderDamage(src, tgt, delta) {
  const t = findP(tgt), s = findP(src); if (!t || !s) return;
  const cur = (t.cmd && t.cmd[src]) || 0;
  const d = Math.max(-cur, delta); if (!d) return;
  mutate(`${t.name}: ${signed(d)} commander damage from ${s.name}`, () => {
    const tp = findP(tgt); tp.cmd = tp.cmd || {}; tp.cmd[src] = cur + d; tp.life -= d;
  });
  click();
}
function toggleConcede(id) { const p = findP(id); if (!p) return; const v = !p.conceded; mutate(null, () => { findP(id).conceded = v; }); }
function nextTurn() {
  const now = Date.now();
  mutate(null, g => {
    const n = g.players.length, prev = g.activeIndex;
    const secs = Math.max(0, (now - turnStart(g)) / 1000);
    g.turnTimes = g.turnTimes || [];
    if (g.players[prev]) g.turnTimes.push({ id: g.players[prev].id, seconds: secs });
    let i = prev;
    for (let k = 0; k < n; k++) { i = (i + 1) % n; if (!outReason(g, g.players[i])) break; }
    g.activeIndex = i; g.turn += 1; g.turnStarted = now;
    logAdd(g, `Turn ${g.turn}: ${g.players[i].name} (last turn ${clock(secs)})`);
  });
}
function randomFirst() {
  const g = S.live; if (!g) return;
  const i = Math.floor(Math.random() * g.players.length);
  mutate(`${g.players[i].name} goes first`, gg => { gg.activeIndex = i; gg.firstIndex = i; gg.turnStarted = Date.now(); });
}
let lastPuckPress = 0;
let passBtns = [];
let lastPass = 0;
// The side buttons and Next turn: ignore a second press within a second (two players tapping at once).
function passTurn() {
  if (!S.live) return;
  const now = Date.now();
  if (now - lastPass < 1000) return;
  lastPass = now; nextTurn();
}
function nextAliveIndex(g) {
  const n = g.players.length; let i = g.activeIndex;
  for (let k = 0; k < n; k++) { i = (i + 1) % n; if (!outReason(g, g.players[i])) return i; }
  return g.activeIndex;
}
function puckPressed() {
  if (!S.live) return;
  const now = Date.now();
  if (now - lastPuckPress < 1000) return;
  lastPuckPress = now; ensureAudio(); nextTurn();
}
function undo() {
  for (const pd of pending.values()) clearTimeout(pd.timer);
  pending.clear();
  const s = undoStack.pop(); if (!s) return;
  S.live = JSON.parse(s); save(); updateGame();
}
function startGame() {
  const st = S.setup;
  const seats = st.seats.filter(s => s.playerId);
  uniqueColours(seats);
  if (seats.length < 2) { toast('Pick at least two players.'); return; }
  const life = Math.max(1, Math.min(999, Math.round(Number(st.life) || 40)));
  const players = seats.map(s => {
    const p = playerById(s.playerId), d = deckById(s.deckId);
    return {
      id: uid(), playerId: p.id, deckId: d ? d.id : null, name: p.name,
      deckName: d ? (commanderLine(d) || deckTitle(d)) : '', art: deckArt(d),
      color: s.color != null ? s.color : p.color,
      life, poison: 0, energy: 0, experience: 0, cmd: {}, conceded: false, outOnTurn: null,
    };
  });
  S.live = { id: uid(), format: st.format, startingLife: life, players, started: Date.now(), turn: 1, activeIndex: 0, firstIndex: 0, log: [], turnStarted: null, turnTimes: [] };
  logAdd(S.live, `${FORMATS[st.format].title} game started at ${life} life`);
  undoStack = []; pending.clear();
  save(true);
  go('#/play');
}
function finishGame(winnerSeatId, method) {
  commitAll();
  const g = S.live; if (!g) return;
  const now = Date.now();
  const times = (g.turnTimes || []).slice();
  const act = g.players[g.activeIndex];
  if (act) times.push({ id: act.id, seconds: Math.max(0, (now - turnStart(g)) / 1000) });
  const n = g.players.length;
  const seats = g.players.map((p, i) => {
    const mine = times.filter(t => t.id === p.id).map(t => t.seconds);
    return {
      playerId: p.playerId, deckId: p.deckId, seat: i + 1, order: ((i - (g.firstIndex || 0) + n) % n) + 1,
      finalLife: p.life, poison: p.poison, maxCmd: maxCmd(p), outOnTurn: p.outOnTurn, won: p.id === winnerSeatId,
      turnsTaken: mine.length, totalTurnSeconds: Math.round(mine.reduce((a, b) => a + b, 0)),
      longestTurnSeconds: Math.round(mine.length ? Math.max(...mine) : 0),
    };
  });
  const winner = g.players.find(p => p.id === winnerSeatId);
  S.games.push({
    device: S.deviceId,
    id: g.id, seasonId: currentSeason().id, started: g.started, ended: now, turns: g.turn, format: g.format,
    startingLife: g.startingLife, firstIndex: g.firstIndex || 0, seats, winnerPlayerId: winner ? winner.playerId : null, method: method || null,
  });
  closeGame();
  toast('Game saved');
}
function closeGame() {
  for (const pd of pending.values()) clearTimeout(pd.timer);
  pending.clear(); undoStack = []; S.live = null;
  save(true); Puck.update(PUCK_OFF);
  go('#/');
}

// Turn clock, puck state, alerts
const turnElapsed = now => S.live ? Math.max(0, (now - turnStart(S.live)) / 1000) : 0;
const overTime = now => S.settings.turnLimit > 0 && turnElapsed(now) >= S.settings.turnLimit;
const PUCK_OFF = [0, 0, 0, 0, 0];
function puckState(now) {
  const g = S.live, p = g && g.players[g.activeIndex];
  if (!p) return PUCK_OFF;
  const [r, gr, b] = pal(p.color).led;
  if (!overTime(now)) return [r, gr, b, 1, 0];
  const over = turnElapsed(now) - S.settings.turnLimit;
  const n = S.settings.alertRepeat > 0 ? Math.floor(over / S.settings.alertRepeat) + 1 : 1;
  return [r, gr, b, 2, (n % 255) || 1];
}
let lastLocalAlert = 0;
setInterval(() => {
  if (!S.live) return;
  const now = Date.now(), st = puckState(now);
  Puck.update(st);
  const a = st[3] === 2 ? st[4] : 0;
  if (a && a !== lastLocalAlert && S.settings.alertHere) overTimeSound();
  lastLocalAlert = a;
  updateClocks(now);
}, 500);
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock && !document.hidden) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.live && route().name === 'play') keepAwake(true); });

// =====================================================================
// Turn Puck over Wi-Fi
// The puck and this app both connect to an MQTT relay ("broker", e.g. a free
// EMQX Serverless or HiveMQ Cloud account) and talk through it. Topics, for puck code ABC123:
//   asdmtg/puck/ABC123/status  puck -> app  "online" / "offline" (retained, last will)
//   asdmtg/puck/ABC123/press   puck -> app  press counter, e.g. "17"
//   asdmtg/puck/ABC123/state   app -> puck  "r,g,b,mode,alert" (retained)
//        mode 0 = no game, 1 = turn running, 2 = over time; alert goes up each time the puck should alert
// Broker login details are kept on this device only, never in backups.
// =====================================================================
const PUCK_KEY = 'asdmtg.puck';
const puckConfig = () => { try { return Object.assign({ url: '', user: '', pass: '', code: '', enabled: false }, JSON.parse(localStorage.getItem(PUCK_KEY) || '{}')); } catch (e) { return { url: '', user: '', pass: '', code: '', enabled: false }; } };
const savePuckConfig = c => { try { localStorage.setItem(PUCK_KEY, JSON.stringify(c)); } catch (e) {} };
const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
function brokerUrl(s) {
  s = String(s || '').trim();
  if (!s) return '';
  if (/^wss?:\/\//i.test(s)) return s;
  s = s.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  if (s.includes(':')) {
    // A pasted MQTT port (8883) isn't the WebSocket one: drop it and use the relay's WebSocket port.
    const [host, port] = s.split(':');
    if (port !== '8883' && port !== '1883') return `wss://${s}/mqtt`;
    s = host;
  }
  // Secure WebSocket ports: EMQX Serverless uses 8084, HiveMQ Cloud 8884.
  const port = /\.emqxsl\.(com|cn)$/i.test(s) ? 8084 : 8884;
  return `wss://${s}:${port}/mqtt`;
}

// A small MQTT 3.1.1 client over WebSocket: just what the puck needs (QoS 0).
class MiniMqtt {
  constructor({ url, clientId, user, pass, will, onMessage, onState }) {
    Object.assign(this, { url, clientId, user, pass, will, onMessage, onState });
    this.ws = null; this.buf = new Uint8Array(0); this.ping = null; this.pid = 1; this.ready = false; this.closed = false;
  }
  static str(s) { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; }
  static len(n) { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d); } while (n > 0); return out; }
  packet(type, body) { return new Uint8Array([type, ...MiniMqtt.len(body.length), ...body]); }
  open() {
    let ws;
    try { ws = new WebSocket(this.url, ['mqtt']); } catch (e) { this.onState('error', 'That relay address doesn’t look right.'); return; }
    this.ws = ws; ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      let flags = 0x02; const body = [...MiniMqtt.str('MQTT'), 4, 0, 0, 30];
      const payload = [...MiniMqtt.str(this.clientId)];
      if (this.will) { flags |= 0x04 | (this.will.retain ? 0x20 : 0); payload.push(...MiniMqtt.str(this.will.topic), ...MiniMqtt.str(this.will.payload)); }
      if (this.user) { flags |= 0x80; payload.push(...MiniMqtt.str(this.user)); }
      if (this.pass) { flags |= 0x40; payload.push(...MiniMqtt.str(this.pass)); }
      body[7] = flags;
      ws.send(this.packet(0x10, [...body, ...payload]));
    };
    ws.onmessage = e => this.read(new Uint8Array(e.data));
    ws.onerror = () => {};
    ws.onclose = () => { clearInterval(this.ping); const was = this.ready; this.ready = false; if (!this.closed) this.onState(was ? 'dropped' : 'unreachable'); };
  }
  read(chunk) {
    const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
    for (;;) {
      if (this.buf.length < 2) return;
      let mult = 1, len = 0, i = 1, d;
      do { if (i >= this.buf.length) return; d = this.buf[i++]; len += (d & 127) * mult; mult *= 128; } while (d & 128);
      if (this.buf.length < i + len) return;
      const type = this.buf[0], body = this.buf.slice(i, i + len);
      this.buf = this.buf.slice(i + len);
      this.handle(type, body);
    }
  }
  handle(type, body) {
    const kind = type >> 4;
    if (kind === 2) {                                   // CONNACK
      if (body[1] === 0) { this.ready = true; this.ping = setInterval(() => this.send(new Uint8Array([0xC0, 0])), 25000); this.onState('ready'); }
      else { this.closed = true; this.onState('refused', body[1]); try { this.ws.close(); } catch (e) {} }
    } else if (kind === 3) {                            // PUBLISH
      const tl = (body[0] << 8) | body[1];
      const topic = new TextDecoder().decode(body.slice(2, 2 + tl));
      let p = 2 + tl; if ((type >> 1) & 3) p += 2;
      this.onMessage(topic, new TextDecoder().decode(body.slice(p)));
    }
  }
  send(bytes) { if (this.ws && this.ws.readyState === 1) { this.ws.send(bytes); return true; } return false; }
  subscribe(topic) { const id = this.pid++; return this.send(this.packet(0x82, [id >> 8, id & 255, ...MiniMqtt.str(topic), 0])); }
  publish(topic, payload, retain) { return this.ready && this.send(this.packet(0x30 | (retain ? 1 : 0), [...MiniMqtt.str(topic), ...new TextEncoder().encode(payload)])); }
  close() { this.closed = true; clearInterval(this.ping); try { this.send(new Uint8Array([0xE0, 0])); this.ws && this.ws.close(); } catch (e) {} }
}

const Puck = {
  status: 'off', detail: '', client: null, desired: PUCK_OFF, sent: null, lastCount: null, retries: 0, timer: null,
  label() {
    return {
      off: 'Not set up', connecting: 'Connecting to the relay…', waiting: 'Waiting for the puck. Is it switched on?',
      connected: 'Connected', reconnecting: 'Reconnecting…', error: this.detail || 'Couldn’t connect',
    }[this.status] || this.status;
  },
  set(s, detail) { this.status = s; this.detail = detail || ''; updateControls(); refreshSheet(); for (const row of puckRows) if (row.isConnected) row._redraw(); },
  topic(part) { return `asdmtg/puck/${normCode(puckConfig().code)}/${part}`; },
  start() {
    const c = puckConfig();
    this.stop(true);
    if (!c.enabled || !c.url || !normCode(c.code)) { this.set('off'); return; }
    this.set(this.retries ? 'reconnecting' : 'connecting');
    const client = new MiniMqtt({
      url: brokerUrl(c.url), user: c.user, pass: c.pass, clientId: 'asdmtg-app-' + Math.random().toString(36).slice(2, 10),
      // If this app vanishes mid-game, the relay tells the puck to go dark.
      will: { topic: this.topic('state'), payload: PUCK_OFF.join(','), retain: true },
      onMessage: (topic, msg) => this.onMessage(topic, msg),
      onState: (st, code) => this.onClientState(client, st, code),
    });
    this.client = client; this.sent = null; this.lastCount = null;
    client.open();
  },
  stop(quiet) {
    clearTimeout(this.timer);
    if (this.client) { const c = this.client; this.client = null; if (c.ready) c.publish(this.topic('state'), PUCK_OFF.join(','), true); c.close(); }
    if (!quiet) this.set('off');
  },
  onClientState(client, st, code) {
    if (client !== this.client) return;
    if (st === 'ready') {
      this.retries = 0;
      client.subscribe(this.topic('status')); client.subscribe(this.topic('press'));
      this.set('waiting'); this.push();
    } else if (st === 'refused') {
      this.client = null;
      this.set('error', code === 4 || code === 5 ? 'The relay refused the username or password.' : 'The relay refused the connection.');
    } else if (st === 'error') {
      this.client = null; this.set('error', code);
    } else {                                            // dropped or unreachable: try again
      this.client = null; this.retries++;
      if (st === 'unreachable' && this.retries === 1 && !navigator.onLine) this.set('error', 'This device is offline.');
      else this.set(this.retries > 3 && st === 'unreachable' ? 'error' : 'reconnecting', st === 'unreachable' && this.retries > 3 ? 'Can’t reach the relay. Check the address and the internet connection.' : '');
      this.timer = setTimeout(() => this.start(), Math.min(15000, 1000 * this.retries));
    }
  },
  onMessage(topic, msg) {
    if (topic === this.topic('status')) { this.set(msg.trim() === 'online' ? 'connected' : 'waiting'); if (this.status === 'connected') { this.sent = null; this.push(); } }
    else if (topic === this.topic('press')) {
      if (this.status !== 'connected') this.set('connected');
      const n = msg.trim();
      if (!n || n === this.lastCount) return;
      this.lastCount = n; puckPressed();
    }
  },
  update(state) { this.desired = state; this.push(); },
  push() {
    if (!this.client || !this.client.ready) return;
    const want = this.desired.join(',');
    if (this.sent === want) return;
    if (this.client.publish(this.topic('state'), want, true)) this.sent = want;
  },
};
window.addEventListener('online', () => { if (puckConfig().enabled && Puck.status !== 'connected' && Puck.status !== 'waiting') { Puck.retries = 0; Puck.start(); } });

// =====================================================================
// Router & chrome
// =====================================================================
const app = document.getElementById('app');
function route() {
  const h = (location.hash || '#/').slice(2).split('/');
  return { name: h[0] || 'home', id: h[1] ? decodeURIComponent(h[1]) : null };
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
window.addEventListener('hashchange', render);

const NAV = [['home', 'Overview', '#/'], ['new', 'New game', '#/new'], ['players', 'Players', '#/players'], ['decks', 'Decks', '#/decks'],
  ['commanders', 'Commanders', '#/commanders'], ['games', 'Games', '#/games'], ['stats', 'Stats', '#/stats']];
function header(active) {
  const nav = el('nav', { class: 'nav', 'aria-label': 'Sections' },
    NAV.map(([k, label, href]) => el('a', { href, 'aria-current': (active === k || (active === 'player' && k === 'players') || (active === 'deck' && k === 'decks')) ? 'page' : null }, label)));
  const sel = el('select', { class: 'sel', 'aria-label': 'Season' },
    el('option', { value: 'all', text: 'All time' }),
    S.seasons.slice().reverse().map(s => el('option', { value: s.id, text: s.name + (s.end ? '' : ' (current)') })));
  sel.value = S.ui.season;
  if (sel.value !== S.ui.season) { S.ui.season = 'all'; sel.value = 'all'; }
  sel.addEventListener('change', () => { S.ui.season = sel.value; save(); render(); });
  return el('header', { class: 'hdr' }, el('div', { class: 'hdr-in' },
    el('a', { class: 'logo', href: '#/', 'aria-label': 'ASD-MTG home' }, el('img', { class: 'logo-ic', src: 'icon-192.png', alt: '' }), el('span', { class: 'logo-t' }, el('b', { text: 'ASD-MTG' }), el('small', { text: 'MTG Stats Tracker' }))),
    nav,
    el('div', { class: 'hdr-tools' }, el('span', { class: 'lbl-tiny', text: 'Season' }), sel,
      el('button', { class: 'btn hbtn' + (backupDue() ? ' due' : ''), type: 'button', onclick: backup, title: 'Save a backup', 'aria-label': backupDue() ? 'Save backup (one is due)' : 'Save backup' }, icon('save'), el('span', { class: 'lbl', text: 'Backup' })),
      el('a', { class: 'btn hbtn', href: '#/settings', 'aria-current': active === 'settings' ? 'page' : null, title: 'Settings', 'aria-label': 'Settings' }, icon('gear'), el('span', { class: 'lbl', text: 'Settings' })))));
}
function footer() {
  return el('p', { class: 'sitefoot' }, 'Card images and data courtesy of ', el('a', { href: 'https://scryfall.com', target: '_blank', rel: 'noopener' }, 'Scryfall'),
    '. Not affiliated with Wizards of the Coast. Your games are stored in this browser on this device. ', el('a', { href: REPO_URL + '/blob/main/CHANGELOG.md', target: '_blank', rel: 'noopener' }, 'Version ' + APP_VERSION));
}
function pagehead(title, sub, ...actions) {
  return el('div', { class: 'pagehead' }, el('h1', { text: title }), sub ? el('p', { text: sub }) : null, actions.length ? el('div', { class: 'act' }, actions) : null);
}

function render() {
  closeSheet();
  panels.clear(); ctl = null;
  app.textContent = '';
  const r = route();
  if (r.name === 'play') {
    if (!S.live) { go('#/'); return; }
    renderTable(); keepAwake(true);
    return;
  }
  keepAwake(false);
  app.append(header(r.name));
  const wrap = el('main', { class: 'wrap' });
  const pages = { home: pageHome, new: pageNew, players: pagePlayers, player: pagePlayer, decks: pageDecks, deck: pageDeck, commanders: pageCommanders, games: pageGames, stats: pageStats, settings: pageSettings };
  let name = r.name;
  if (name === 'players' && r.id) name = 'player';
  if (name === 'decks' && r.id) name = 'deck';
  (pages[name] || pageHome)(wrap, r.id);
  app.append(wrap, footer());
  window.scrollTo(0, 0);
}

// =====================================================================
// Pages
// =====================================================================
function resumeBand() {
  if (!S.live) return null;
  return el('div', { class: 'cta' }, el('p', {}, el('b', { text: 'A game is in progress. ' }), `Turn ${S.live.turn}, ${S.live.players.length} players.`),
    el('a', { class: 'btn gold', href: '#/play' }, 'Back to the game'));
}

// ---------- Overview ----------
function pageHome(w) {
  const gs = seasonGames();
  const rb = resumeBand(); if (rb) w.append(rb);
  const bb = backupBand(); if (bb) w.append(bb);
  const ps = playerStats(gs);
  if (!S.games.length) {
    w.append(el('div', { class: 'cta' }, el('p', {}, el('b', { text: 'Welcome. ' }), 'Add your playgroup and their decks, then start a game. Stats build up as you log games.'),
      el('a', { class: 'btn gold', href: '#/new' }, 'Start a new game')));
  } else if (!S.live) {
    w.append(el('div', { class: 'cta' }, el('p', { text: `${gs.length} game${gs.length === 1 ? '' : 's'} in ${seasonLabel()}. Ready for another?` }), el('a', { class: 'btn gold', href: '#/new' }, 'Start a new game')));
  }
  // Hero: top three
  if (ps.length) {
    const hero = el('section', { class: 'hero', 'aria-label': 'Leaders' });
    ps.slice(0, 3).forEach((r, i) => {
      const p = playerById(r.id), d = r.topDeck;
      const card = el('a', { class: 'art', href: '#/players/' + encodeURIComponent(r.id) }, bgImg(deckArt(d)),
        el('span', { class: 'kick', text: i === 0 ? (S.ui.season === 'all' ? 'All-time leader' : 'Season leader') : (i === 1 ? '2nd' : '3rd') }),
        el('span', { class: 'who', text: p.name }),
        el('span', { class: 'sub', text: i === 0 ? `${r.wins} wins in ${r.games} games · ${pct(r.wins, r.games)}${d ? ' · most played ' + (commanderLine(d) || deckTitle(d)) : ''}` : `${r.wins}–${r.games - r.wins} · ${pct(r.wins, r.games)}` }));
      if (d && d.commanders[0] && d.commanders[0].artist) card.append(el('span', { class: 'credit', text: 'Art: ' + d.commanders[0].artist }));
      hero.append(card);
    });
    w.append(hero);
  }
  // Tiles
  const last = gs[gs.length - 1];
  const sameDay = last ? gs.filter(g => dayKey(g.ended) === dayKey(last.ended)) : [];
  const lastWinner = last && playerById(last.winnerPlayerId);
  const hot = ps.slice().sort((a, b) => b.streak - a.streak)[0];
  const cmdCount = new Set(gs.flatMap(g => g.seats.map(s => { const d = deckById(s.deckId); return d ? commanderLine(d).toLowerCase() : null; })).filter(Boolean)).size;
  w.append(el('section', { class: 'tiles' },
    el('div', { class: 'tile' }, el('b', { class: 'num', text: gs.length }), el('span', { class: 'k', text: 'Games logged' }), el('span', { class: 's', text: seasonLabel() })),
    el('div', { class: 'tile' }, el('b', { class: 'num', text: ps.length || S.players.length }), el('span', { class: 'k', text: 'Players' }), el('span', { class: 's', text: `${cmdCount} commanders piloted` })),
    el('div', { class: 'tile' }, el('b', { text: last ? fmtShort(last.ended) : '—' }), el('span', { class: 'k', text: 'Last played' }),
      el('span', { class: 's', text: last ? `${sameDay.length} game${sameDay.length === 1 ? '' : 's'}${lastWinner ? ' · won by ' + lastWinner.name : ''}` : 'No games yet' })),
    el('div', { class: 'tile' }, el('b', { class: 'num' + (hot && hot.streak > 1 ? ' ok' : ''), text: hot ? hot.streak : 0 }), el('span', { class: 'k', text: 'Hot streak' }),
      el('span', { class: 's', text: hot && hot.streak > 0 ? `${playerById(hot.id).name} — wins in a row` : 'Nobody on a run' }))));
  // Standings
  const sec = el('section', { class: 'band' }, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'Standings' }), el('p', { text: 'Sorted by wins' }),
    el('a', { class: 'act muted', href: '#/games' }, 'Full game log ↗')));
  if (!ps.length) sec.append(el('p', { class: 'empty', text: 'No games in this season yet.' }));
  else {
    const tb = el('tbody');
    for (const r of ps) {
      const p = playerById(r.id);
      const tr = el('tr', { class: 'link', tabindex: '0', onclick: () => go('#/players/' + encodeURIComponent(r.id)), onkeydown: e => { if (e.key === 'Enter') go('#/players/' + encodeURIComponent(r.id)); } },
        el('td', {}, el('span', { class: 'pcell' }, avatar(p), el('b', { text: p.name }))),
        el('td', { class: 'r num', text: `${r.wins}–${r.games - r.wins}` }),
        el('td', { class: 'r num muted hide-s', text: r.games }),
        el('td', { class: 'r num', style: 'font-weight:700', text: pct(r.wins, r.games) }),
        el('td', { class: 'hide-s' }, spark(r.trend, 80, 26)));
      tb.append(tr);
    }
    sec.append(el('div', { class: 'pad scroll' }, el('table', { class: 'tbl' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Player' }), el('th', { class: 'r', text: 'W–L' }), el('th', { class: 'r hide-s', text: 'Games' }), el('th', { class: 'r', text: 'Win %' }), el('th', { class: 'hide-s', text: 'Trend' }))), tb)));
  }
  w.append(sec);
}

// ---------- New game ----------
function ensureSetupSeats() {
  const st = S.setup;
  if (!Array.isArray(st.seats) || !st.seats.length) st.seats = Array.from({ length: 4 }, (_, i) => ({ playerId: null, deckId: null, color: i }));
  st.seats = st.seats.filter(s => !s.playerId || playerById(s.playerId));
  while (st.seats.length < 2) st.seats.push({ playerId: null, deckId: null, color: st.seats.length });
  for (const s of st.seats) if (s.deckId && !deckById(s.deckId)) s.deckId = null;
  uniqueColours(st.seats);
}
function pageNew(w) {
  ensureSetupSeats();
  const st = S.setup;
  w.append(pagehead('New game', 'Up to six players. Seats 1, 2, 3… are the turn order.'));
  { const rb = resumeBand(); if (rb) w.append(rb); }

  // Format
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Format' });
  for (const [k, f] of Object.entries(FORMATS)) seg.append(el('button', { type: 'button', 'aria-pressed': String(st.format === k), onclick: () => { st.format = k; st.life = f.life; save(); render(); } }, f.title));
  const lifeOut = el('output', { class: 'num', text: st.life });
  const setLife = v => { st.life = Math.max(1, Math.min(999, v)); lifeOut.textContent = st.life; save(); };
  const countOut = el('output', { class: 'num', text: st.seats.length });
  const setCount = n => {
    n = Math.max(2, Math.min(6, n));
    const used = new Set(st.seats.map(s => s.color));
    while (st.seats.length < n) { let c = 0; while (used.has(c) && c < 6) c++; used.add(c); st.seats.push({ playerId: null, deckId: null, color: c % 6 }); }
    st.seats.length = n; save(); render();
  };
  w.append(el('section', { class: 'panelbox' }, seg,
    el('div', { class: 'row', style: 'margin-top:8px' }, el('span', { class: 'lab', text: 'Starting life' }), el('div', { class: 'stepper' },
      el('button', { class: 'round', type: 'button', 'aria-label': 'Less life', onclick: () => setLife(st.life - (st.life > 20 ? 5 : 1)) }, '−'), lifeOut,
      el('button', { class: 'round', type: 'button', 'aria-label': 'More life', onclick: () => setLife(st.life + (st.life >= 20 ? 5 : 1)) }, '+'))),
    el('div', { class: 'row' }, el('span', { class: 'lab', text: 'Players' }), el('div', { class: 'stepper' },
      el('button', { class: 'round', type: 'button', 'aria-label': 'Fewer players', onclick: () => setCount(st.seats.length - 1) }, '−'), countOut,
      el('button', { class: 'round', type: 'button', 'aria-label': 'More players', onclick: () => setCount(st.seats.length + 1) }, '+')))));

  // Seats
  const box = el('section', { class: 'panelbox' }, el('h2', { class: 'sec', style: 'margin-bottom:6px', text: 'Seats' }));
  st.seats.forEach((s, i) => {
    const taken = new Set(st.seats.filter((x, j) => j !== i && x.playerId).map(x => x.playerId));
    const sw = el('button', { class: 'swatch', type: 'button', style: `background:${pal(s.color).css}`, 'aria-label': `Seat ${i + 1} colour: ${pal(s.color).name}. Tap to change.`,
      onclick: () => { s.color = nextFreeColour(st.seats, s); save(); render(); } }, String(i + 1));
    const psel = el('select', { class: 'inp', 'aria-label': `Seat ${i + 1} player` },
      el('option', { value: '', text: 'Choose a player…' }),
      S.players.filter(p => !p.hidden).slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => el('option', { value: p.id, disabled: taken.has(p.id) ? true : null, text: p.name + (taken.has(p.id) ? ' (seated)' : '') })),
      el('option', { value: '__new', text: '+ New player…' }));
    psel.value = s.playerId || '';
    psel.addEventListener('change', () => {
      if (psel.value === '__new') { psel.value = s.playerId || ''; editPlayer(null, p => { s.playerId = p.id; s.deckId = lastDeckFor(p.id); save(); render(); }); return; }
      s.playerId = psel.value || null; s.deckId = s.playerId ? lastDeckFor(s.playerId) : null; save(); render();
    });
    const d = deckById(s.deckId);
    const deckBtn = el('button', { class: 'deckpick', type: 'button', disabled: s.playerId ? null : true, onclick: () => chooseDeck(s) },
      d && deckArt(d) ? el('img', { src: deckArt(d), alt: '' }) : el('span', { class: 'ph', text: '+' }),
      el('span', {}, el('span', { text: d ? deckTitle(d) : (s.playerId ? 'Choose a deck' : 'Pick a player first') }), d && d.name && commanderLine(d) ? el('small', { text: commanderLine(d) }) : null));
    box.append(el('div', { class: 'seatrow' }, sw, psel, el('div', { class: 'deckcol' }, deckBtn),
      el('button', { class: 'btn ghost sm', type: 'button', 'aria-label': `Clear seat ${i + 1}`, onclick: () => { s.playerId = null; s.deckId = null; save(); render(); } }, icon('close'))));
  });
  const n = st.seats.length, bottom = n - Math.floor(n / 2);
  const seatsTxt = (a, b) => a === b ? `Seat ${a}` : `Seats ${a}–${b}`;
  box.append(el('p', { class: 'hint', text: `On the table: ${seatsTxt(1, bottom)} along the bottom edge, ${seatsTxt(bottom + 1, n)} across the top, facing them.` }));
  w.append(box);

  w.append(el('section', { class: 'panelbox' },
    el('button', { class: 'btn gold big', type: 'button', onclick: () => { ensureAudio(); startGame(); } }, 'Start game'),
    el('p', { class: 'hint', text: `Turn limit: ${S.settings.turnLimit ? clock(S.settings.turnLimit) : 'off'} · change it in Settings. Season: ${currentSeason().name}.` })));
}
// The next colour after this seat's that no other seat is using.
function nextFreeColour(seats, seat) {
  const used = new Set(seats.filter(x => x !== seat).map(x => x.color));
  for (let k = 1; k <= PALETTE.length; k++) { const c = (seat.color + k) % PALETTE.length; if (!used.has(c)) return c; }
  return seat.color;
}
// Make every seat's colour different, keeping the earlier seats' choices.
function uniqueColours(seats) {
  const used = new Set();
  for (const x of seats) {
    if (x.color == null || used.has(x.color)) { let c = 0; while (used.has(c)) c++; x.color = c; }
    used.add(x.color);
  }
}
function lastDeckFor(pid) {
  const gs = S.games.slice().sort((a, b) => b.ended - a.ended);
  for (const g of gs) for (const s of g.seats) if (s.playerId === pid && s.deckId && deckById(s.deckId) && !deckById(s.deckId).retired) return s.deckId;
  const d = S.decks.find(x => x.playerId === pid && !x.retired);
  return d ? d.id : null;
}
function chooseDeck(seat) {
  const p = playerById(seat.playerId);
  openSheet(`${p.name}’s decks`, body => {
    body.textContent = '';
    const mine = S.decks.filter(d => d.playerId === p.id && !d.retired);
    if (!mine.length) body.append(el('p', { class: 'muted', text: 'No decks yet.' }));
    for (const d of mine) body.append(el('button', { class: 'pick', type: 'button', 'aria-selected': String(seat.deckId === d.id), onclick: () => { seat.deckId = d.id; save(); closeSheet(); render(); } },
      deckArt(d) ? el('img', { src: deckArt(d), alt: '' }) : el('span', { class: 'dot', style: 'background:#333' }),
      el('span', { class: 'nm' }, deckTitle(d), el('span', { text: commanderLine(d) })), pips(deckCI(d))));
    body.append(el('div', { style: 'display:flex;gap:8px;margin-top:14px;flex-wrap:wrap' },
      el('button', { class: 'btn gold', type: 'button', onclick: () => editDeck(null, p.id, d => { seat.deckId = d.id; save(); render(); }) }, icon('plus'), 'New deck'),
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { seat.deckId = null; save(); closeSheet(); render(); } }, 'Play without a deck')));
    return `${p.name}’s decks`;
  });
}

// ---------- Players ----------
function pagePlayers(w) {
  const gs = seasonGames();
  const ps = playerStats(gs);
  const statMap = new Map(ps.map(r => [r.id, r]));
  const list = S.players.filter(p => !p.hidden).slice().sort((a, b) => ((statMap.get(b.id) || { games: 0 }).games - (statMap.get(a.id) || { games: 0 }).games) || a.name.localeCompare(b.name));
  w.append(pagehead('Players', `${list.length} pilots · ${gs.length} games`, el('button', { class: 'btn gold', type: 'button', onclick: () => editPlayer(null, () => render()) }, icon('plus'), 'Add player')));
  if (!list.length) { w.append(el('div', { class: 'band empty', text: 'Add the people you play with. Each player can have their own decks.' })); return; }
  const grid = el('div', { class: 'grid' });
  for (const p of list) {
    const r = statMap.get(p.id) || { games: 0, wins: 0, trend: [], tags: [], topDeck: null };
    const d = r.topDeck;
    grid.append(el('a', { class: 'gcard art', href: '#/players/' + encodeURIComponent(p.id) }, bgImg(deckArt(d)),
      el('div', { class: 'top' }, el('span', { class: 'pcell' }, avatar(p), el('span', { class: 'pname', text: p.name }))),
      el('div', { class: 'stat' }, el('div', {}, el('div', { class: 'pct num', text: pct(r.wins, r.games) }), el('div', { class: 'rec', text: `${r.wins}–${r.games - r.wins} · ${r.games} games` })), spark(r.trend, 90, 30)),
      el('div', { class: 'meter' }, el('i', { style: `width:${r.games ? Math.round(r.wins / r.games * 100) : 0}%` })),
      r.tags.length ? el('div', { class: 'tags', text: r.tags.join(' · ') }) : null,
      el('div', { class: 'foot', text: d ? 'Most played: ' + (commanderLine(d) || deckTitle(d)) : `${S.decks.filter(x => x.playerId === p.id).length} decks` })));
  }
  w.append(grid);

  // Head to head
  const regulars = ps.slice(0, 8);
  if (regulars.length >= 2) {
    const sec = el('section', { class: 'band' }, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'Head to head' }),
      el('p', { text: 'Each cell is the row player’s win rate in games where the column player was also at the table.' })));
    const thead = el('tr', {}, el('th', {}), regulars.map(r => el('th', { text: playerById(r.id).name })));
    const rows = regulars.map(a => el('tr', {}, el('th', { class: 'rh', text: playerById(a.id).name }), regulars.map(b => {
      if (a.id === b.id) return el('td', { class: 'self' });
      let g = 0, wn = 0;
      for (const gm of gs) {
        const sa = gm.seats.find(s => s.playerId === a.id), sb = gm.seats.find(s => s.playerId === b.id);
        if (sa && sb) { g++; if (sa.won) wn++; }
      }
      const v = g ? wn / g : null;
      return el('td', { class: 'num', style: v == null ? '' : `background:rgba(233,192,91,${(0.08 + v * 0.55).toFixed(2)})`, title: `${wn} of ${g}`, text: v == null ? '' : pct(wn, g) });
    })));
    sec.append(el('div', { class: 'pad scroll' }, el('table', { class: 'h2h' }, el('thead', {}, thead), el('tbody', {}, rows))));
    w.append(sec);
  }
}
function pagePlayer(w, id) {
  const p = playerById(id);
  if (!p) { w.append(pagehead('Player not found'), el('div', { class: 'band empty' }, el('a', { href: '#/players', text: 'Back to players' }))); return; }
  const gs = seasonGames();
  const r = playerStats(gs).find(x => x.id === id) || { games: 0, wins: 0, trend: [], streak: 0 };
  const ds = deckStats(gs.filter(g => g.seats.some(s => s.playerId === id)));
  w.append(pagehead(p.name, `${r.wins}–${r.games - r.wins} · ${pct(r.wins, r.games)} · ${seasonLabel()}`,
    el('button', { class: 'btn', type: 'button', onclick: () => editPlayer(p, () => render()) }, 'Edit'),
    el('button', { class: 'btn gold', type: 'button', onclick: () => editDeck(null, id, () => render()) }, icon('plus'), 'New deck')));
  const myGames = gs.filter(g => g.seats.some(s => s.playerId === id));
  const winTurns = myGames.filter(g => g.seats.find(s => s.playerId === id).won).map(g => g.turns);
  const turnSecs = myGames.map(g => g.seats.find(s => s.playerId === id)).filter(s => s.turnsTaken > 0);
  const longestMine = myGames.map(g => ({ g, s: g.seats.find(x => x.playerId === id) })).filter(x => x.s.longestTurnSeconds > 0).sort((a, b) => b.s.longestTurnSeconds - a.s.longestTurnSeconds)[0];
  const avgTurn = turnSecs.length ? turnSecs.reduce((a, s) => a + s.totalTurnSeconds, 0) / turnSecs.reduce((a, s) => a + s.turnsTaken, 0) : null;
  w.append(el('section', { class: 'tiles' },
    el('div', { class: 'tile' }, el('b', { class: 'num', text: r.games }), el('span', { class: 'k', text: 'Games' })),
    el('div', { class: 'tile' }, el('b', { class: 'num', text: pct(r.wins, r.games) }), el('span', { class: 'k', text: 'Win rate' })),
    el('div', { class: 'tile' }, el('b', { class: 'num', text: winTurns.length ? avg(winTurns).toFixed(1) : '—' }), el('span', { class: 'k', text: 'Avg win turn' })),
    el('div', { class: 'tile' }, el('b', { class: 'num', text: avgTurn ? clock(avgTurn) : '—' }), el('span', { class: 'k', text: 'Avg turn length' }),
      el('span', { class: 's', text: longestMine ? `Longest ${clock(longestMine.s.longestTurnSeconds)}, ${fmtShort(longestMine.g.ended)}` : 'Not timed yet' }))));
  const decks = S.decks.filter(d => d.playerId === id);
  const sec = el('section', {}, el('div', { class: 'sechead band', style: 'border-top:0' }, el('h2', { class: 'sec', text: 'Decks' }), el('p', { text: `${decks.length} decks` })));
  const grid = el('div', { class: 'grid' });
  for (const d of decks.slice().sort((a, b) => ((ds.get(b.id) || { games: 0 }).games - (ds.get(a.id) || { games: 0 }).games))) grid.append(deckCard(d, ds.get(d.id)));
  if (!decks.length) grid.append(el('div', { class: 'gcard empty', text: 'No decks yet.' }));
  sec.append(grid);
  w.append(sec, recentGames(myGames.slice().reverse().slice(0, 15), 'Recent games'));
}

// ---------- Decks & commanders ----------
function deckCard(d, r) {
  r = r || { games: 0, wins: 0, winTurns: [] };
  const p = playerById(d.playerId);
  const at = avg(r.winTurns);
  return el('a', { class: 'gcard art', href: '#/decks/' + encodeURIComponent(d.id) }, bgImg(deckArt(d)),
    el('div', { class: 'top' }, pips(deckCI(d)), el('span', { class: 'gcount', text: `${r.games} games${d.retired ? ' · retired' : ''}` })),
    el('div', { class: 'nm', text: deckTitle(d) }),
    d.name && commanderLine(d) && d.name !== commanderLine(d) ? el('div', { class: 'foot', text: commanderLine(d) }) : null,
    el('div', { class: 'stat' }, el('div', {}, el('div', { class: 'pct num', text: pct(r.wins, r.games) }), el('div', { class: 'rec', text: `${r.wins}–${r.games - r.wins}` })),
      at ? el('div', { class: 'side' }, el('b', { class: 'num', text: at.toFixed(1) }), el('span', { class: 'rec', text: 'avg win turn' })) : null),
    el('div', { class: 'meter' }, el('i', { style: `width:${r.games ? Math.round(r.wins / r.games * 100) : 0}%` })),
    (d.tags || []).length ? el('div', { class: 'tags', text: d.tags.join(' · ') }) : null,
    el('div', { class: 'foot', text: 'Pilot: ' + (p ? p.name : 'unknown') }));
}
function pageDecks(w) {
  const gs = seasonGames(), ds = deckStats(gs);
  let q = '', sort = 'played', pilot = '';
  w.append(pagehead('Decks', `${S.decks.length} decks`, el('button', { class: 'btn gold', type: 'button', onclick: () => {
    if (!S.players.length) { toast('Add a player first.'); go('#/players'); return; }
    editDeck(null, null, () => render());
  } }, icon('plus'), 'New deck')));
  const search = el('input', { type: 'search', placeholder: 'Search decks or commanders…', 'aria-label': 'Search decks' });
  const sortSel = el('select', { class: 'sel', 'aria-label': 'Sort decks' }, [['played', 'Most played'], ['wins', 'Most wins'], ['rate', 'Best win rate'], ['fast', 'Fastest wins'], ['az', 'A–Z']].map(([v, t]) => el('option', { value: v, text: t })));
  const pilotSel = el('select', { class: 'sel', 'aria-label': 'Filter by pilot' }, el('option', { value: '', text: 'Any pilot' }), S.players.map(p => el('option', { value: p.id, text: p.name })));
  const grid = el('div', { class: 'grid' });
  const draw = () => {
    grid.textContent = '';
    let list = S.decks.filter(d => (!pilot || d.playerId === pilot) && (!q || (deckTitle(d) + ' ' + commanderLine(d)).toLowerCase().includes(q)));
    const st = id => ds.get(id) || { games: 0, wins: 0, winTurns: [] };
    const sorters = {
      played: (a, b) => st(b.id).games - st(a.id).games, wins: (a, b) => st(b.id).wins - st(a.id).wins,
      rate: (a, b) => (st(b.id).games ? st(b.id).wins / st(b.id).games : -1) - (st(a.id).games ? st(a.id).wins / st(a.id).games : -1),
      fast: (a, b) => (avg(st(a.id).winTurns) || 99) - (avg(st(b.id).winTurns) || 99), az: (a, b) => deckTitle(a).localeCompare(deckTitle(b)),
    };
    list.sort(sorters[sort]);
    for (const d of list) grid.append(deckCard(d, ds.get(d.id)));
    if (!list.length) grid.append(el('div', { class: 'gcard empty', text: S.decks.length ? 'No decks match.' : 'No decks yet. Add one with its commander.' }));
  };
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); draw(); });
  sortSel.addEventListener('change', () => { sort = sortSel.value; draw(); });
  pilotSel.addEventListener('change', () => { pilot = pilotSel.value; draw(); });
  w.append(el('div', { class: 'filters' }, search, pilotSel, sortSel), grid);
  draw();
}
function pageDeck(w, id) {
  const d = deckById(id);
  if (!d) { w.append(pagehead('Deck not found'), el('div', { class: 'band empty' }, el('a', { href: '#/decks', text: 'Back to decks' }))); return; }
  const gs = seasonGames().filter(g => g.seats.some(s => s.deckId === id));
  const r = deckStats(gs).get(id) || { games: 0, wins: 0, winTurns: [] };
  const p = playerById(d.playerId);
  w.append(pagehead(deckTitle(d), `${p ? p.name + '’s deck' : ''} · ${seasonLabel()}`,
    el('button', { class: 'btn', type: 'button', onclick: () => editDeck(d, d.playerId, () => render()) }, 'Edit deck')));
  const hero = el('section', { class: 'hero', style: 'grid-template-columns:1fr' });
  const card = el('a', { class: 'art', href: '#/players/' + encodeURIComponent(d.playerId) }, bgImg(deckArt(d)),
    el('span', { class: 'kick', text: (GUILDS[ciKey(deckCI(d))] || '') + (d.tags && d.tags.length ? ' · ' + d.tags.join(' · ') : '') }),
    el('span', { class: 'who', text: commanderLine(d) || deckTitle(d) }),
    el('span', { class: 'sub', text: `${r.wins}–${r.games - r.wins} · ${pct(r.wins, r.games)}${avg(r.winTurns) ? ' · wins on turn ' + avg(r.winTurns).toFixed(1) + ' on average' : ''}` }));
  if (d.commanders[0] && d.commanders[0].artist) card.append(el('span', { class: 'credit', text: 'Art: ' + d.commanders[0].artist }));
  hero.append(card);
  w.append(hero, recentGames(gs.slice().reverse(), 'Games with this deck'));
}
function pageCommanders(w) {
  const gs = seasonGames();
  const cs = commanderStats(gs);
  let q = '', sort = 'played', colors = new Set();
  w.append(pagehead('Commanders', `${cs.length} commanders · ${seasonLabel()}`));
  const search = el('input', { type: 'search', placeholder: 'Search commanders…', 'aria-label': 'Search commanders' });
  const colorBox = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by colour identity' });
  for (const c of WUBRG) {
    const b = el('button', { class: 'chipsel', type: 'button', 'aria-pressed': 'false', 'aria-label': COLOR_NAMES[c] }, pips([c]));
    b.addEventListener('click', () => { if (colors.has(c)) colors.delete(c); else colors.add(c); b.setAttribute('aria-pressed', String(colors.has(c))); draw(); });
    colorBox.append(b);
  }
  const sortSel = el('select', { class: 'sel', 'aria-label': 'Sort commanders' }, [['played', 'Most played'], ['wins', 'Most wins'], ['rate', 'Best win rate'], ['fast', 'Fastest wins'], ['az', 'A–Z']].map(([v, t]) => el('option', { value: v, text: t })));
  const grid = el('div', { class: 'grid' });
  const draw = () => {
    grid.textContent = '';
    const list = cs.filter(c => (!q || c.name.toLowerCase().includes(q)) && [...colors].every(x => c.ci.includes(x)));
    const sorters = {
      played: (a, b) => b.games - a.games, wins: (a, b) => b.wins - a.wins, rate: (a, b) => b.wins / b.games - a.wins / a.games,
      fast: (a, b) => (avg(a.winTurns) || 99) - (avg(b.winTurns) || 99), az: (a, b) => a.name.localeCompare(b.name),
    };
    list.sort(sorters[sort]);
    for (const c of list) {
      const at = avg(c.winTurns);
      grid.append(el('div', { class: 'gcard art' }, bgImg(c.art),
        el('div', { class: 'top' }, pips(c.ci), el('span', { class: 'gcount', text: `${c.games} games` })),
        el('div', { class: 'nm', text: c.name }),
        el('div', { class: 'stat' }, el('div', {}, el('div', { class: 'pct num', text: pct(c.wins, c.games) }), el('div', { class: 'rec', text: `${c.wins}–${c.games - c.wins}` })),
          at ? el('div', { class: 'side' }, el('b', { class: 'num', text: at.toFixed(1) }), el('span', { class: 'rec', text: 'avg win turn' })) : null),
        el('div', { class: 'meter' }, el('i', { style: `width:${Math.round(c.wins / c.games * 100)}%` })),
        c.tagList.length ? el('div', { class: 'tags', text: c.tagList.join(' · ') }) : null,
        el('div', { class: 'foot', text: c.topPilot ? 'Most piloted by: ' + c.topPilot.name : '' })));
    }
    if (!list.length) grid.append(el('div', { class: 'gcard empty', text: cs.length ? 'No commanders match.' : 'Commanders show up here once games are logged with decks.' }));
  };
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); draw(); });
  sortSel.addEventListener('change', () => { sort = sortSel.value; draw(); });
  w.append(el('div', { class: 'filters' }, search, colorBox, sortSel), grid);
  draw();
}

// ---------- Games ----------
function recentGames(gs, title) {
  const sec = el('section', {}, el('div', { class: 'sechead band', style: 'border-top:0' }, el('h2', { class: 'sec', text: title }), el('p', { text: `${gs.length} games` })));
  const list = el('div', { class: 'gl' });
  for (const g of gs) list.append(gameItem(g));
  if (!gs.length) list.append(el('div', { class: 'empty', text: 'No games yet.' }));
  sec.append(list);
  return sec;
}
function gameItem(g) {
  const wp = playerById(g.winnerPlayerId);
  const del = el('button', { class: 'btn ghost sm', type: 'button', 'aria-label': 'Delete this game' }, icon('close'));
  del.addEventListener('click', () => {
    if (del.dataset.armed) { forget('games', g.id); save(true); render(); toast('Game deleted'); return; }
    del.dataset.armed = '1'; del.textContent = 'Delete?'; del.classList.add('danger');
    setTimeout(() => { if (del.isConnected && del.dataset.armed) { delete del.dataset.armed; del.textContent = ''; del.append(icon('close')); del.classList.remove('danger'); } }, 3000);
  });
  const season = S.seasons.find(s => s.id === g.seasonId);
  let mover = null;
  if (S.seasons.length > 1) {
    mover = el('select', { class: 'sel sm', 'aria-label': 'Season for this game' }, S.seasons.slice().sort((a, b) => b.start - a.start).map(s => el('option', { value: s.id, text: s.name })));
    mover.value = g.seasonId;
    mover.addEventListener('change', () => { g.seasonId = mover.value; save(true); render(); toast('Moved to ' + S.seasons.find(s => s.id === mover.value).name); });
  }
  return el('div', { class: 'gi' },
    el('div', {}, el('div', { class: 'w', text: wp ? `${wp.name} won` : 'Draw' }),
      el('div', { class: 'm', text: [fmtDate(g.ended), `${g.turns} turns`, `${Math.round((g.ended - g.started) / 60000)} min`, g.method, mover ? null : (season ? season.name : null)].filter(Boolean).join(' · ') })),
    el('div', { style: 'display:flex;gap:8px;align-items:center' }, mover, del),
    el('div', { class: 'seats' }, g.seats.map(s => {
      const p = playerById(s.playerId), d = deckById(s.deckId);
      const t = showTimes() ? seatTimes(s) : null;
      return el('span', { class: s.won ? 'win' : '' }, `${p ? p.name : '?'}${d ? ' (' + (commanderLine(d) || deckTitle(d)) + ')' : ''}`,
        t ? el('small', { class: 'tt num', text: timesText(t) }) : null);
    })));
}
function pageGames(w) {
  const gs = seasonGames().slice().reverse();
  w.append(pagehead('Games', `${gs.length} games · ${seasonLabel()}`));
  { const rb = resumeBand(); if (rb) w.append(rb); }
  const list = el('div', { class: 'gl' });
  let lastDay = null;
  for (const g of gs) {
    const k = dayKey(g.ended);
    if (k !== lastDay) { lastDay = k; list.append(el('div', { class: 'sechead', style: 'padding:14px 24px 6px;background:#0f0f12' }, el('h2', { class: 'sec', style: 'font-size:15px', text: new Date(g.ended).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) }))); }
    list.append(gameItem(g));
  }
  if (!gs.length) list.append(el('div', { class: 'empty', text: 'No games in this season yet.' }));
  w.append(list);
}

// ---------- Stats ----------
function barList(rows, fmt) {
  const max = Math.max(1, ...rows.map(r => r.v));
  return el('div', { class: 'bars' }, rows.map(r => el('div', { class: 'barrow' },
    el('span', { class: 't' }, r.icon || null, r.label), el('span', { class: 'b' }, el('i', { style: `width:${(r.v / max * 100).toFixed(1)}%` })),
    el('span', { class: 'v num', text: fmt ? fmt(r) : r.v }))));
}
function pageStats(w) {
  const gs = seasonGames();
  w.append(pagehead('Stats · ' + seasonLabel(), 'How the pod plays. Everything follows the season picker.'));
  if (S.seasons.length > 1 || S.ui.season === 'all') w.append(seasonSummary());
  if (!gs.length) { w.append(el('div', { class: 'band empty', text: 'Stats appear once games are logged.' })); return; }

  // How games end + archetypes
  const methods = new Map();
  for (const g of gs) if (g.method) methods.set(g.method, (methods.get(g.method) || 0) + 1);
  const tags = new Map(); let seats = 0;
  for (const g of gs) for (const s of g.seats) { seats++; const d = deckById(s.deckId); if (d) for (const t of d.tags || []) tags.set(t, (tags.get(t) || 0) + 1); }
  const two = el('div', { class: 'two' },
    el('section', {}, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'How games end' }), el('p', { text: `${[...methods.values()].reduce((a, b) => a + b, 0)} of ${gs.length} games recorded` })),
      el('div', { class: 'pad' }, methods.size ? barList([...methods.entries()].sort((a, b) => b[1] - a[1]).map(([label, v]) => ({ label, v })))
        : el('p', { class: 'muted', text: 'Pick how a game ended when you save it, and the breakdown shows here.' }))),
    el('section', {}, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'Most popular archetypes' }), el('p', { text: 'Share of seats' })),
      el('div', { class: 'pad' }, tags.size ? barList([...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, v]) => ({ label, v })), r => pct(r.v, seats))
        : el('p', { class: 'muted', text: 'Tag decks with archetypes (Edit deck) to see this.' }))));
  w.append(two);

  // Seat order
  const order = new Map();
  for (const g of gs) for (const s of g.seats) { if (!s.order) continue; const o = order.get(s.order) || { w: 0, n: 0 }; o.n++; if (s.won) o.w++; order.set(s.order, o); }
  const ords = [...order.entries()].sort((a, b) => a[0] - b[0]);
  if (ords.length) {
    w.append(el('div', { class: 'sechead band' }, el('h2', { class: 'sec', text: 'Does going first help?' }), el('p', { text: 'Win rate by turn order.' })));
    const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
    w.append(el('div', { class: 'seatgrid' }, ords.map(([k, o]) => el('div', {}, el('span', { class: 'o', text: String(k).padStart(2, '0') }), el('b', { class: 'num', text: pct(o.w, o.n) }),
      el('span', { text: `Went ${ordinal(k)}` }), el('span', { text: `${o.w} wins from ${o.n} seats` })))));
  }

  // Pace
  const mins = gs.map(g => (g.ended - g.started) / 60000);
  const turnSeats = gs.flatMap(g => g.seats).filter(s => s.turnsTaken > 0);
  const avgTurnLen = turnSeats.length ? turnSeats.reduce((a, s) => a + s.totalTurnSeconds, 0) / turnSeats.reduce((a, s) => a + s.turnsTaken, 0) : null;
  const longest = gs.flatMap(g => g.seats.map(s => ({ s, g }))).sort((a, b) => (b.s.longestTurnSeconds || 0) - (a.s.longestTurnSeconds || 0))[0];
  w.append(el('div', { class: 'sechead band' }, el('h2', { class: 'sec', text: 'Pace' }), el('p', { text: 'From the turn timer.' })),
    el('section', { class: 'tiles' },
      el('div', { class: 'tile' }, el('b', { class: 'num', text: avg(gs.map(g => g.turns)).toFixed(1) }), el('span', { class: 'k', text: 'Turns per game' })),
      el('div', { class: 'tile' }, el('b', { class: 'num', text: Math.round(avg(mins)) + ' min' }), el('span', { class: 'k', text: 'Average game' })),
      el('div', { class: 'tile' }, el('b', { class: 'num', text: avgTurnLen ? clock(avgTurnLen) : '—' }), el('span', { class: 'k', text: 'Average turn' })),
      el('div', { class: 'tile' }, el('b', { class: 'num', text: longest && longest.s.longestTurnSeconds ? clock(longest.s.longestTurnSeconds) : '—' }), el('span', { class: 'k', text: 'Longest turn' }),
        el('span', { class: 's', text: longest && longest.s.longestTurnSeconds ? (playerById(longest.s.playerId) || { name: '?' }).name + ', ' + fmtShort(longest.g.ended) : '' }))));

  // Turn length by player
  const tl = new Map();
  for (const g of gs) for (const s of g.seats) if (s.turnsTaken > 0) {
    const o = tl.get(s.playerId) || { t: 0, n: 0, games: 0, long: 0, longG: null };
    o.t += s.totalTurnSeconds; o.n += s.turnsTaken; o.games++;
    if ((s.longestTurnSeconds || 0) > o.long) { o.long = s.longestTurnSeconds; o.longG = g; }
    tl.set(s.playerId, o);
  }
  // Colours
  const colorCount = new Map(); let seatsWithDeck = 0;
  const idCount = new Map();
  for (const g of gs) for (const s of g.seats) { const d = deckById(s.deckId); if (!d || !d.commanders.length) continue; seatsWithDeck++; const ci = deckCI(d); for (const c of ci) colorCount.set(c, (colorCount.get(c) || 0) + 1); const k = ciKey(ci); idCount.set(k, (idCount.get(k) || 0) + 1); }
  w.append(el('div', { class: 'two' },
    el('section', {}, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'Turn times' }), el('p', { text: `Per player \u00b7 ${seasonLabel()}` })),
      el('div', { class: 'pad scroll' }, tl.size ? el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Player' }), el('th', { class: 'r', text: 'Avg turn' }), el('th', { class: 'r', text: 'Longest' }), el('th', { class: 'r hide-s', text: 'Turns' }))),
        el('tbody', {}, [...tl.entries()].sort((a, b) => b[1].t / b[1].n - a[1].t / a[1].n).map(([pid, o]) => el('tr', {},
          el('td', {}, el('span', { class: 'pcell' }, avatar(playerById(pid)), el('b', { text: (playerById(pid) || { name: '?' }).name }))),
          el('td', { class: 'r num', style: 'font-weight:700', text: clock(o.t / o.n) }),
          el('td', { class: 'r num' }, clock(o.long), o.longG ? el('div', { class: 'muted', style: 'font-size:12px', text: fmtShort(o.longG.ended) }) : null),
          el('td', { class: 'r num muted hide-s', text: `${o.n} in ${o.games} game${o.games === 1 ? '' : 's'}` })))))
        : el('p', { class: 'muted', text: 'Use Next turn (or the puck) during games to time turns.' }))),
    el('section', {}, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'Which colours do we play?' }), el('p', { text: `Share of ${seatsWithDeck} seats` })),
      el('div', { class: 'pad' }, seatsWithDeck ? barList(WUBRG.split('').map(c => ({ label: COLOR_NAMES[c], icon: pips([c]), v: colorCount.get(c) || 0 })).sort((a, b) => b.v - a.v), r => pct(r.v, seatsWithDeck))
        : el('p', { class: 'muted', text: 'Add commanders to decks to see colours.' })))));
  if (idCount.size) {
    w.append(el('div', { class: 'two' }, el('section', { style: 'grid-column:1/-1' }, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'Which colour identities?' }), el('p', { text: 'Top 8' })),
      el('div', { class: 'pad' }, barList([...idCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ label: GUILDS[k] || k, icon: pips(k.split('')), v })), r => pct(r.v, seatsWithDeck))))));
  }
}

// ---------- Settings ----------
function pageSettings(w) {
  w.append(pagehead('Settings', 'Seasons, turn timer, the Turn Puck and your data.'));
  // Seasons
  const cur = currentSeason();
  const sbox = el('section', { class: 'panelbox' }, el('h2', { class: 'sec', text: 'Seasons' }));
  for (const s of S.seasons.slice().sort((a, b) => b.start - a.start)) {
    const n = S.games.filter(g => g.seasonId === s.id).length;
    sbox.append(el('div', { class: 'row' }, el('span', {}, el('b', { text: s.name }), el('span', { class: 'muted', text: ` · ${fmtDate(s.start)} – ${s.end ? fmtDate(s.end) : 'now'} · ${n} game${n === 1 ? '' : 's'}${s === cur ? ' · current' : ''}` })),
      el('button', { class: 'btn sm', type: 'button', onclick: () => editSeason(s) }, 'Edit')));
  }
  sbox.append(el('div', { class: 'row' }, el('span', { class: 'muted', text: `New games go into ${cur.name}. A game can be moved to another season from the Games page.` }),
    el('button', { class: 'btn gold', type: 'button', onclick: newSeason }, 'Start a new season')));
  w.append(sbox);

  // Turn timer & sound
  const lim = el('output', { class: 'num' }), rep = el('output', { class: 'num' });
  const showT = () => { lim.textContent = S.settings.turnLimit ? clock(S.settings.turnLimit) : 'Off'; rep.textContent = S.settings.alertRepeat ? clock(S.settings.alertRepeat) : 'Never'; };
  const setLim = v => { S.settings.turnLimit = Math.max(0, Math.min(1200, v)); showT(); save(); };
  const setRep = v => { S.settings.alertRepeat = Math.max(0, Math.min(600, v)); showT(); save(); };
  const sw = (key, id) => { const c = el('input', { type: 'checkbox', class: 'switch', id }); c.checked = !!S.settings[key]; c.addEventListener('change', () => { S.settings[key] = c.checked; ensureAudio(); save(); }); return c; };
  w.append(el('section', { class: 'panelbox' }, el('h2', { class: 'sec', text: 'Turn timer and sound' }),
    el('div', { class: 'row' }, el('span', { class: 'lab', text: 'Turn limit' }), el('div', { class: 'stepper' },
      el('button', { class: 'round', type: 'button', 'aria-label': 'Shorter limit', onclick: () => setLim(S.settings.turnLimit - 30) }, '−'), lim,
      el('button', { class: 'round', type: 'button', 'aria-label': 'Longer limit', onclick: () => setLim(S.settings.turnLimit + 30) }, '+'))),
    el('div', { class: 'row' }, el('span', { class: 'lab', text: 'Remind again every' }), el('div', { class: 'stepper' },
      el('button', { class: 'round', type: 'button', 'aria-label': 'Shorter', onclick: () => setRep(S.settings.alertRepeat - 15) }, '−'), rep,
      el('button', { class: 'round', type: 'button', 'aria-label': 'Longer', onclick: () => setRep(S.settings.alertRepeat + 15) }, '+'))),
    el('div', { class: 'row' }, el('label', { for: 'sw-here', class: 'lab', text: 'Chime on this device when a turn runs long' }), sw('alertHere', 'sw-here')),
    el('div', { class: 'row' }, el('label', { for: 'sw-sound', class: 'lab', text: 'Click sound when life changes' }), sw('sound', 'sw-sound')),
    el('div', { class: 'row' }, el('label', { for: 'sw-times', class: 'lab', text: 'Show each player’s average and longest turn (on the table and in the game log)' }), sw('showTurnTimes', 'sw-times')),
    soundRow()));
  showT();

  w.append(el('section', { class: 'panelbox' }, el('h2', { class: 'sec', text: 'Turn Puck' }), puckRow()));

  // Data
  const file = el('input', { type: 'file', accept: '.json,application/json,text/plain', multiple: true, hidden: true });
  file.addEventListener('change', () => { if (file.files.length) readBackups(file.files); file.value = ''; });
  const devName = el('input', { type: 'text', value: S.deviceName || '', placeholder: 'e.g. Game room iPad', autocomplete: 'off', 'aria-label': 'Device name' });
  devName.addEventListener('change', () => { S.deviceName = devName.value.trim(); save(true); });
  const since = gamesSinceBackup();
  w.append(el('section', { class: 'panelbox', id: 'data' }, el('h2', { class: 'sec', text: 'Backup and transfer' }),
    el('p', { class: 'muted', text: `${S.players.length} players, ${S.decks.length} decks, ${S.seasons.length} season${S.seasons.length === 1 ? '' : 's'}, ${S.games.length} games. ` +
      (S.lastBackup ? `Last backup ${fmtDate(S.lastBackup)}${since ? `, ${since} game${since === 1 ? '' : 's'} ago` : ', nothing new since'}.` : 'No backup yet.') }),
    el('div', { class: 'chips', style: 'gap:10px' },
      el('button', { class: 'btn gold', type: 'button', onclick: backup }, 'Save backup'),
      el('button', { class: 'btn', type: 'button', onclick: () => file.click() }, 'Restore or import'), file,
      el('button', { class: 'btn', type: 'button', disabled: !S.games.length, onclick: () => shareFile(`asd-mtg-games-${new Date().toISOString().slice(0, 10)}.csv`, makeCSV(), 'text/csv') }, 'Export CSV')),
    el('p', { class: 'hint', text: 'A backup holds every season, player, deck and game. To keep it safe, choose “Save to Files → iCloud Drive” in the share sheet. To combine several devices, save a backup on each, then choose all the files at once in “Restore or import” on one device and merge. CSV is for spreadsheets and can’t be imported back.' }),
    el('div', { class: 'row' }, el('label', { class: 'lab', text: 'This device’s name (shown when merging)' }), devName),
    el('div', { class: 'row' }, el('label', { for: 'sw-remind', class: 'lab', text: 'Remind me to back up after 5 new games or 2 weeks' }), sw('backupReminder', 'sw-remind'))));

  w.append(el('section', { class: 'panelbox' }, el('h2', { class: 'sec', text: 'About' }),
    el('div', { class: 'row' }, el('span', {}, el('b', { text: 'Version ' + APP_VERSION })),
      el('div', { class: 'chips', style: 'gap:8px' },
        el('a', { class: 'btn sm', href: REPO_URL + '/blob/main/CHANGELOG.md', target: '_blank', rel: 'noopener' }, 'What’s new'),
        el('button', { class: 'btn sm', type: 'button', onclick: checkForUpdate }, 'Check for updates')))));
}

// ---------- Backup ----------
const gamesSinceBackup = () => S.games.filter(g => g.ended > (S.lastBackup || 0)).length;
function backupDue() {
  if (S.settings.backupReminder === false || !S.games.length) return false;
  const since = gamesSinceBackup();
  if (!since) return false;
  return !S.lastBackup || since >= 5 || Date.now() - S.lastBackup > 14 * 86400000;
}
function backupBand() {
  if (!backupDue()) return null;
  const since = gamesSinceBackup();
  return el('div', { class: 'cta warnband' }, el('p', {}, el('b', { text: 'Time for a backup. ' }),
    `${since} game${since === 1 ? '' : 's'} ${S.lastBackup ? 'since your last backup' : 'and no backup yet'}. Your stats only live in this browser.`),
    el('button', { class: 'btn gold', type: 'button', onclick: backup }, 'Save backup'));
}
function backupData() {
  return { app: 'asd-mtg', version: 2, savedAt: Date.now(), deviceId: S.deviceId, deviceName: S.deviceName || '', players: S.players, decks: S.decks, seasons: S.seasons, games: S.games, deleted: S.deleted, settings: S.settings };
}
async function backup() {
  const data = JSON.stringify(backupData(), null, 1);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '');
  if (await shareFile(`asd-mtg-backup-${stamp}.json`, data, 'application/json')) { S.lastBackup = Date.now(); save(true); render(); toast('Backup saved'); }
}
function validBackup(d) {
  return d && (d.app === 'asd-mtg' || d.app === 'dial-counter') && Array.isArray(d.games) && Array.isArray(d.players) && Array.isArray(d.decks) && Array.isArray(d.seasons) &&
    d.games.every(g => g && g.id && Array.isArray(g.seats)) && d.players.every(p => p && p.id && typeof p.name === 'string') && d.decks.every(x => x && x.id && Array.isArray(x.commanders));
}
function readBackups(files) {
  const list = [...files];
  Promise.all(list.map(f => new Promise(res => {
    const rd = new FileReader();
    rd.onload = () => { let d = null; try { d = JSON.parse(rd.result); } catch (e) {} res({ name: f.name, d: validBackup(d) ? d : null }); };
    rd.onerror = () => res({ name: f.name, d: null });
    rd.readAsText(f);
  }))).then(results => {
    const good = results.filter(r => r.d), bad = results.filter(r => !r.d);
    if (!good.length) { toast(results.length > 1 ? 'None of those files are ASD-MTG backups.' : 'That file isn’t an ASD-MTG backup.'); return; }
    if (bad.length) toast(bad.length === 1 ? 'Skipped 1 file that isn’t an ASD-MTG backup.' : `Skipped ${bad.length} files that aren’t ASD-MTG backups.`);
    importSheet(good.map(r => r.d).sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0)));
  });
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const nameKey = s => String(s || '').trim().toLowerCase();
const deckKey = d => `${d.playerId}|${d.commanders.map(c => nameKey(c.name)).join('/')}|${nameKey(d.name)}`;
const gameKey = g => `${g.seats.map(s => s.playerId).sort().join(',')}|${g.winnerPlayerId || ''}`;

/**
 * Merge one or more backups into a copy of this device's data.
 * Matching rules, so the same thing recorded on two devices isn't doubled:
 *  - every item keeps a random unique id; the same id is the same item
 *  - players with the same name are the same player
 *  - decks with the same pilot and the same commander(s) and name are the same deck
 *  - seasons with the same name are the same season
 *  - games with the same id are the same game; a game with the same players and winner,
 *    ending within 10 minutes of one already here, is treated as a duplicate
 *  - anything deleted on any device stays deleted
 * Returns { data, stats } without touching S.
 */
function planMerge(backups) {
  const data = JSON.parse(JSON.stringify({ players: S.players, decks: S.decks, seasons: S.seasons, games: S.games, deleted: S.deleted }));
  const st = { files: backups.length, games: 0, dupes: 0, players: 0, matchedPlayers: 0, decks: 0, seasons: 0, removed: 0, updated: 0 };
  for (const d of backups) {
    // Deletions travel with backups.
    for (const k of DELETABLE) Object.assign(data.deleted[k], (d.deleted && d.deleted[k]) || {});
    const pMap = new Map(), dMap = new Map(), sMap = new Map();
    for (const p of d.players) {
      if (data.deleted.players[p.id]) continue;
      let mine = data.players.find(x => x.id === p.id);
      if (mine) { if ((p.updated || 0) > (mine.updated || 0)) { Object.assign(mine, p); st.updated++; } pMap.set(p.id, mine.id); continue; }
      mine = data.players.find(x => nameKey(x.name) === nameKey(p.name));
      if (mine) { pMap.set(p.id, mine.id); st.matchedPlayers++; continue; }
      data.players.push({ ...p }); pMap.set(p.id, p.id); st.players++;
    }
    for (const x of d.decks) {
      if (data.deleted.decks[x.id]) continue;
      const deck = { ...x, playerId: pMap.get(x.playerId) || x.playerId };
      let mine = data.decks.find(y => y.id === x.id);
      if (mine) { if ((x.updated || 0) > (mine.updated || 0)) { Object.assign(mine, deck); st.updated++; } dMap.set(x.id, mine.id); continue; }
      mine = data.decks.find(y => deckKey(y) === deckKey(deck));
      if (mine) { dMap.set(x.id, mine.id); continue; }
      data.decks.push(deck); dMap.set(x.id, x.id); st.decks++;
    }
    for (const s of d.seasons) {
      if (data.deleted.seasons[s.id]) continue;
      let mine = data.seasons.find(y => y.id === s.id) || data.seasons.find(y => nameKey(y.name) === nameKey(s.name));
      if (mine) {
        if (mine.id === s.id && (s.updated || 0) > (mine.updated || 0)) Object.assign(mine, s);
        else mine.start = Math.min(mine.start, s.start);
        sMap.set(s.id, mine.id); continue;
      }
      data.seasons.push({ ...s }); sMap.set(s.id, s.id); st.seasons++;
    }
    for (const g of d.games) {
      if (data.deleted.games[g.id] || data.games.some(y => y.id === g.id)) continue;
      const game = JSON.parse(JSON.stringify(g));
      game.seasonId = sMap.get(g.seasonId) || g.seasonId;
      game.winnerPlayerId = g.winnerPlayerId ? (pMap.get(g.winnerPlayerId) || g.winnerPlayerId) : null;
      for (const seat of game.seats) { seat.playerId = pMap.get(seat.playerId) || seat.playerId; if (seat.deckId) seat.deckId = dMap.get(seat.deckId) || seat.deckId; }
      const twin = data.games.find(y => gameKey(y) === gameKey(game) && Math.abs((y.ended || 0) - (game.ended || 0)) < 10 * 60000);
      if (twin) { st.dupes++; continue; }
      data.games.push(game); st.games++;
    }
  }
  // Apply deletions from every device.
  for (const k of DELETABLE) {
    const before = data[k].length;
    data[k] = data[k].filter(x => !data.deleted[k][x.id]);
    st.removed += before - data[k].length;
  }
  return { data, stats: st };
}
function applyMerge(plan) {
  Object.assign(S, plan.data);
  fixSeasons(); save(true);
}
function mergeSummary(st) {
  const bits = [];
  bits.push(st.games ? `adds ${plural(st.games, 'game')}` : 'adds no new games');
  if (st.dupes) bits.push(`skips ${plural(st.dupes, 'duplicate game')}`);
  if (st.players) bits.push(`adds ${plural(st.players, 'player')}`);
  if (st.matchedPlayers) bits.push(`matches ${plural(st.matchedPlayers, 'player')} by name`);
  if (st.decks) bits.push(`adds ${plural(st.decks, 'deck')}`);
  if (st.seasons) bits.push(`adds ${plural(st.seasons, 'season')}`);
  if (st.removed) bits.push(`removes ${st.removed} item${st.removed === 1 ? '' : 's'} deleted on another device`);
  return bits.join(', ');
}
function importSheet(backups) {
  const plan = planMerge(backups);
  const single = backups.length === 1 ? backups[0] : null;
  let confirmReplace = false;
  openSheet('Restore or import', body => {
    body.textContent = '';
    body.append(el('h3', { text: backups.length === 1 ? 'Backup' : `${backups.length} backups` }),
      el('div', { class: 'bklist' }, backups.map(d => el('div', { class: 'row' },
        el('span', {}, el('b', { text: d.deviceName || (d.deviceId === S.deviceId ? 'This device' : 'Another device') }),
          el('span', { class: 'muted', text: ` · ${d.savedAt ? new Date(d.savedAt).toLocaleString() : 'unknown date'}` })),
        el('span', { class: 'muted', text: `${plural(d.games.length, 'game')}, ${plural(d.players.length, 'player')}` })))),
      el('h3', { text: 'Merge' }),
      el('p', { class: 'muted', text: `Combines ${backups.length === 1 ? 'this backup' : 'these backups'} with what’s on this device: ${mergeSummary(plan.stats)}. ` +
        'Players with the same name count as one player, and a game is never added twice. Nothing here is lost.' }),
      el('button', { class: 'btn gold', type: 'button', onclick: () => {
        applyMerge(plan); closeSheet(); render();
        toast(plan.stats.games ? `Added ${plural(plan.stats.games, 'game')}${plan.stats.dupes ? `, skipped ${plan.stats.dupes} duplicate${plan.stats.dupes === 1 ? '' : 's'}` : ''}` : 'Merged. No new games.');
      } }, backups.length === 1 ? 'Merge into this device' : `Merge ${backups.length} backups into this device`));
    if (single) {
      body.append(el('h3', { text: 'Replace' }),
        el('p', { class: 'muted', text: `Makes this device an exact copy of the backup. The ${plural(S.games.length, 'game')} here now are removed${S.live ? ', and the game in progress is discarded' : ''}.` }),
        confirmReplace
          ? el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, el('span', { class: 'muted', text: 'Replace everything on this device?' }),
              el('button', { class: 'btn danger', type: 'button', onclick: () => { replaceWithBackup(single); closeSheet(); render(); toast('Replaced with the backup'); } }, 'Yes, replace'),
              el('button', { class: 'btn ghost', type: 'button', onclick: () => { confirmReplace = false; refreshSheet(); } }, 'Cancel'))
          : el('button', { class: 'btn danger', type: 'button', onclick: () => { confirmReplace = true; refreshSheet(); } }, 'Replace this device’s data'));
    }
    return 'Restore or import';
  });
}
function fixSeasons() {
  if (!S.seasons.length) S.seasons = fresh().seasons;
  S.seasons.sort((a, b) => a.start - b.start);
  // Exactly one open season: the latest. Close any earlier open one when the next begins.
  for (let i = 0; i < S.seasons.length - 1; i++) if (!S.seasons[i].end) S.seasons[i].end = S.seasons[i + 1].start;
  S.seasons[S.seasons.length - 1].end = null;
  const ids = new Set(S.seasons.map(s => s.id));
  for (const g of S.games) if (!ids.has(g.seasonId)) g.seasonId = (S.seasons.find(s => g.ended >= s.start && (!s.end || g.ended < s.end)) || S.seasons[S.seasons.length - 1]).id;
  if (S.ui.season !== 'all' && !ids.has(S.ui.season)) S.ui.season = currentSeason().id;
}
function replaceWithBackup(d) {
  for (const pd of pending.values()) clearTimeout(pd.timer);
  pending.clear(); undoStack = [];
  S.players = d.players; S.decks = d.decks; S.seasons = d.seasons; S.games = d.games; S.live = null;
  S.deleted = Object.assign({ games: {}, players: {}, decks: {}, seasons: {} }, d.deleted || {});
  if (d.settings) S.settings = Object.assign(fresh().settings, d.settings);
  S.setup = fresh().setup; S.lastBackup = d.savedAt || Date.now();
  fixSeasons(); save(true);
}

// ---------- Seasons ----------
const toDateInput = t => { const x = new Date(t); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const fromDateInput = v => { const [y, m, dd] = v.split('-').map(Number); return new Date(y, m - 1, dd).getTime(); };
function editSeason(s) {
  let confirmDel = false;
  openSheet('Edit season', body => {
    body.textContent = '';
    const n = S.games.filter(g => g.seasonId === s.id).length;
    const inp = el('input', { type: 'text', value: s.name, 'aria-label': 'Season name' });
    const start = el('input', { type: 'date', value: toDateInput(s.start), 'aria-label': 'Start date' });
    body.append(el('h3', { text: 'Name' }), inp, el('h3', { text: 'Started' }), start,
      el('p', { class: 'hint', text: s.end ? `Ended ${fmtDate(s.end)}. The next season’s start date sets when this one ends.` : 'This is the current season.' }),
      el('div', { style: 'margin-top:12px;display:flex;gap:8px;flex-wrap:wrap' },
        el('button', { class: 'btn gold', type: 'button', onclick: () => {
          s.name = inp.value.trim() || s.name;
          if (start.value) {
            s.start = fromDateInput(start.value);
            const sorted = S.seasons.slice().sort((a, b) => a.start - b.start);
            const i = sorted.indexOf(s);
            if (i > 0) sorted[i - 1].end = s.start;
          }
          s.updated = Date.now(); fixSeasons(); save(true); closeSheet(); render();
        } }, 'Save'),
        S.seasons.length > 1 && !n ? (confirmDel
          ? el('button', { class: 'btn danger', type: 'button', onclick: () => { forget('seasons', s.id); fixSeasons(); save(true); closeSheet(); render(); toast('Season deleted'); } }, 'Yes, delete it')
          : el('button', { class: 'btn danger', type: 'button', onclick: () => { confirmDel = true; refreshSheet(); } }, 'Delete season')) : null),
      n ? el('p', { class: 'hint', text: `${n} game${n === 1 ? ' is' : 's are'} in this season, so it can’t be deleted. Move them to another season from the Games page first.` }) : null);
    return 'Edit season';
  });
}
function newSeason() {
  openSheet('Start a new season', body => {
    body.textContent = '';
    const inp = el('input', { type: 'text', value: `Season ${S.seasons.length + 1}`, 'aria-label': 'New season name' });
    body.append(el('p', { class: 'muted', text: `${currentSeason().name} ends today. Players and decks carry over; each season keeps its own stats, and “All time” still shows everything.` }), inp,
      el('div', { style: 'margin-top:12px' }, el('button', { class: 'btn gold', type: 'button', onclick: () => {
        const now = Date.now(); const c = currentSeason(); if (c) { c.end = now; c.updated = now; }
        const s = { id: uid(), name: inp.value.trim() || `Season ${S.seasons.length + 1}`, start: now, end: null, updated: now };
        S.seasons.push(s); S.ui.season = s.id; save(true); closeSheet(); render(); toast(`${s.name} started`);
      } }, 'Start season')));
    return 'Start a new season';
  });
}
function seasonSummary() {
  const rows = S.seasons.slice().sort((a, b) => b.start - a.start).map(s => {
    const gs = S.games.filter(g => g.seasonId === s.id).sort((a, b) => a.ended - b.ended);
    const ps = playerStats(gs), cs = commanderStats(gs).sort((a, b) => b.games - a.games);
    const seats = gs.flatMap(g => g.seats.map(x => ({ g, s: x }))).filter(x => x.s.turnsTaken > 0);
    const n = seats.reduce((a, x) => a + x.s.turnsTaken, 0);
    const avgTurn = n ? seats.reduce((a, x) => a + x.s.totalTurnSeconds, 0) / n : null;
    const long = seats.slice().sort((a, b) => (b.s.longestTurnSeconds || 0) - (a.s.longestTurnSeconds || 0))[0];
    return { s, gs, champ: ps[0], cmd: cs[0], avgTurn, long: long && long.s.longestTurnSeconds ? long : null };
  });
  const tb = el('tbody', {}, rows.map(r => el('tr', { class: 'link', tabindex: '0', onclick: () => { S.ui.season = r.s.id; save(); render(); } },
    el('td', {}, el('b', { text: r.s.name }), el('div', { class: 'muted', style: 'font-size:12px', text: `${fmtShort(r.s.start)} – ${r.s.end ? fmtShort(r.s.end) : 'now'}` })),
    el('td', { class: 'r num', text: r.gs.length }),
    el('td', {}, r.champ ? `${playerById(r.champ.id).name} (${r.champ.wins} wins, ${pct(r.champ.wins, r.champ.games)})` : '—'),
    el('td', { class: 'hide-s' }, r.cmd ? r.cmd.name : '\u2014'),
    el('td', { class: 'r num hide-s' }, r.avgTurn ? clock(r.avgTurn) : '\u2014', r.long ? el('div', { class: 'muted', style: 'font-size:12px', text: `longest ${clock(r.long.s.longestTurnSeconds)} (${playerById(r.long.s.playerId) ? playerById(r.long.s.playerId).name : '?'})` }) : null))));
  return el('section', { class: 'band' }, el('div', { class: 'sechead' }, el('h2', { class: 'sec', text: 'Seasons' }), el('p', { text: 'Tap a season to see its stats.' })),
    el('div', { class: 'pad scroll' }, el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, el('th', { text: 'Season' }), el('th', { class: 'r', text: 'Games' }),
      el('th', { text: 'Leader' }), el('th', { class: 'hide-s', text: 'Most played commander' }), el('th', { class: 'r hide-s', text: 'Avg turn' }))), tb)));
}

function makeCSV() {
  const head = 'game_id,season,started,ended,duration_min,format,turns,how_it_ended,seat,turn_order,player,deck,commanders,colour_identity,final_life,poison,max_commander_damage_taken,out_on_turn,winner,turns_taken,avg_turn_sec,longest_turn_sec';
  const esc = s => { s = String(s == null ? '' : s); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const txt = s => /^[=+\-@]/.test(s || '') ? "'" + s : (s || '');
  const lines = [head];
  for (const g of S.games.slice().sort((a, b) => a.ended - b.ended)) for (const s of g.seats) {
    const p = playerById(s.playerId), d = deckById(s.deckId), season = S.seasons.find(x => x.id === g.seasonId);
    lines.push([g.id, txt(season ? season.name : ''), new Date(g.started).toISOString(), new Date(g.ended).toISOString(), Math.round((g.ended - g.started) / 60000),
      (FORMATS[g.format] || FORMATS.custom).title, g.turns, g.method || '', s.seat, s.order || '', txt(p ? p.name : ''), txt(d ? deckTitle(d) : ''), txt(d ? commanderLine(d) : ''),
      d ? ciKey(deckCI(d)) : '', s.finalLife, s.poison, s.maxCmd, s.outOnTurn == null ? '' : s.outOnTurn, s.won ? 'yes' : 'no',
      s.turnsTaken || '', s.turnsTaken ? Math.round(s.totalTurnSeconds / s.turnsTaken) : '', s.longestTurnSeconds || ''].map(esc).join(','));
  }
  return lines.join('\n') + '\n';
}
async function shareFile(name, text, type) {
  try {
    const f = new File([text], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return true; }
  } catch (e) { if (e && e.name === 'AbortError') return false; }
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch (e) { toast('This browser couldn’t save the file.'); return false; }
}

// =====================================================================
// Editors: player and deck
// =====================================================================
function editPlayer(p, done) {
  const isNew = !p;
  const draft = p ? { name: p.name, color: p.color } : { name: '', color: S.players.length % PALETTE.length };
  openSheet(isNew ? 'New player' : 'Edit player', body => {
    body.textContent = '';
    const inp = el('input', { type: 'text', value: draft.name, placeholder: 'Name', autocomplete: 'off', autocapitalize: 'words', 'aria-label': 'Player name' });
    inp.addEventListener('input', () => { draft.name = inp.value; });
    const colors = el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Colour' }, PALETTE.map((c, i) => el('button', {
      class: 'swatch', type: 'button', role: 'radio', 'aria-checked': String(draft.color === i), 'aria-label': c.name,
      style: `background:${c.css};${draft.color === i ? 'outline:3px solid #fff;outline-offset:2px' : ''}`, onclick: () => { draft.color = i; refreshSheet(); } })));
    const saveBtn = el('button', { class: 'btn gold', type: 'button', onclick: () => {
      const name = draft.name.trim();
      if (!name) { toast('Give the player a name.'); return; }
      if (S.players.some(x => x.name.toLowerCase() === name.toLowerCase() && (!p || x.id !== p.id))) { toast('There’s already a player with that name.'); return; }
      let target = p;
      if (isNew) { target = { id: uid(), name, color: draft.color, created: Date.now() }; S.players.push(target); }
      else { target.name = name; target.color = draft.color; }
      target.updated = Date.now();
      save(true); closeSheet(); if (done) done(target);
    } }, isNew ? 'Add player' : 'Save');
    body.append(el('h3', { text: 'Name' }), inp, el('h3', { text: 'Colour' }), colors, el('div', { style: 'margin-top:18px;display:flex;gap:8px;flex-wrap:wrap' }, saveBtn,
      !isNew && !S.games.some(g => g.seats.some(s => s.playerId === p.id)) ? el('button', { class: 'btn danger', type: 'button', onclick: () => {
        forget('players', p.id); S.decks.filter(d => d.playerId === p.id).forEach(d => forget('decks', d.id)); save(true); closeSheet(); go('#/players');
      } }, 'Delete player') : null));
    if (isNew) setTimeout(() => inp.focus(), 50);
    return isNew ? 'New player' : 'Edit player';
  });
}
function editDeck(d, playerId, done) {
  const isNew = !d;
  const draft = d ? JSON.parse(JSON.stringify(d)) : { id: uid(), playerId: playerId || (S.players[0] && S.players[0].id), name: '', commanders: [], tags: [], created: Date.now(), retired: false };
  let q = '', results = [], busy = false, err = '', slot = draft.commanders.length ? -1 : 0;
  let timer = null;
  // Only the results list is redrawn while typing. Rebuilding the search box
  // would drop the on-screen keyboard on iPad after every letter.
  let resBox = null, seq = 0;
  const drawResults = () => {
    if (!resBox || !resBox.isConnected) return;
    resBox.textContent = '';
    if (busy) resBox.append(el('p', { class: 'muted', text: 'Searching…' }));
    if (err) resBox.append(el('p', { class: 'muted', text: err }));
    for (const c of results) resBox.append(el('button', { class: 'result', type: 'button', role: 'option', onclick: () => pickCard(c) },
      el('img', { src: c.img, alt: '', loading: 'lazy' }), el('span', {}, el('b', { text: c.name }), el('small', { text: c.type }), pips(c.ci))));
    if (!busy && q.trim().length >= 2 && !results.length && !err) resBox.append(el('p', { class: 'muted', text: 'No matches on Scryfall.' }));
    if (q.trim().length >= 2) resBox.append(el('button', { class: 'btn ghost sm', type: 'button', onclick: () => pickCard({ name: q.trim(), id: null, ci: [], art: '', img: '', artist: '', pair: null }) }, `Use “${q.trim()}” without card data`));
  };
  const doSearch = async () => {
    const text = q.trim(), mine = ++seq;
    if (text.length < 2 && slot !== 1) { results = []; busy = false; err = ''; drawResults(); return; }
    const first = draft.commanders[0];
    const query = slot === 0 ? `${text} is:commander` : `${text} ${(first && first.pair && first.pair.q) || 'is:commander'}`;
    busy = true; err = ''; drawResults();
    let found = [], problem = '';
    try { found = (await SF.search(query.trim())).filter(c => slot === 0 || !first || c.name !== first.name); }
    catch (e) { problem = 'Couldn’t reach Scryfall. Check the connection, or type the name and use it as is.'; }
    if (mine !== seq) return;   // a newer search has started
    results = found; err = problem; busy = false; drawResults();
  };
  const pickCard = c => {
    const entry = { name: c.name, id: c.id, ci: c.ci, art: c.art, img: c.img, artist: c.artist, pair: c.pair };
    if (slot === 0) draft.commanders = [entry]; else draft.commanders[1] = entry;
    q = ''; results = [];
    slot = draft.commanders.length === 1 && entry.pair && slot === 0 ? -2 : -1;   // -2: offer the second slot
    refreshSheet();
  };
  openSheet(isNew ? 'New deck' : 'Edit deck', body => {
    // Keep focus in the search box across redraws.
    const hadFocus = document.activeElement && document.activeElement.id === 'sf-q';
    const caret = hadFocus ? document.activeElement.selectionStart : null;
    body.textContent = '';
    const pilot = el('select', { class: 'inp', 'aria-label': 'Pilot' }, S.players.map(p => el('option', { value: p.id, text: p.name })));
    pilot.value = draft.playerId || '';
    pilot.addEventListener('change', () => { draft.playerId = pilot.value; });
    body.append(el('h3', { text: 'Pilot' }), pilot);

    body.append(el('h3', { text: 'Commander' }));
    draft.commanders.forEach((c, i) => body.append(el('div', { class: 'chosen' }, c.art ? el('img', { src: c.art, alt: '' }) : null,
      el('div', {}, el('b', { text: c.name }), el('div', { class: 'muted', style: 'font-size:13px' }, i === 0 ? 'Commander' : (draft.commanders[0].pair ? draft.commanders[0].pair.label : 'Second commander'), ' ', pips(c.ci))),
      el('button', { class: 'btn ghost sm x', type: 'button', 'aria-label': `Remove ${c.name}`, onclick: () => { draft.commanders.splice(i, i === 0 ? 2 : 1); slot = draft.commanders.length ? -1 : 0; refreshSheet(); } }, icon('close')))));
    const first = draft.commanders[0];
    if (slot === -1 || slot === -2) {
      if (first && first.pair && draft.commanders.length < 2) body.append(el('button', { class: 'btn', type: 'button', style: 'margin-top:8px', onclick: () => {
        slot = 1; q = first.pair.exact || ''; results = []; refreshSheet(); doSearch();
      } }, icon('plus'), `Add ${first.pair.label.toLowerCase()}`));
      if (!first) body.append(el('button', { class: 'btn', type: 'button', onclick: () => { slot = 0; refreshSheet(); } }, 'Choose commander'));
    }
    if (slot === 0 || slot === 1) {
      const inp = el('input', { type: 'search', id: 'sf-q', value: q, placeholder: slot === 0 ? 'Search Scryfall for a commander…' : `Search for a ${first && first.pair ? first.pair.label.toLowerCase() : 'second commander'}…`, autocomplete: 'off', 'aria-label': 'Card search' });
      inp.addEventListener('input', () => { q = inp.value; clearTimeout(timer); timer = setTimeout(doSearch, 350); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); doSearch(); } });
      body.append(inp);
      if (hadFocus) setTimeout(() => { inp.focus(); try { inp.setSelectionRange(caret, caret); } catch (e) {} }, 0);
      resBox = el('div', { class: 'results', role: 'listbox', 'aria-label': 'Search results' });
      body.append(resBox);
      drawResults();
      if (slot === 1) body.append(el('button', { class: 'btn ghost sm', type: 'button', style: 'margin-top:8px', onclick: () => { slot = -1; q = ''; results = []; refreshSheet(); } }, 'No partner'));
    }

    const nm = el('input', { type: 'text', value: draft.name, placeholder: first ? first.name : 'Deck name', autocomplete: 'off', 'aria-label': 'Deck name' });
    nm.addEventListener('input', () => { draft.name = nm.value; });
    body.append(el('h3', { text: 'Deck name (optional)' }), nm);

    body.append(el('h3', { text: 'Archetypes' }), el('div', { class: 'chips' }, ARCHETYPES.map(t => el('button', {
      class: 'chipsel', type: 'button', 'aria-pressed': String(draft.tags.includes(t)),
      onclick: () => { draft.tags = draft.tags.includes(t) ? draft.tags.filter(x => x !== t) : draft.tags.concat(t).slice(-3); refreshSheet(); } }, t))),
      el('p', { class: 'hint', text: 'Up to three.' }));

    const saveBtn = el('button', { class: 'btn gold', type: 'button', onclick: () => {
      if (!draft.playerId) { toast('Choose a pilot.'); return; }
      if (!draft.commanders.length && !draft.name.trim()) { toast('Choose a commander or name the deck.'); return; }
      draft.name = draft.name.trim();
      draft.updated = Date.now();
      if (draft.name && first && draft.name === first.name) draft.name = '';
      if (isNew) S.decks.push(draft); else Object.assign(d, draft);
      save(true); closeSheet(); if (done) done(isNew ? draft : d);
    } }, isNew ? 'Add deck' : 'Save deck');
    const foot = el('div', { style: 'margin-top:18px;display:flex;gap:8px;flex-wrap:wrap' }, saveBtn);
    if (!isNew) {
      foot.append(el('button', { class: 'btn', type: 'button', onclick: () => { d.retired = !d.retired; d.updated = Date.now(); save(true); closeSheet(); render(); } }, d.retired ? 'Bring back' : 'Retire deck'));
      if (!S.games.some(g => g.seats.some(s => s.deckId === d.id))) foot.append(el('button', { class: 'btn danger', type: 'button', onclick: () => { forget('decks', d.id); save(true); closeSheet(); go('#/decks'); } }, 'Delete deck'));
    }
    body.append(foot);
    return isNew ? 'New deck' : 'Edit deck';
  });
}

// =====================================================================
// Sheets
// =====================================================================
let sheet = null, sheetDraw = null;
function openSheet(title, draw, flip) {
  closeSheet();
  const body = el('div', { class: 'sheet-b' });
  const h = el('h2');
  const dlg = el('dialog', { 'aria-label': title }, el('div', { class: 'sheet' },
    el('div', { class: 'sheet-h' }, h, el('button', { class: 'btn sm', type: 'button', onclick: closeSheet }, 'Close')), body));
  dlg.addEventListener('close', () => { if (sheet === dlg) { sheet = null; sheetDraw = null; } dlg.remove(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); });
  if (flip) dlg.classList.add('flip');
  document.body.append(dlg);
  sheet = dlg;
  sheetDraw = () => { const t = draw(body); h.textContent = t || title; };
  sheetDraw();
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
}
function refreshSheet() { if (sheet && sheetDraw) sheetDraw(); }
function closeSheet() { if (!sheet) return; const d = sheet; sheet = null; sheetDraw = null; try { d.close(); } catch (e) {} d.remove(); }

function puckRow() {
  const box = el('div');
  const draw = () => {
    box.textContent = '';
    const c = puckConfig();
    const dot = el('span', { class: 'puckdot' + (Puck.status === 'connected' ? ' on' : /connecting|waiting|reconnecting/.test(Puck.status) ? ' busy' : '') });
    box.append(el('div', { class: 'row' }, el('span', { class: 'lab', style: 'display:flex;align-items:center;gap:10px' }, dot,
      'Turn Puck: ' + Puck.label() + (Puck.status === 'connected' ? ` (${normCode(c.code)})` : '')),
      c.enabled
        ? el('button', { class: 'btn danger', type: 'button', onclick: () => { savePuckConfig({ ...puckConfig(), enabled: false }); Puck.stop(); } }, 'Disconnect')
        : null));
    if (c.enabled && Puck.status !== 'error') return;
    const f = (label, key, attrs) => {
      const inp = el('input', Object.assign({ type: 'text', value: c[key] || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': label }, attrs || {}));
      inp.addEventListener('input', () => { c[key] = inp.value; });
      return el('label', { class: 'fld' }, el('span', { text: label }), inp);
    };
    box.append(el('div', { class: 'puckform' },
      f('Relay address', 'url', { placeholder: 'e.g. abc123.ala.us-east-1.emqxsl.com' }),
      f('Username', 'user'),
      f('Password', 'pass', { type: 'password' }),
      f('Puck code', 'code', { placeholder: 'shown when you set up the puck', autocapitalize: 'characters' })),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' },
        el('button', { class: 'btn gold', type: 'button', onclick: () => {
          if (!brokerUrl(c.url) || !normCode(c.code)) { toast('Fill in the relay address and the puck code.'); return; }
          savePuckConfig({ ...c, code: normCode(c.code), enabled: true }); Puck.retries = 0; ensureAudio(); Puck.start();
        } }, 'Connect puck')),
      el('p', { class: 'hint', text: 'The puck and this app meet through a free online relay, so both need Wi-Fi with internet. These details stay on this device and aren’t included in backups. The setup guide is in the puck folder of the GitHub repository.' }));
  };
  draw();
  box._redraw = draw;
  puckRows.add(box);
  return box;
}
const puckRows = new Set();

// =====================================================================
// The table
// =====================================================================
const panels = new Map();
let ctl = null;
function renderTable() {
  const g = S.live, n = g.players.length, bottomCount = n - Math.floor(n / 2);
  const bottom = g.players.slice(0, bottomCount), top = g.players.slice(bottomCount).reverse();
  const table = el('main', { class: 'table', 'aria-label': 'Game table' });
  if (top.length) table.append(el('div', { class: 'trow' }, top.map(p => buildPanel(p, true))));
  table.append(buildControls());
  table.append(el('div', { class: 'trow' }, bottom.map(p => buildPanel(p, false))));
  // Big pass-turn buttons down both edges, for when no Turn Puck is connected.
  passBtns = ['left', 'right'].map(side => {
    const nxt = el('small'), b = el('button', { class: 'passbtn ' + side, type: 'button' }, el('span', { class: 'pt' }, el('b', { text: 'Pass turn' }), nxt));
    b.addEventListener('click', () => { ensureAudio(); passTurn(); });
    b._next = nxt;
    table.append(b);
    return b;
  });
  app.append(table);
  updateGame();
}
// Several players tapping at once looks like a pinch to iOS, which then cancels the taps.
// On the table, stop the browser from treating multi-finger touches as gestures.
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => { if (route().name === 'play') e.preventDefault(); }, { passive: false }));
document.addEventListener('touchmove', e => { if (route().name === 'play' && e.touches.length > 1) e.preventDefault(); }, { passive: false });
function holdButton(cls, sym, label, sign, id) {
  const b = el('button', { class: 'tap ' + cls, type: 'button', 'aria-label': `${label} (tap for 1, hold for 10)` }, el('span', { 'aria-hidden': 'true', text: sym }));
  let t = null, rep = null, held = false;
  const stop = () => { clearTimeout(t); clearInterval(rep); t = null; rep = null; };
  b.addEventListener('pointerdown', e => {
    e.preventDefault(); ensureAudio(); held = false; stop();
    try { b.setPointerCapture(e.pointerId); } catch (err) {}
    t = setTimeout(() => { held = true; adjustLife(id, 10 * sign); rep = setInterval(() => adjustLife(id, 10 * sign), 650); }, 450);
  });
  b.addEventListener('pointerup', () => { const wasHeld = held; const pend = t || rep; stop(); if (pend && !wasHeld) adjustLife(id, sign); });
  b.addEventListener('pointercancel', stop);
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); adjustLife(id, sign); } });
  return b;
}
function buildPanel(p, flip) {
  const id = p.id;
  const crown = icon('crown', true); crown.classList.add('crown');
  const name = el('b'), deck = el('span'), times = el('span', { class: 'ptimes num' });
  const ctr = el('button', { class: 'ctr', type: 'button', onclick: () => openCounters(id, flip) }, icon('sliders'));
  const pend = el('span', { class: 'pend num' }), life = el('span', { class: 'life num', role: 'status' });
  const chips = el('div', { class: 'pchips' });
  const outBox = el('div', { class: 'out', hidden: true }, el('b', { text: 'Out' }), el('span'));
  const root = el('section', { class: 'panel' + (flip ? ' flip' : ''), style: `--pc:${pal(p.color).css}` }, bgImg(p.art),
    el('div', { class: 'taps' }, holdButton('minus', '−', 'Lose life', -1, id), holdButton('plus', '+', 'Gain life', 1, id)),
    el('div', { class: 'face' }, pend, life),
    el('div', { class: 'ph' }, crown, el('div', { class: 'who' }, name, deck, times), ctr),
    chips, outBox);
  panels.set(id, { root, crown, name, deck, times, ctr, pend, life, chips, outBox });
  return root;
}
function buildControls() {
  const btn = (ic, label, cls, fn) => el('button', { class: 'btn ' + (cls || ''), type: 'button', onclick: fn, 'aria-label': label }, icon(ic), el('span', { class: 'lbl', text: label }));
  const end = btn('flag', 'End', '', openEnd), undoB = btn('undo', 'Undo', '', undo), first = btn('dice', 'Random first', '', randomFirst);
  const small = el('small'), who = el('b');
  const next = btn('next', 'Next turn', 'light', () => { ensureAudio(); passTurn(); });
  const tclock = el('b', { class: 'num' }), gclock = el('small', { class: 'num' });
  const dot = el('span', { class: 'puckdot' });
  const puck = el('button', { class: 'btn', type: 'button', onclick: openPuck, 'aria-label': 'Turn puck' }, dot, el('span', { class: 'lbl', text: 'Puck' }));
  const log = btn('list', 'Log', '', openLog);
  const home = el('a', { class: 'btn', href: '#/', 'aria-label': 'Home (the game keeps running)' }, icon('home'));
  ctl = { end, undoB, first, small, who, tclock, gclock, dot, puck };
  return el('div', { class: 'bar-ctl' }, home, end, undoB, el('span', { class: 'spacer' }), first,
    el('div', { class: 'turninfo', 'aria-live': 'polite' }, small, who), next, el('span', { class: 'spacer' }),
    el('div', { class: 'clocks' }, tclock, gclock), puck, log);
}
function updatePanel(id) {
  const g = S.live, p = findP(id), r = panels.get(id);
  if (!g || !p || !r) return;
  const active = g.players[g.activeIndex] && g.players[g.activeIndex].id === id;
  r.root.classList.toggle('active', !!active);
  r.crown.style.visibility = active ? 'visible' : 'hidden';
  r.name.textContent = p.name; r.deck.textContent = p.deckName || '';
  drawTimes(g, p, r, Date.now());
  r.ctr.setAttribute('aria-label', `Counters and commander damage for ${p.name}`);
  const pd = pending.get(id);
  r.pend.textContent = pd && pd.delta ? signed(pd.delta) : ' ';
  r.life.textContent = p.life;
  r.life.setAttribute('aria-label', `${p.name}: ${p.life} life`);
  r.chips.textContent = '';
  const chip = (ic, v, label) => { if (v) r.chips.append(el('button', { class: 'pchip num', type: 'button', 'aria-label': `${label}: ${v}`, onclick: () => openCounters(id, r.root.classList.contains('flip')) }, icon(ic, true), String(v))); };
  chip('drop', p.poison, 'Poison');
  if (g.format === 'commander') chip('shield', maxCmd(p), 'Most commander damage from one player');
  chip('bolt', p.energy, 'Energy'); chip('star', p.experience, 'Experience');
  const why = outReason(g, p);
  r.outBox.hidden = !why; r.outBox.lastChild.textContent = why || '';
}
function updateControls() {
  if (ctl && S.live) {
    const g = S.live, ls = lastStanding(g), act = g.players[g.activeIndex];
    ctl.small.textContent = ls ? `${ls.name} is last standing` : `Turn ${g.turn}`;
    ctl.who.textContent = act ? act.name : '';
    ctl.end.classList.toggle('warn', !!ls);
    ctl.end.lastChild.textContent = ls ? 'End game' : 'End';
    ctl.end.setAttribute('aria-label', ls ? 'End game' : 'End');
    ctl.undoB.disabled = !undoStack.length;
    ctl.first.hidden = g.turn !== 1;
    const showPass = Puck.status !== 'connected';
    const tableEl = document.querySelector('.table');
    if (tableEl) tableEl.classList.toggle('has-pass', showPass);
    const nxt = g.players[nextAliveIndex(g)];
    for (const b of passBtns) {
      b.hidden = !showPass;
      b.style.setProperty('--pc', act ? pal(act.color).css : '#333');
      b.setAttribute('aria-label', `Pass the turn${act ? ' (' + act.name + '’s turn now)' : ''}${nxt ? ', next is ' + nxt.name : ''}`);
      b._next.textContent = nxt ? 'Next: ' + nxt.name : '';
    }
    ctl.dot.className = 'puckdot' + (Puck.status === 'connected' ? ' on' : /ing/.test(Puck.status) ? ' busy' : '');
    ctl.puck.setAttribute('aria-label', 'Turn puck: ' + Puck.label());
    updateClocks(Date.now());
  }
  for (const row of puckRows) { if (row.isConnected) row._redraw(); else puckRows.delete(row); }
}
function drawTimes(g, p, r, now) {
  const t = showTimes() ? liveTimes(g, p, now) : null;
  r.times.hidden = !t;
  if (t) r.times.textContent = `Avg ${t.avg == null ? '\u2014' : clock(t.avg)} \u00b7 Longest ${clock(t.longest)}`;
}
function updateClocks(now) {
  if (!ctl || !S.live) return;
  for (const p of S.live.players) { const r = panels.get(p.id); if (r) drawTimes(S.live, p, r, now); }
  ctl.tclock.textContent = clock(turnElapsed(now));
  ctl.tclock.classList.toggle('over', overTime(now));
  ctl.gclock.textContent = 'Game ' + clock((now - S.live.started) / 1000);
}
function updateGame() {
  if (!S.live || !panels.size) return;
  for (const p of S.live.players) updatePanel(p.id);
  updateControls(); refreshSheet();
}
function counterRow(ic, color, name, value, onChange) {
  const i = icon(ic, true); i.classList.add('ic'); if (color) i.style.color = color;
  return el('div', { class: 'crow' }, i, el('span', { class: 'nm', text: name }),
    el('button', { class: 'round', type: 'button', 'aria-label': `Decrease ${name}`, onclick: () => onChange(-1) }, '−'),
    el('output', { class: 'num', text: value }),
    el('button', { class: 'round', type: 'button', 'aria-label': `Increase ${name}`, onclick: () => onChange(1) }, '+'));
}
function openCounters(id, flip) {
  openSheet('Counters', body => {
    const g = S.live, p = findP(id);
    body.textContent = '';
    if (!g || !p) { body.append(el('p', { text: 'This game has ended.' })); return 'Counters'; }
    body.append(el('h3', { text: 'Life' }), counterRow('heart', '#f87171', 'Life', p.life, d => adjustLife(id, d)));
    body.append(el('h3', { text: 'Counters' }),
      counterRow('drop', '#a3e635', 'Poison', p.poison, d => adjustCounter(id, 'poison', 'poison', d)),
      counterRow('bolt', '#facc15', 'Energy', p.energy, d => adjustCounter(id, 'energy', 'energy', d)),
      counterRow('star', '#60a5fa', 'Experience', p.experience, d => adjustCounter(id, 'experience', 'experience', d)));
    if (g.format === 'commander') {
      body.append(el('h3', { text: 'Commander damage taken' }));
      for (const s of g.players) if (s.id !== id) body.append(counterRow('shield', pal(s.color).css, s.name, (p.cmd && p.cmd[s.id]) || 0, d => commanderDamage(s.id, id, d)));
      body.append(el('p', { class: 'hint', text: 'Commander damage also comes off life. 21 from one commander puts a player out.' }));
    }
    body.append(el('div', { style: 'margin-top:16px' }, el('button', { class: 'btn ' + (p.conceded ? '' : 'danger'), type: 'button', onclick: () => toggleConcede(id) }, p.conceded ? 'Undo concede' : 'Concede')));
    return p.name;
  }, flip);
}
function openLog() {
  openSheet('Game log', body => {
    body.textContent = '';
    if (!S.live) return 'Game log';
    const tog = el('input', { type: 'checkbox', class: 'switch', id: 'sw-times-live' });
    tog.checked = showTimes();
    tog.addEventListener('change', () => { S.settings.showTurnTimes = tog.checked; save(); updateGame(); });
    body.append(el('div', { class: 'row', style: 'margin-bottom:10px' }, el('label', { for: 'sw-times-live', class: 'lab', text: 'Show turn times on the table' }), tog));
    for (const e of S.live.log.slice().reverse()) body.append(el('div', { class: 'logline' },
      el('time', { class: 'num', text: new Date(e.t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) }), el('span', { text: e.text })));
    return 'Game log';
  });
}
function openPuck() {
  openSheet('Turn Puck', body => {
    body.textContent = '';
    body.append(puckRow(), el('p', { class: 'hint', text: 'The active player presses the puck to pass the turn, then hands it on. It lights up in the next player’s colour.' }));
    return 'Turn Puck';
  });
}
function openEnd() {
  commitAll();
  const g = S.live; if (!g) return;
  const ls = lastStanding(g);
  let winner = ls ? ls.id : null, method = null, confirmDiscard = false;
  openSheet('End game', body => {
    body.textContent = '';
    if (!S.live) return 'End game';
    body.append(el('h3', { text: 'Who won?' }));
    const pick = (id, title, sub, color, art) => el('button', { class: 'pick', type: 'button', role: 'radio', 'aria-checked': String(winner === id), onclick: () => { winner = id; refreshSheet(); } },
      art ? el('img', { src: art, alt: '' }) : el('span', { class: 'dot', style: color ? `background:${color}` : '' }),
      el('span', { class: 'nm' }, title, sub ? el('span', { text: sub }) : null));
    body.append(el('div', { role: 'radiogroup', 'aria-label': 'Winner' },
      S.live.players.map(p => pick(p.id, p.name, [p.deckName, `${p.life} life`].filter(Boolean).join(' · '), pal(p.color).css, p.art)),
      pick(null, 'No winner (draw)', '', null, null)));
    body.append(el('h3', { text: 'How did it end? (optional)' }), el('div', { class: 'chips' }, METHODS.map(m => el('button', {
      class: 'chipsel', type: 'button', 'aria-pressed': String(method === m), onclick: () => { method = method === m ? null : m; refreshSheet(); } }, m))));
    body.append(el('p', { class: 'hint', text: `${S.live.turn} turns · ${clock((Date.now() - S.live.started) / 1000)} · saves to ${currentSeason().name}` }));
    body.append(el('div', { style: 'margin-top:12px;display:flex;gap:8px;flex-wrap:wrap' },
      el('button', { class: 'btn gold', type: 'button', onclick: () => finishGame(winner, method) }, 'Save game'),
      el('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Keep playing')));
    body.append(el('div', { style: 'margin-top:18px' }, confirmDiscard
      ? el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, el('span', { class: 'muted', text: 'Discard without saving?' }),
          el('button', { class: 'btn danger', type: 'button', onclick: () => { closeGame(); toast('Game discarded'); } }, 'Discard game'),
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { confirmDiscard = false; refreshSheet(); } }, 'Cancel'))
      : el('button', { class: 'btn danger', type: 'button', onclick: () => { confirmDiscard = true; refreshSheet(); } }, 'Discard game')));
    return 'End game';
  });
}

// =====================================================================
// Start
// =====================================================================
render();
Sounds.init();
Puck.start();
// Register the offline cache under this version's address, so each release replaces the last.
let swReg = null;
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent(APP_VERSION), { updateViaCache: 'none' }).then(r => { swReg = r; }).catch(() => {});
}
// Say so once when a new version first opens on this device.
try {
  const seen = localStorage.getItem('dialcounter.version');
  if (seen && seen !== APP_VERSION) setTimeout(() => toast(`Updated to version ${APP_VERSION}`), 600);
  localStorage.setItem('dialcounter.version', APP_VERSION);
} catch (e) {}
async function checkForUpdate() {
  toast('Checking for updates…');
  try {
    const r = await fetch('version.js?check=' + Date.now(), { cache: 'no-store' });
    const m = (await r.text()).match(/APP_VERSION\s*=\s*'([^']+)'/);
    if (!m) throw new Error('no version');
    if (m[1] === APP_VERSION) { toast(`You’re on the latest version (${APP_VERSION})`); return; }
    toast(`Version ${m[1]} is available. Reloading…`);
    commitAll(); save(true);
    try { if (swReg) await swReg.unregister(); const ks = await caches.keys(); await Promise.all(ks.filter(k => !k.endsWith('-art')).map(k => caches.delete(k))); } catch (e) {}
    setTimeout(() => location.reload(), 900);
  } catch (e) { toast('Couldn’t check for updates. Are you online?'); }
}
})();
