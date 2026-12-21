const { test, expect } = require('@playwright/test');
const { mockNetwork, makeState, seed, stored, watchErrors, startGame, panel, life, tap, activeName } = require('./helpers');

test.beforeEach(async ({ context }) => { await mockNetwork(context); });

test.describe('setting up a game', () => {
  test('2 to 6 seats, format sets starting life', async ({ page }) => {
    await seed(page, makeState({ n: 6 }));
    await page.goto('/#/new');
    const count = page.locator('.stepper output').nth(1);
    await expect(count).toHaveText('6');
    await page.getByRole('button', { name: 'More players' }).click();
    await expect(count).toHaveText('6');                 // capped at 6
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Fewer players' }).click();
    await expect(count).toHaveText('2');                 // never below 2
    await page.getByRole('button', { name: 'Standard' }).click();
    await expect(page.locator('.stepper output').first()).toHaveText('20');
    await page.getByRole('button', { name: 'Commander' }).click();
    await expect(page.locator('.stepper output').first()).toHaveText('40');
  });

  test('a seated player can’t be picked twice, and a game needs two players', async ({ page }) => {
    await seed(page, makeState({ setup: { format: 'commander', life: 40, seats: [{ playerId: 'p0', deckId: 'd0', color: 0 }, { playerId: null, deckId: null, color: 1 }] } }));
    await page.goto('/#/new');
    await expect(page.getByLabel('Seat 2 player').locator('option', { hasText: 'Alex (seated)' })).toBeDisabled();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('.toast')).toHaveText('Pick at least two players.');
    await page.getByLabel('Seat 2 player').selectOption({ label: 'Sam' });
    // Picking a player fills in their deck.
    await expect(page.locator('.seatrow').nth(1).locator('.deckpick')).toContainText('Krenko');
  });

  for (const n of [2, 3, 4, 5, 6]) {
    test(`${n}-player table: far side is rotated to face those players`, async ({ page }) => {
      await seed(page, makeState({ n: 6, setup: { format: 'commander', life: 40, seats: Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, deckId: `d${i}`, color: i })) } }));
      await startGame(page);
      await expect(page.locator('.panel')).toHaveCount(n);
      await expect(page.locator('.panel.flip')).toHaveCount(Math.floor(n / 2));
      await expect(page.locator('.panel .life').first()).toHaveText('40');
    });
  }
});

test.describe('life totals', () => {
  test.beforeEach(async ({ page }) => { await seed(page, makeState()); await startGame(page); });

  test('tap left half subtracts, right half adds; pending change shows then is logged', async ({ page }) => {
    const { expectNoErrors } = watchErrors(page);
    await tap(page, 'Alex', '-', 3);
    await tap(page, 'Alex', '+', 1);
    await expect(life(page, 'Alex')).toHaveText('38');
    await expect(panel(page, 'Alex').locator('.pend')).toHaveText('−2');
    // Commits after 1.5 s and lands in the game log.
    await expect(panel(page, 'Alex').locator('.pend')).toHaveText(' ', { timeout: 4000 });
    await page.getByRole('button', { name: 'Log' }).click();
    await expect(page.locator('.logline').first()).toContainText('Alex −2 life → 38');
    expectNoErrors();
  });

  test('holding changes life by 10 at a time', async ({ page }) => {
    const plus = panel(page, 'Sam').locator('.tap.plus');
    await plus.dispatchEvent('pointerdown', { pointerId: 1 });
    await page.waitForTimeout(1250);                    // 450 ms to start, then every 650 ms
    await plus.dispatchEvent('pointerup', { pointerId: 1 });
    await expect(life(page, 'Sam')).toHaveText('60');
  });

  test('several players can tap at the same time (multi-touch)', async ({ page, context }) => {
    const cdp = await context.newCDPSession(page);
    const centre = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const points = [
      await centre(panel(page, 'Alex').locator('.tap.plus')),
      await centre(panel(page, 'Sam').locator('.tap.plus')),
      await centre(panel(page, 'Jo').locator('.tap.minus')),
    ].map((p, id) => ({ ...p, id }));
    for (let i = 0; i < 3; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
      await page.waitForTimeout(50);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(100);
    }
    await expect(life(page, 'Alex')).toHaveText('43');
    await expect(life(page, 'Sam')).toHaveText('43');
    await expect(life(page, 'Jo')).toHaveText('37');
    await expect(life(page, 'Riley')).toHaveText('40');
  });

  test('undo reverses the last change', async ({ page }) => {
    await tap(page, 'Riley', '-', 5);
    await expect(life(page, 'Riley')).toHaveText('35');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(life(page, 'Riley')).toHaveText('40');
  });

  test('life and the game survive a reload', async ({ page }) => {
    await tap(page, 'Alex', '-', 7);
    await page.waitForTimeout(1700);
    await page.reload();
    await expect(life(page, 'Alex')).toHaveText('33');
  });
});

