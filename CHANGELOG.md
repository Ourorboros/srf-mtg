# Changelog

Versions follow MAJOR.MINOR.PATCH: bug fixes bump PATCH, new features bump MINOR.
The version lives in `version.js`.

## 0.8.0 (December 21, 2026)

### Changed
- **Six clearly different player colours:** red, blue, green, magenta, yellow and cyan. These are the furthest apart both on screen and on the puck's LED ring. They replace Purple, Gold and Slate (Slate looked almost black). Players keep their place in the list, so Purple becomes Magenta, Gold becomes Yellow and Slate becomes Cyan.
- **No two players at a table share a colour.** Tapping a seat's colour on New game skips colours other seats already have, and a game always starts with every colour different.

## 0.7.1 (December 21, 2026)

### Changed
- The Turn Puck now works with **EMQX Serverless** as the relay, as well as HiveMQ Cloud. EMQX's free plan needs no credit card. The app picks the right connection port from the relay address, so just paste the address shown in the EMQX console.
- Puck firmware: trusts the security certificate EMQX uses. Re-upload the firmware to use EMQX.
- The puck guide now walks through setting up EMQX.

## Puck hardware update (December 14, 2026)

The website itself is unchanged, so its version stays at 0.7.0.

### Changed
- The Turn Puck is now just a button and lights. The app already handles timing and plays the sounds, so the puck's speaker, amplifier and vibration motor (and their transistor, diode and resistor) are gone.
- The case no longer has the speaker grille, amplifier stops or motor pocket.
- The puck guide (`puck/README.md`) now includes step-by-step assembly.

## 0.7.0 (December 14, 2026)

### Changed
- **The Turn Puck now uses Wi-Fi instead of Bluetooth.** The puck and the app both connect to a free online relay (an MQTT broker, such as HiveMQ Cloud) and talk through it.
  - Works in any browser: Safari, the Home Screen app, Android, laptops. Bluefy is no longer needed.
  - The app reconnects to the puck by itself whenever it opens, with no pairing step.
  - Set up under gear → Turn Puck: relay address, username, password, and the puck's six-character code.
  - Relay login details stay on each device and are never included in backups.
  - If the app closes unexpectedly mid-game, the relay tells the puck to go dark.
- New puck firmware (`puck/firmware`) with a Wi-Fi setup page and ring colours that show the connection state. Hold the button for 5 seconds to change Wi-Fi.
- The puck's firmware, case, parts list and guide now live in the repository's `puck/` folder.

### Removed
- Bluetooth puck support.

## 0.6.0 (December 14, 2026)

### New
- **Merge backups from several devices.** In Restore or import, choose several backup files at once and they merge in one go.
  - Every game keeps its random unique id, so the same game is never added twice, even if it's in several backups.
  - Players with the same name are treated as the same person across devices, and so are matching decks and seasons. Stats combine instead of splitting.
  - A game logged separately on two devices (same players and winner, ending within 10 minutes) is spotted and skipped as a duplicate.
  - Deletions carry across: a game, player, deck or season deleted on one device stays deleted after a merge, and is removed on devices that still had it.
  - The merge preview lists each backup (device and date) and what the merge will add, match or skip.
- Each device can have a name (Settings → Backup and transfer), shown when merging.
- New games record which device they were played on.
- Automated test suite: 76 browser tests covering every feature, run by GitHub Actions on every push (see `tests/`).

### Fixed
- When the End button changes to "End game", screen readers now announce the new label.

## 0.5.0 (December 14, 2026)

### New
- Custom over-time sounds. Put `.wav` files in the repository's `sounds/` folder and one plays when a turn runs past the limit. With no files there, the built-in chime plays.
- Settings (gear) → Turn timer and sound: choose random, a specific file, or the chime, with **Play** to preview and **Refresh** to pick up new files.

### Changed
- The header subtitle now reads **MTG Stats Tracker**.

## 0.4.0 (December 14, 2026)

### Changed
- The app is now called **ASD-MTG**. The new name shows in the header, the browser tab and on the Home Screen.
- New icon: a puzzle piece in the five Magic colours (white, blue, black, red, green).
- Backup and CSV files are now named `asd-mtg-…`. Older Dial Counter backups can still be imported.

## 0.3.0 (December 14, 2026)

### New
- Big **Pass turn** buttons down both edges of the table, in the active player's colour, showing who's next. They appear whenever the Turn Puck isn't connected and hide while it is.
- A second press within a second is ignored, so two players hitting Pass turn at the same moment only pass once.

### Fixed
- Several players can now tap their life totals at the same time. iPad was treating multiple fingers as a pinch gesture and cancelling the taps.

## 0.2.0 (December 14, 2026)

### New
- Turn times for each player: average turn and longest turn.
  - At the table, under each player's name, live as the game goes. The active player's current turn counts toward their longest.
  - In the game log, under each player in every saved game.
  - On Stats, a Turn times table for the selected season (or all time): average, longest with its date, and how many turns were timed.
  - On the Seasons summary, each season's average turn and longest turn.
  - On player pages, average turn length and longest turn.
- Show or hide turn times in Settings → Turn timer and sound, or from the Log button during a game. Season stats always include them.

## 0.1.0 (December 14, 2026)

First versioned release.

### New
- Big flat life totals: tap the left half to subtract 1 and the right half to add 1. Hold to change by 10.
- Home page with the season leader, top three, game tiles and standings.
- New game setup for 2–6 players, each with their own deck.
- Players, decks and commanders. Commanders come from Scryfall, including Partner, Choose a Background, Friends forever and Doctor's companion pairings.
- Seasons: start a new season, rename it, change its start date, delete an empty season, and move games between seasons.
- Season picker on every page, plus a season-by-season summary on Stats.
- Stats: how games end, archetypes, turn order, pace, colours and colour identities. Also head-to-head records and commander win rates.
- Backup and transfer: one file holds every season. Import it on another device by merging it in or replacing what's there.
- Reminder to back up after 5 new games or 2 weeks.
- Settings and Backup buttons always visible in the header.
- Version number in the footer and in Settings → About, with a "Check for updates" button.
- Turn Puck support in the Bluefy browser.

### Fixed
- Typing in the commander search no longer closes the iPad keyboard after each letter.
- Double-tapping no longer zooms the page.
