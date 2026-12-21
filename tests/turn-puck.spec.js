const { test, expect } = require('@playwright/test');
const mqtt = require('mqtt');
const { mockNetwork, makeState, seed, stored, startGame, activeName } = require('./helpers');

// The test broker (tests/broker.mjs) stands in for HiveMQ Cloud.
const BROKER = 'ws://localhost:4174/mqtt';
const LOGIN = { username: 'tester', password: 'secret' };

/** A fake Turn Puck: connects to the broker exactly like the firmware does. */
async function fakePuck(code) {
  const base = `asdmtg/puck/${code}`;
  const client = mqtt.connect(BROKER, { ...LOGIN, clientId: `puck-${code}-${Math.random().toString(16).slice(2)}`, reconnectPeriod: 0,
    will: { topic: `${base}/status`, payload: 'offline', retain: true } });
  await new Promise((res, rej) => { client.once('connect', res); client.once('error', rej); });
  const states = [];
  client.on('message', (t, m) => { if (t === `${base}/state`) states.push(m.toString()); });
  await client.subscribeAsync(`${base}/state`);
  await client.publishAsync(`${base}/status`, 'online', { retain: true });
  let presses = 0;
  return {
    states, last: () => states.at(-1),
    press: () => client.publishAsync(`${base}/press`, String(++presses)),
    repeatPress: () => client.publishAsync(`${base}/press`, String(presses)),
    // Drop off the network without saying goodbye, so the broker sends the last will.
    vanish: () => new Promise(res => { client.stream.destroy(); setTimeout(res, 300); }),
    stop: () => client.endAsync(),
  };
}
const uniqueCode = () => Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[^A-Z0-9]/g, 'X');

async function setUpPuck(page, code, over = {}) {
  await page.goto('/#/settings');
  await page.getByLabel('Relay address').fill(over.url || BROKER);
  await page.getByLabel('Username').fill(over.user || LOGIN.username);
  await page.getByLabel('Password').fill(over.pass || LOGIN.password);
  await page.getByLabel('Puck code').fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Connect puck' }).click();
}

