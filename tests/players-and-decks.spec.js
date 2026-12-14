const { test, expect } = require('@playwright/test');
const { mockNetwork, makeState, seed, stored, watchErrors } = require('./helpers');

test.describe('players and decks', () => {
  test.beforeEach(async ({ context, page }) => {
    await mockNetwork(context);
    await seed(page, makeState({ players: [], decks: [], setup: { format: 'commander', life: 40, seats: [] } }));
  });

  async function addPlayer(page, name) {
    await page.goto('/#/players');
    await page.getByRole('button', { name: 'Add player' }).click();
    await page.getByLabel('Player name').fill(name);
    await page.locator('dialog').getByRole('button', { name: 'Add player' }).click();
  }
  async function newDeck(page, pilot) {
    await page.goto('/#/decks');
    await page.getByRole('button', { name: 'New deck' }).click();
    await page.getByLabel('Pilot', { exact: true }).selectOption({ label: pilot });
  }
  const search = page => page.getByLabel('Card search');

  test('add a player and refuse a duplicate name', async ({ page }) => {
    const { expectNoErrors } = watchErrors(page);
    await addPlayer(page, 'Alex');
    await expect(page.locator('.gcard')).toHaveCount(1);
    await page.getByRole('button', { name: 'Add player' }).click();
    await page.getByLabel('Player name').fill('alex');
    await page.locator('dialog').getByRole('button', { name: 'Add player' }).click();
    await expect(page.locator('.toast')).toHaveText(/already a player/);
    expect((await stored(page)).players).toHaveLength(1);
    expectNoErrors();
  });

  test('commander search keeps the keyboard: the search box is never rebuilt while typing', async ({ page }) => {
    await addPlayer(page, 'Alex');
    await newDeck(page, 'Alex');
    await search(page).click();
    const box = await search(page).elementHandle();
    await page.keyboard.type('atra', { delay: 120 });
    await expect(page.locator('.result')).toHaveCount(1);
    // Same element, still focused, after results arrived.
    expect(await box.evaluate(e => e.isConnected && document.activeElement === e)).toBe(true);
    expect(await box.inputValue()).toBe('atra');
  });

  test('single commander from Scryfall, with archetype tags capped at three', async ({ page }) => {
    await addPlayer(page, 'Alex');
    await newDeck(page, 'Alex');
    await search(page).fill('atraxa');
    await page.locator('.result', { hasText: 'Atraxa' }).click();
    await expect(page.locator('.chosen')).toContainText("Atraxa, Praetors' Voice");
    // Atraxa has no partner, so no "Add partner" button.
    await expect(page.getByRole('button', { name: /Add (partner|background)/ })).toHaveCount(0);
    for (const t of ['Counters', 'Control', 'Combo', 'Stax']) await page.locator('dialog .chipsel', { hasText: new RegExp(`^${t}$`) }).click();
    await page.locator('dialog').getByRole('button', { name: 'Add deck' }).click();
    const d = (await stored(page)).decks[0];
    expect(d.commanders.map(c => c.name)).toEqual(["Atraxa, Praetors' Voice"]);
    expect(d.commanders[0].ci).toEqual(['W', 'U', 'B', 'G']);
    expect(d.tags).toEqual(['Control', 'Combo', 'Stax']);
  });

  test('Partner: offers other partners and never the same card', async ({ page }) => {
    await addPlayer(page, 'Sam');
    await newDeck(page, 'Sam');
    await search(page).fill('tymna');
    await page.locator('.result', { hasText: 'Tymna' }).click();
    await page.getByRole('button', { name: 'Add partner' }).click();
    await expect(page.locator('.result', { hasText: 'Thrasios' })).toBeVisible();
    await expect(page.locator('.result', { hasText: 'Tymna' })).toHaveCount(0);
    await page.locator('.result', { hasText: 'Thrasios' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Add deck' }).click();
    const d = (await stored(page)).decks[0];
    expect(d.commanders.map(c => c.name)).toEqual(['Tymna the Weaver', 'Thrasios, Triton Hero']);
    await expect(page.locator('.gcard .nm')).toHaveText('Tymna the Weaver / Thrasios, Triton Hero');
  });

  test('Choose a Background: offers backgrounds', async ({ page }) => {
    await addPlayer(page, 'Jo');
    await newDeck(page, 'Jo');
    await search(page).fill('wilson');
    await page.locator('.result', { hasText: 'Wilson' }).click();
    await page.getByRole('button', { name: 'Add background' }).click();
    await page.locator('.result', { hasText: 'Raised by Giants' }).click();
    await expect(page.locator('.chosen').nth(1)).toContainText('Background');
    await page.locator('dialog').getByRole('button', { name: 'Add deck' }).click();
    expect((await stored(page)).decks[0].commanders.map(c => c.name)).toEqual(['Wilson, Refined Grizzly', 'Raised by Giants']);
  });

  test('"Partner with": finds the named partner', async ({ page }) => {
    await addPlayer(page, 'Riley');
    await newDeck(page, 'Riley');
    await search(page).fill('pir');
    await page.locator('.result', { hasText: 'Pir' }).click();
    await page.getByRole('button', { name: 'Add partner' }).click();
    await expect(page.locator('.result')).toHaveCount(1);
    await expect(page.locator('.result')).toContainText('Toothy, Imaginary Friend');
  });

  test('offline: a commander can be entered by name without card data', async ({ page, context }) => {
    await context.unroute('https://api.scryfall.com/**');
    await context.route('https://api.scryfall.com/**', r => r.abort());
    await addPlayer(page, 'Casey');
    await newDeck(page, 'Casey');
    await search(page).fill('Homebrew Hero');
    await expect(page.getByText('Couldn’t reach Scryfall')).toBeVisible();
    await page.getByRole('button', { name: 'Use “Homebrew Hero” without card data' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Add deck' }).click();
    expect((await stored(page)).decks[0].commanders[0].name).toBe('Homebrew Hero');
  });

  test('retire a deck and bring it back', async ({ page }) => {
    await addPlayer(page, 'Alex');
    await newDeck(page, 'Alex');
    await search(page).fill('krenko');
    await page.locator('.result', { hasText: 'Krenko' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Add deck' }).click();
    await page.locator('.gcard').click();
    await page.getByRole('button', { name: 'Edit deck' }).click();
    await page.getByRole('button', { name: 'Retire deck' }).click();
    expect((await stored(page)).decks[0].retired).toBe(true);
    await page.getByRole('button', { name: 'Edit deck' }).click();
    await page.getByRole('button', { name: 'Bring back' }).click();
    expect((await stored(page)).decks[0].retired).toBe(false);
  });
});
