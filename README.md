# Last Stand: America

A single-player strategy game of continental invasion and defense, played in the browser.
Three invading coalitions land on the West Coast, the southern border and the Atlantic seaboard.
Play as the **United States** and hold out, or as the **invaders** and capture 18 of 30 cities.

## Features

- Play as the defender, as all three invaders, or as one invader with AI allies
- Easy, Medium and Hard AI (Hard AI gets a small reinforcement bonus)
- Interactive tutorials for both sides, plus a full rules reference
- Real U.S. map in 59 regions with cities, mountains and major rivers
- Infantry, armor, artillery, helicopters, bombers and resistance fighters, drawn as shaded miniatures with count badges
- Missile defense sites, air bases, resistance reports and rail movement for the defender
- Supply lines, combined arms and special helicopter and bomber moves for the invaders
- Battle odds bar with animated hits, AI turn playback with a speed control, and a battle log
- Undo for moves before combat, an advisor, hover tooltips and legal-move highlights
- Autosave and resume, and detailed statistics across games
- Desktop browsers only

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm run build` produces a single self-contained file at `dist/index.html` that can be opened directly in a browser.

## Development

| Command | What it does |
| --- | --- |
| `npm run map` | Regenerates `src/data/map.json` from `us-atlas` (regions, adjacency, rivers, invasion zones from `scripts/zones.json`) |
| `npm run sim -- easy,medium,hard 10` | Runs headless AI-vs-AI games to check rules and balance |
| `npm run sim:balance -- 10` | Runs a Medium "player" against each AI difficulty, on both sides |

Code layout:

- `src/game/` — rules engine (`engine.ts`), AI (`ai.ts`), units and constants (`rules.ts`), resistance reports (`cards.ts`), map data access (`map.ts`)
- `src/ui/` — map renderer, unit art, game controller, screens, tutorial and stats