test.describe('Turn Puck over Wi-Fi', () => {
  test.beforeEach(async ({ context }) => { await mockNetwork(context); });

  test('connect with the puck code; status follows the puck coming and going', async ({ page }) => {
    const code = uniqueCode();
    await seed(page, makeState());
    await setUpPuck(page, code);
    await expect(page.getByText('Turn Puck: Waiting for the puck. Is it switched on?')).toBeVisible();
    const puck = await fakePuck(code);
    await expect(page.getByText(`Turn Puck: Connected (${code})`)).toBeVisible();
    await puck.vanish();                                              // battery dies: broker sends "offline"
    await expect(page.getByText('Turn Puck: Waiting for the puck. Is it switched on?')).toBeVisible();
  });

  test('pressing the puck passes the turn; repeats and double presses are ignored; colours and alerts reach the puck', async ({ page }) => {
    const code = uniqueCode();
    await page.clock.install({ time: new Date('2026-12-14T19:00:00') });
    await seed(page, makeState({ settings: { ...makeState().settings, turnLimit: 120, alertRepeat: 60 } }));
    await setUpPuck(page, code);
    const puck = await fakePuck(code);
    await expect(page.getByText(`Turn Puck: Connected (${code})`)).toBeVisible();
    await startGame(page);
    await expect(page.locator('.passbtn').first()).toBeHidden();      // the puck replaces the side buttons
    await page.clock.runFor(1000);
    await expect.poll(puck.last).toBe('255,20,10,1,0');              // Alex: red, turn running

    await puck.press();
    await expect(activeName(page)).toHaveText('Sam');
    await expect.poll(puck.last).toBe('20,70,255,1,0');              // Sam: blue
    await puck.repeatPress();                                        // same counter again: ignored
    await page.clock.runFor(1500);
    await expect(activeName(page)).toHaveText('Sam');

    await page.clock.runFor('02:05');                                // past the 2:00 limit
    await expect.poll(puck.last).toBe('20,70,255,2,1');
    await page.clock.runFor('01:00');
    await expect.poll(puck.last).toBe('20,70,255,2,2');              // alert repeats every minute

    // Ending the game turns the puck off.
    await page.getByRole('button', { name: 'End' }).click();
    await page.getByRole('radio', { name: /Sam/ }).click();
    await page.getByRole('button', { name: 'Save game' }).click();
    await expect.poll(puck.last).toBe('0,0,0,0,0');
    await puck.stop();
  });

  test('side Pass turn buttons come back when the puck goes offline', async ({ page }) => {
    const code = uniqueCode();
    await seed(page, makeState());
    await setUpPuck(page, code);
    const puck = await fakePuck(code);
    await expect(page.getByText(`Turn Puck: Connected (${code})`)).toBeVisible();
    await startGame(page);
    await expect(page.locator('.passbtn').first()).toBeHidden();
    await puck.vanish();
    await expect(page.locator('.passbtn').first()).toBeVisible();
  });

  test('reconnects by itself after a reload, with no taps needed', async ({ page }) => {
    const code = uniqueCode();
    await seed(page, makeState());
    await setUpPuck(page, code);
    const puck = await fakePuck(code);
    await expect(page.getByText(`Turn Puck: Connected (${code})`)).toBeVisible();
    await page.reload();
    await page.goto('/#/settings');
    await expect(page.getByText(`Turn Puck: Connected (${code})`)).toBeVisible();
    await puck.stop();
  });

  test('a wrong password is explained, and the form stays open to fix it', async ({ page }) => {
    await seed(page, makeState());
    await setUpPuck(page, uniqueCode(), { pass: 'wrong' });
    await expect(page.getByText('Turn Puck: The relay refused the username or password.')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
  });

  test('two pucks on the same relay don’t interfere', async ({ page }) => {
    const mine = uniqueCode(), theirs = uniqueCode();
    await seed(page, makeState());
    await setUpPuck(page, mine);
    const myPuck = await fakePuck(mine), otherPuck = await fakePuck(theirs);
    await startGame(page);
    await otherPuck.press();                                         // someone else's puck
    await page.waitForTimeout(500);
    await expect(activeName(page)).toHaveText('Alex');
    await myPuck.press();
    await expect(activeName(page)).toHaveText('Sam');
    await myPuck.stop(); await otherPuck.stop();
  });

  test('relay login stays on the device and is never put in a backup', async ({ page }) => {
    await seed(page, makeState());
    await setUpPuck(page, uniqueCode());
    const s = await stored(page);
    expect(JSON.stringify(s)).not.toContain('secret');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#data').getByRole('button', { name: 'Save backup' }).click()]);
    expect(require('fs').readFileSync(await dl.path(), 'utf8')).not.toContain('secret');
  });

  test('“Disconnect” stops using the puck and brings the setup form back', async ({ page }) => {
    const code = uniqueCode();
    await seed(page, makeState());
    await setUpPuck(page, code);
    const puck = await fakePuck(code);
    await expect(page.getByText(`Turn Puck: Connected (${code})`)).toBeVisible();
    await page.getByRole('button', { name: 'Disconnect' }).click();
    await expect(page.getByText('Turn Puck: Not set up')).toBeVisible();
    await expect(page.getByLabel('Relay address')).toHaveValue(BROKER);   // details kept for next time
    await expect.poll(puck.last).toBe('0,0,0,0,0');
    await puck.stop();
  });
});

test.describe('relay addresses', () => {
  test.beforeEach(async ({ context }) => { await mockNetwork(context); });
  // Record the WebSocket address the app opens, without really connecting.
  const SPY = () => {
    window.__ws = [];
    window.WebSocket = class { constructor(url) { window.__ws.push(url); setTimeout(() => this.onclose && this.onclose(), 10); } send() {} close() {} };
  };
  for (const [typed, expected] of [
    ['abc123.ala.us-east-1.emqxsl.com', 'wss://abc123.ala.us-east-1.emqxsl.com:8084/mqtt'],      // EMQX Serverless
    ['mqtts://abc123.ala.us-east-1.emqxsl.com:8883', 'wss://abc123.ala.us-east-1.emqxsl.com:8084/mqtt'],
    ['abc123.s1.eu.hivemq.cloud', 'wss://abc123.s1.eu.hivemq.cloud:8884/mqtt'],                  // HiveMQ Cloud
    ['broker.example.com:9001', 'wss://broker.example.com:9001/mqtt'],
    ['wss://broker.example.com:443/ws', 'wss://broker.example.com:443/ws'],
  ]) {
    test(`“${typed}” connects to ${expected}`, async ({ page }) => {
      await page.addInitScript(SPY);
      await seed(page, makeState());
      await page.goto('/#/settings');
      await page.getByLabel('Relay address').fill(typed);
      await page.getByLabel('Username').fill('u');
      await page.getByLabel('Password').fill('p');
      await page.getByLabel('Puck code').fill('ABC123');
      await page.getByRole('button', { name: 'Connect puck' }).click();
      await expect.poll(() => page.evaluate(() => window.__ws[0])).toBe(expected);
    });
  }
});
