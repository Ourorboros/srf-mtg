# ASD-MTG

A Commander life counter and stats tracker for the iPad. It has big flat life totals, a home page, players and decks (commanders pulled from Scryfall, including partners and backgrounds), seasons and stats. It also supports the Turn Puck. Everything runs in the browser, and GitHub Pages only hosts the files.

## Put it on GitHub Pages (from the iPad)

1. In Safari, go to github.com and sign in (or make a free account).
2. Tap **+** → **New repository**. Name it `srf-mtg` (or anything you like), choose **Public** (Pages needs that on a free account), then tap **Create repository**.
3. Tap **uploading an existing file** (or **Add file → Upload files**).
4. Tap **choose your files**. In the Files app, open the unzipped `dial-counter-web` folder, tap **Select**, select **every** file, then tap **Open**. Upload the files themselves, not the folder or the zip.
5. Tap **Commit changes**.
6. Go to **Settings → Pages**. Set Source to **Deploy from a branch**, Branch to **main**, and the folder to **/ (root)**, then tap **Save**.
7. After a minute or two, your address shows at the top of that page, like `https://YOUR-NAME.github.io/srf-mtg/`.

**Already uploaded v1?** Upload all of these files over it. The new `sw.js` makes the iPad load the new version. v2 keeps its data separately, so any v1 test games won't carry over.

## First run

1. **Players → Add player** for everyone in your group.
2. **Decks → New deck**: pick the pilot, then search for the commander. If the commander has Partner, Choose a Background, Friends forever or a Doctor's companion, an **Add partner / Add background** button finds the right cards to pair it with. Tag up to three archetypes; this is optional, and it feeds the stats.
3. **New game**: choose 2–6 players and their decks, then tap **Start game**.

## At the table

- Tap the **left half** of a player's area to subtract 1 life and the **right half** to add 1. Hold to change it by 10 at a time. The pending change shows above the number and gets logged after 1.5 seconds.
- **⚙ (sliders icon)**: poison, energy, experience, commander damage taken from each opponent, and concede. On the far side of the table this sheet opens upside down, facing those players.
- **Next turn** (or a press on the puck) passes the turn and times it. **End** asks who won and how the game ended, then saves the game to the current season.
- The **home** button goes back to the menu, and the game keeps running. **Back to the game** returns to it.

## Seasons and stats

Tap the **gear** (top right) → **Start a new season** to close the current one. Players and decks carry over. The **Season** picker at the top switches every page between one season and **All time**.

## Turn Puck

The puck connects over Wi-Fi through a free online relay, so it works in any browser, Safari and the Home Screen app included. The [puck guide](puck/README.md) covers building it, setting up the relay, and connecting it under **gear → Turn Puck**.

## Your data

All your data stays in that one browser on that one device. Each browser keeps its own copy, and on iPad the Home Screen app keeps a separate copy from Safari. Tap the **Backup** button (top right, with an orange dot when one is due) and choose **Save to Files → iCloud Drive**. To move everything to another device, AirDrop that file and use **gear → Restore or import** there. You can merge it in, or make an exact copy. **Export CSV** gives one row per player per game.

Commander search and card art come from Scryfall and need an internet connection. Art you've already seen is cached for offline use.

## Versions

The current version shows in the footer and under **Settings (gear) → About**. **Check for updates** there loads the newest version right away. The [changelog](CHANGELOG.md) lists what changed in each version.

When releasing, change the number in `version.js` (the only place it's set) and add an entry to `CHANGELOG.md`. Bug fixes bump the last number (0.1.0 → 0.1.1) and new features bump the middle one (0.1.1 → 0.2.0). The new number also gives the offline cache a fresh start, so devices pick up the release the next time they open the app.

## Using several devices

Each device keeps its own copy of the stats. To combine them:
1. On each device, tap **Backup** and save the file to iCloud Drive (or AirDrop it to one device).
2. On the device you want everything on, go to **gear → Restore or import**, select **all** the backup files at once, and tap **Merge**.

Games are matched by their unique id and are never added twice. Players with the same name are treated as the same person, and anything deleted on one device stays deleted. Afterwards, save a backup from that device and **Replace** the others with it if you want every device identical.

## Tests

The `tests/` folder has an automated browser test for every feature: the table, life totals, multi-touch, counters, turns, the Wi-Fi puck (with a real MQTT relay and a simulated puck), turn times, stats, seasons, backups and multi-device merging, sounds, versions and iPad behaviour. They run on GitHub automatically after every push (the **Actions** tab shows the results).

To run them on a computer: install Node.js, then run `npm install`, `npx playwright install chromium` and `npm test`.
