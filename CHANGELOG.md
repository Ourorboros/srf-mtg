# Changelog

Versions follow MAJOR.MINOR.PATCH: bug fixes bump PATCH, new features bump MINOR.
The version lives in `version.js`.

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
