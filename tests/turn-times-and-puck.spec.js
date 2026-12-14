const { test, expect } = require('@playwright/test');
const { mockNetwork, makeState, makeGame, seed, stored, startGame, panel, activeName } = require('./helpers');

test.beforeEach(async ({ context }) => { await mockNetwork(context); });

test.describe('turn times', () => {
  test('live average and longest per player; the running turn counts toward longest', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-14T19:00:00') });
    await seed(page, makeState());
    await startGame(page);
    await page.clock.runFor('01:30');                          // Alex: 1:30
    await page.getByRole('button', { name: 'Next turn' }).click();
    await page.clock.runFor('03:00');                          // Sam: 3:00
    await page.getByRole('button', { name: 'Next turn' }).click();
    await page.clock.runFor('00:45');                          // Jo is still going
    await expect(panel(page, 'Alex').locator('.ptimes')).toHaveText('Avg 1:30 · Longest 1:30');
    await expect(panel(page, 'Sam').locator('.ptimes')).toHaveText('Avg 3:00 · Longest 3:00');
    await expect(panel(page, 'Jo').locator('.ptimes')).toHaveText('Avg — · Longest 0:45');
    await expect(panel(page, 'Riley').locator('.ptimes')).toBeHidden();

    // Saved with the game.
    await page.getByRole('button', { name: 'End' }).click();
    await page.getByRole('radio', { name: /Sam/ }).click();
    await page.getByRole('button', { name: 'Save game' }).click();
    const seats = (await stored(page)).games[0].seats;
    expect(seats[0]).toMatchObject({ turnsTaken: 1, totalTurnSeconds: 90, longestTurnSeconds: 90 });
    expect(seats[1]).toMatchObject({ turnsTaken: 1, totalTurnSeconds: 180, longestTurnSeconds: 180 });
    expect(seats[2]).toMatchObject({ turnsTaken: 1, totalTurnSeconds: 45 });

    // And shown in the game log.
    await page.goto('/#/games');
    await expect(page.locator('.gi .seats span', { hasText: 'Sam' }).locator('small')).toHaveText('avg 3:00 · longest 3:00');
  });

  test('can be hidden from Settings or from the in-game Log', async ({ page }) => {
    await seed(page, makeState({ games: [makeGame(1, { times: [[60, 90], [120, 200], [30, 40], [50, 60]] })] }));
    await page.goto('/#/games');
    await expect(page.locator('.gi small.tt')).toHaveCount(4);
    await page.goto('/#/settings');
    await page.locator('label[for=sw-times]').click();
    await page.goto('/#/games');
    await expect(page.locator('.gi small.tt')).toHaveCount(0);

    await page.goto('/#/settings');
    await page.locator('label[for=sw-times]').click();       // back on
    await startGame(page);
    await page.getByRole('button', { name: 'Next turn' }).click();
    await expect(panel(page, 'Alex').locator('.ptimes')).toBeVisible();
    await page.getByRole('button', { name: 'Log' }).click();
    await page.locator('label[for=sw-times-live]').click();
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(panel(page, 'Alex').locator('.ptimes')).toBeHidden();
  });

  test('season tally on Stats: average and longest per player, and on the Seasons summary', async ({ page }) => {
    await seed(page, makeState({ games: [
      makeGame(1, { times: [[60, 90], [120, 200], [30, 40], [50, 60]] }),
      makeGame(2, { times: [[100, 300], [120, 150], [30, 35], [50, 55]] }),
    ] }));
    await page.goto('/#/stats');
    const table = page.locator('section', { has: page.getByRole('heading', { name: 'Turn times' }) }).locator('tbody tr');
    // Sorted slowest first: Sam avg 2:00, then Alex avg 1:20.
    await expect(table.first()).toContainText('Sam');
    await expect(table.first()).toContainText('2:00');
    await expect(table.nth(1)).toContainText('Alex');
    await expect(table.nth(1)).toContainText('1:20');
    await expect(table.nth(1)).toContainText('5:00');        // Alex's longest
    await page.getByLabel('Season', { exact: true }).selectOption('all');
    await expect(page.locator('section', { has: page.getByRole('heading', { name: 'Seasons' }) })).toContainText('longest 5:00 (Alex)');
  });
});

// ---------------------------------------------------------------------------
// Turn Puck, with a fake Bluetooth device in the page
// ---------------------------------------------------------------------------
const FAKE_BLUETOOTH = () => {
  const listeners = {}; const writes = [];
  const press = {
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    startNotifications: async () => press,
  };
  const state = { writeValueWithResponse: async v => { writes.push(Array.from(new Uint8Array(v.buffer || v))); } };
  const device = {
    addEventListener() {},
    gatt: { connected: true, connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async uuid => (uuid.startsWith('5445') ? press : state) }) }), disconnect() {} },
  };
  window.__puck = {
    writes,
    press(count) {
      const dv = new DataView(new Uint8Array([count]).buffer);
      for (const fn of listeners.characteristicvaluechanged || []) fn({ target: { value: dv } });
    },
  };
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => device } });
};

test.describe('Turn Puck', () => {
  test('connect, press to pass, duplicate notifications ignored, colours and over-time alerts sent', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-14T19:00:00') });
    await page.addInitScript(FAKE_BLUETOOTH);
    await seed(page, makeState({ settings: { ...makeState().settings, turnLimit: 120, alertRepeat: 60 } }));
    await startGame(page);
    await expect(page.locator('.passbtn').first()).toBeVisible();

    await page.getByRole('button', { name: /Turn puck/ }).click();
    await page.getByRole('button', { name: 'Connect puck' }).click();
    await expect(page.locator('dialog')).toContainText('Connected');
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    // Pass buttons hide while the puck is connected.
    await expect(page.locator('.passbtn').first()).toBeHidden();

    await page.clock.runFor(1000);
    let last = await page.evaluate(() => window.__puck.writes.at(-1));
    expect(last).toEqual([255, 20, 10, 1, 0]);               // Alex: red, turn mode

    await page.evaluate(() => window.__puck.press(1));
    await expect(activeName(page)).toHaveText('Sam');
    await page.evaluate(() => window.__puck.press(1));       // same counter again: ignored
    await page.clock.runFor(1500);
    await page.evaluate(() => window.__puck.press(1));
    await expect(activeName(page)).toHaveText('Sam');
    last = await page.evaluate(() => window.__puck.writes.at(-1));
    expect(last.slice(0, 4)).toEqual([20, 70, 255, 1]);      // Sam: blue

    await page.clock.runFor('02:05');                        // past the 2:00 limit
    last = await page.evaluate(() => window.__puck.writes.at(-1));
    expect(last).toEqual([20, 70, 255, 2, 1]);               // over time, alert 1
    await page.clock.runFor('01:00');
    last = await page.evaluate(() => window.__puck.writes.at(-1));
    expect(last).toEqual([20, 70, 255, 2, 2]);               // repeats every minute
    await expect(page.locator('.clocks b')).toHaveClass(/over/);
  });

  test('without Web Bluetooth (Safari), the app explains to use Bluefy', async ({ page }) => {
    await page.addInitScript(() => { try { delete Navigator.prototype.bluetooth; } catch (e) {} Object.defineProperty(navigator, 'bluetooth', { value: undefined }); });
    await page.goto('/#/settings');
    await expect(page.getByText(/open this page in the free Bluefy browser/)).toBeVisible();
  });
});
