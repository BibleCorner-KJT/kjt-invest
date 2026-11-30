# KJT Practice World — website version (game 1.48)

The play-money investing game from the KJT Finance app, for the website's **Good Fun** section.
Visitors invest pretend money at real prices, with realistic fees, and compare their choices with an index fund.
No account, no tracking: each visitor's game is kept in their own browser only.

## What is in this folder
| File | What it is |
|---|---|
| `kjt-practice-game.php` | Shortcode `[kjt_practice_game]` and a small price relay (`/wp-json/kjt/v1/game-price`) |
| `kjt-game.js` | The whole game (one file, no libraries) |
| `kjt-game.css` | Its night-street look; every rule starts with `.kjtg`, so nothing touches the rest of the site |
| `img/` | The two pictures (moonlit street; bull, bear and the investor) |

## How to add it (no new plugin)
1. Copy the folder `kjt-practice-game` into the **KJT Site Core** plugin folder.
2. In Site Core's main PHP file add: `require_once __DIR__ . '/kjt-practice-game/kjt-practice-game.php';`
3. Put `[kjt_practice_game]` on the Good Fun page (as a card that opens it, or on its own page, e.g. /good-fun/practice-world/).
4. Bump Site Core's version so caches refresh.

## Notes for the website
- **Prices** go through the site's own server (Yahoo Finance charts and symbol search), each answer kept for 15 minutes (today's prices), 6 hours (5-year history) or a day (search). Visitors' browsers never contact other sites.
- **Words** are all in `window.KJTG_TEXT` at the top of `kjt-game.js`. To translate, set `window.KJTG_TEXT = { ...the same keys... }` before the script for each site language. Numbers and dates follow the page's `lang`.
- **Music and sound effects** are made in the browser (no sound files). They start with the visitor's first tap in the game and stop when the game scrolls out of view or the tab is hidden. 🔊 button to turn off.
- **Currencies**: CAD, USD, EUR, GBP, AUD. The index fund defaults to XEQT.TO (CAD) or VT (others) and can be changed.
- This is a game for adults (Good Fun), not Kids Corner.
- Each new version of the game comes as a new zip with the same layout: replace the folder.
