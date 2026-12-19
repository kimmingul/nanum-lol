# <img src="docs/assets/nanum-lol.svg" width="32" height="32" alt=""> Nanum LoL

**At a glance during the match, one line after it.** Nanum LoL is a League of Legends match helper from Nanum Space. On Windows it shows champion and team status over the game screen, and after the match it helps you review your practice goal. It never changes game settings or items automatically.

[한국어](README.md) · **English**

[Download for Windows x64](https://github.com/kimmingul/nanum-lol/releases/latest) · [Project site](https://kimmingul.github.io/nanum-lol/en/) · [Report an issue](https://github.com/kimmingul/nanum-lol/issues)

## Screenshots

<img src="docs/assets/team-overlay.webp" alt="Nanum LoL team status card in a real practice-mode match (Korean-language example). Riot IDs are hidden." width="620">

*Korean-language example.* More captures of the champion card and team status are on the [project site](https://kimmingul.github.io/nanum-lol/en/#screens).

## Getting started

1. Download `Nanum-LoL-*-win-x64-setup.exe` from the release and install it. Installation requires administrator approval; afterwards, run **Nanum LoL** from the Start menu as a regular user.
2. Look for the Nanum LoL icon in the Windows notification area. Set LoL's window mode to **Borderless**, then enter a match or practice mode.
3. If the overlay is off, turn it on from the tray menu or the main card. By default the champion card is at top left and team status at top right. Drag a card's title bar to move it, or reset positions with ↶ on the main card.
4. Turn on **Settings → Beginner mode** to see practice goals, term explanations, and plain-language item recommendation reasons. When a recorded match ends, a one-line review opens; you can reopen it from **My match review** in the tray.

Team status starts each match in **Compact** view with larger portraits, levels, K/D/A and observed health or respawn timers. Select **Details** for items, stats and recent events, or **Fold** to show only the title bar.

At match start, Team status sends the server region and visible Riot IDs on both teams to OP.GG one at a time, skipping bots and hidden IDs. Compact shows tier and division beside K/D/A; Details overlays the emblem on the portrait. Gray means unranked; unknown ranks have no badge. Ranks may lag behind due to OP.GG updates and the app's 30-minute cache.

After three minutes, blue (ally) and red (enemy) arrows mark a same-role growth lead sustained for at least ten seconds. Equipment value, levels and combat stats inform the comparison, not a fight prediction. `=` means even; no mark means undecided. Crowns and warning signs highlight up to two standouts per team. Hover for details or disable each of the three indicators independently in Settings.

Starting with v0.1.4, the app displays Korean on Korean Windows and English on other Windows display languages.

| Feature | App only | Separate Riot backend |
|---|---|---|
| Champion, ability, rune, spell and item info | Yes. Uses game data and Riot static data | Not needed |
| Team status, objectives, recent key events | Yes. Shown during the match | Not needed |
| Beginner mode and local match review | Yes | Not needed |
| Account level, tier, season champion record | Hover over a Riot ID, champion name, portrait or badge. Wins, losses and average K/D/A are shown for champions among OP.GG's most played in Solo Queue this season. | Not needed |
| Meta builds, win rates, matchups, win rate by position | Shown when a connection is configured and the patch has enough samples | Required · KR Solo Queue |

The default download contains no production server address or SSH private key. The app does not estimate exact cumulative gold for both teams or health that is not visible on screen. The final item combinations in `Meta stats` are **not purchase order**.

## Development

Prepare Node.js 24 LTS, npm, and Git on Windows x64. You can develop the overlay and local review without a separate server.

```powershell
git clone https://github.com/kimmingul/nanum-lol.git
cd nanum-lol
npm ci
npm test
npm start
```

The guides below are in Korean:

- [Development and verification guide](docs/development.md) — environment, tests, in-match checks, troubleshooting
- [Architecture and data flow](docs/architecture.md) — Electron, game data, screen recognition, storage
- [Riot backend operations](docs/backend.md) — Linux deployment, SSH tunnel, API, samples and health checks
- [Windows release and GitHub Pages](docs/release.md) — packaging, file integrity, installer signing and distribution

## Developer information

- Developer: Min-Gul Kim
- Email: [mgkim@nanumspace.com](mailto:mgkim@nanumspace.com)
- Company: Nanum Space Co., Ltd.
- Development date: 2026-11-30

## Riot Games notice

Nanum LoL is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
