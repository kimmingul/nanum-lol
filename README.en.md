# <img src="docs/assets/nanum-lol.svg" width="32" height="32" alt=""> Nanum LoL

**At a glance during the match, one line after it.** Nanum LoL is a League of Legends match helper from Nanum Space. On Windows it shows champion and team status over the game screen, and after the match it helps you review your practice goal. It never changes game settings or items automatically.

[한국어](README.md) · **English**

[Download for Windows x64](https://github.com/kimmingul/nanum-lol/releases/latest) · [Project site](https://kimmingul.github.io/nanum-lol/en/) · [Report an issue](https://github.com/kimmingul/nanum-lol/issues)

## Reading the team status card

<img src="docs/assets/team-en.png" alt="Compact view: allied Quinn and enemy Lux lead in their roles, while the two supports are even." width="680">

*Compact view in [v0.1.11](https://github.com/kimmingul/nanum-lol/releases/tag/v0.1.11), captured with sample data.*

The center arrows point toward the player who’s ahead in each role. After **three minutes**, the app compares item value, levels, kill participation and other stats. A lead must hold for **at least ten seconds** before it appears.

| Indicator | Meaning | Example above |
|---|---|---|
| Blue `◀` / red `▶` | Ally ahead / enemy ahead | Allied Quinn leads in the jungle. Enemy Lux leads in mid. |
| `=` / blank | Even / no assessment yet | Nami and Lulu are even. |
| Crown / warning | Standout ally / enemy (up to two per team) | Quinn has a crown and Lux has a warning. |

Hover over a marker to see the reasons. In **Settings**, you can turn off arrows, crowns and warnings separately. The comparison excludes rank and current health and does not predict who will win a fight.

### Levels, items and health in Compact mode

- **Gold numbers below names** show champion levels. In the example, Quinn is level 13 and Ekko is level 10. Hover over a number for its level label.
- Long names like Mordekaiser automatically shrink to fit the available space, even with the `Me` badge.

- **Below K/D/A**, hover over any of the six item slots or the trinket to see its name, effects and stack count.
- **Sett’s gray `65%(?)`** is his last observed health, not his current health. Hover to see its age. It clears after 30 seconds or on death and updates when he comes back into view.
- **Rank badges** stay in the same column while loading. The app retries once after a temporary network error.

## Getting started

1. Download `Nanum-LoL-*-win-x64-setup.exe` from the release and install it. Installation requires administrator approval; afterwards, run **Nanum LoL** from the Start menu as a regular user.
2. Look for the Nanum LoL icon in the Windows notification area. Set LoL's window mode to **Borderless**, then enter a match or practice mode.
3. If the overlay is off, turn it on from the tray menu or the main card. By default the champion card is at top left and team status at top right. Drag a card's title bar to move it, or reset positions with ↶ on the main card.
4. Turn on **Settings → Beginner mode** to see practice goals, term explanations, and plain-language item recommendation reasons. When a recorded match ends, a one-line review opens; you can reopen it from **My match review** in the tray.

Team status starts each match in **Compact** view with larger portraits, levels, K/D/A and observed health or respawn timers. Select **Details** for items, stats and recent events, or **Fold** to show only the title bar.

At match start, Team status sends the server region and visible Riot IDs on both teams to OP.GG one at a time, skipping bots and hidden IDs. Compact shows tier and division beside K/D/A; Details overlays the emblem on the portrait. Gray means unranked, `···` means loading and `?` means unavailable. Ranks may lag behind due to OP.GG updates and the app's 30-minute cache.

The app uses Korean when the Windows display language is Korean and English otherwise.

## Connection requirements by feature

| Feature | App only | Separate Riot backend |
|---|---|---|
| Champion, ability, rune, spell and item info | Yes. Uses game data and Riot static data | Not needed |
| Team status, role comparisons, objectives, recent key events | Yes. Shown during the match | Not needed |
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