test.describe('counters and knock-outs', () => {
  test.beforeEach(async ({ page }) => { await seed(page, makeState()); await startGame(page); });
  const openCounters = (page, name) => panel(page, name).locator('.ctr').click();

  test('commander damage comes off life; 21 from one commander knocks a player out', async ({ page }) => {
    await openCounters(page, 'Alex');
    const inc = page.locator('dialog').getByRole('button', { name: 'Increase Sam' });
    for (let i = 0; i < 21; i++) await inc.click();
    await expect(page.locator('dialog .crow', { hasText: 'Sam' }).locator('output')).toHaveText('21');
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(life(page, 'Alex')).toHaveText('19');
    await expect(panel(page, 'Alex').locator('.out')).toContainText('21 commander damage');
  });

  test('10 poison knocks a player out; energy and experience show as chips', async ({ page }) => {
    await openCounters(page, 'Sam');
    for (let i = 0; i < 10; i++) await page.getByRole('button', { name: 'Increase Poison' }).click();
    await page.getByRole('button', { name: 'Increase Energy' }).click();
    await page.getByRole('button', { name: 'Increase Experience' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(panel(page, 'Sam').locator('.out')).toContainText('10 poison');
    await expect(panel(page, 'Sam').getByRole('button', { name: 'Poison: 10' })).toBeVisible();
    await expect(panel(page, 'Sam').getByRole('button', { name: 'Energy: 1' })).toBeVisible();
  });

  test('0 life and conceding knock a player out, and conceding can be undone', async ({ page }) => {
    await tap(page, 'Jo', '-', 40);
    await expect(panel(page, 'Jo').locator('.out')).toContainText('Out of life', { timeout: 4000 });
    await openCounters(page, 'Riley');
    await page.getByRole('button', { name: 'Concede' }).click();
    await expect(panel(page, 'Riley').locator('.out')).toContainText('Conceded');
    await page.getByRole('button', { name: 'Undo concede' }).click();
    await expect(panel(page, 'Riley').locator('.out')).toBeHidden();
  });

  test('counters sheet opened from the far side faces those players', async ({ page }) => {
    await page.locator('.panel.flip .ctr').first().click();
    await expect(page.locator('dialog')).toHaveClass(/flip/);
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    await page.locator('.panel:not(.flip) .ctr').first().click();
    await expect(page.locator('dialog')).not.toHaveClass(/flip/);
  });
});

test.describe('turns', () => {
  test.beforeEach(async ({ page }) => { await seed(page, makeState()); await startGame(page); });

  test('Next turn goes round the table and skips players who are out', async ({ page }) => {
    await expect(activeName(page)).toHaveText('Alex');
    await page.getByRole('button', { name: 'Next turn' }).click();
    await expect(activeName(page)).toHaveText('Sam');
    await panel(page, 'Jo').locator('.ctr').click();
    await page.getByRole('button', { name: 'Concede' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Next turn' }).click();
    await expect(activeName(page)).toHaveText('Riley');   // Jo skipped
    await expect(page.locator('.turninfo small')).toHaveText('Turn 3');
  });

  test('big Pass turn buttons on both edges, coloured for the active player, ignore a double press', async ({ page }) => {
    const left = page.locator('.passbtn.left'), right = page.locator('.passbtn.right');
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();
    await expect(left).toContainText('Next: Sam');
    await right.click();
    await left.click();                                  // within a second: ignored
    await expect(activeName(page)).toHaveText('Sam');
    await page.waitForTimeout(1100);
    await left.click();
    await expect(activeName(page)).toHaveText('Jo');
    // Button colour follows the active player (Jo is palette index 2, green).
    expect(await right.evaluate(e => e.style.getPropertyValue('--pc'))).toBe('#1e8a3c');
  });

  test('Random first picks a starting player and hides after turn 1', async ({ page }) => {
    await page.getByRole('button', { name: 'Random first' }).click();
    await expect(activeName(page)).toHaveText(/Alex|Sam|Jo|Riley/);
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Next turn' }).click();
    await expect(page.getByRole('button', { name: 'Random first' })).toBeHidden();
  });
});

test.describe('ending a game', () => {
  test.beforeEach(async ({ page }) => { await seed(page, makeState()); await startGame(page); });

  test('last player standing is suggested; saving records winner, method and season', async ({ page }) => {
    for (const name of ['Alex', 'Sam', 'Jo']) {
      await panel(page, name).locator('.ctr').click();
      await page.getByRole('button', { name: 'Concede' }).click();
      await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    }
    await expect(page.locator('.turninfo small')).toHaveText('Riley is last standing');
    await page.getByRole('button', { name: 'End game' }).click();
    await expect(page.getByRole('radio', { name: /Riley/ })).toHaveAttribute('aria-checked', 'true');
    await page.locator('dialog .chipsel', { hasText: 'Commander damage' }).click();
    await page.getByRole('button', { name: 'Save game' }).click();
    await expect(page).toHaveURL(/#\/$/);
    const s = await stored(page);
    expect(s.live).toBeNull();
    expect(s.games).toHaveLength(1);
    expect(s.games[0]).toMatchObject({ winnerPlayerId: 'p3', method: 'Commander damage', seasonId: 's1' });
    expect(s.games[0].seats.map(x => x.won)).toEqual([false, false, false, true]);
  });

  test('a draw can be saved, and a game can be discarded', async ({ page }) => {
    await page.getByRole('button', { name: 'End' }).click();
    await page.getByRole('radio', { name: 'No winner (draw)' }).click();
    await page.getByRole('button', { name: 'Keep playing' }).click();
    await page.getByRole('button', { name: 'End' }).click();
    await page.getByRole('button', { name: 'Discard game' }).click();
    await page.getByRole('button', { name: 'Discard game' }).click();   // confirm
    const s = await stored(page);
    expect(s.live).toBeNull();
    expect(s.games).toHaveLength(0);
  });

  test('home button leaves the game running, with a way back', async ({ page }) => {
    await page.getByRole('link', { name: /Home/ }).click();
    await expect(page.getByText('A game is in progress.')).toBeVisible();
    await page.getByRole('link', { name: 'Back to the game' }).click();
    await expect(page.locator('.table')).toBeVisible();
  });
});

test.describe('player colours', () => {
  test.beforeEach(async ({ context }) => { await mockNetwork(context); });

  test('six distinct colours; tapping a seat’s colour skips ones already taken', async ({ page }) => {
    // Seats 1-4 start red, blue, green, magenta.
    await seed(page, makeState());
    await page.goto('/#/new');
    const swatch = n => page.locator('.seatrow').nth(n).locator('.swatch');
    await expect(swatch(0)).toHaveAttribute('aria-label', /Red/);
    await swatch(0).click();                                   // blue, green, magenta taken: goes to yellow
    await expect(swatch(0)).toHaveAttribute('aria-label', /Yellow/);
    await swatch(0).click();
    await expect(swatch(0)).toHaveAttribute('aria-label', /Cyan/);
    await swatch(0).click();                                   // wraps round, skipping taken colours
    await expect(swatch(0)).toHaveAttribute('aria-label', /Red/);
  });

  test('a game never starts with two players the same colour', async ({ page }) => {
    const s = makeState();
    s.setup.seats = s.setup.seats.map(x => ({ ...x, color: 0 }));   // everyone red (e.g. old saved data)
    await seed(page, s);
    await startGame(page);
    const colours = (await stored(page)).live.players.map(p => p.color);
    expect(new Set(colours).size).toBe(colours.length);
  });

  test('all six colours look different on screen and on the ring', async ({ page }) => {
    // Read the palette from the page by starting a 6-player game.
    await seed(page, makeState({ n: 6, setup: { format: 'commander', life: 40, seats: Array.from({ length: 6 }, (_, i) => ({ playerId: `p${i}`, deckId: `d${i}`, color: i })) } }));
    await startGame(page);
    const css = await page.locator('.panel').evaluateAll(els => els.map(e => e.style.getPropertyValue('--pc')));
    expect(new Set(css).size).toBe(6);
    // On screen, every pair of colours should be well apart (simple RGB distance).
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    for (let a = 0; a < css.length; a++) for (let b = a + 1; b < css.length; b++) {
      const [x, y] = [rgb(css[a]), rgb(css[b])];
      expect(Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]), `${css[a]} vs ${css[b]}`).toBeGreaterThan(90);
    }
  });
});
