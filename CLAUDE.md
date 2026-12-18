# CLAUDE.md

Guidance for Claude Code when working in this repository. Keep this file truthful: describe what exists, not what is planned.

## What this is

Låtlistan Light is a Swedish party game and the key-free sibling of Låtresan (`~/Projects/latresan`, repo `Criterio-inc/latresan`), forked from it in October 2026. One host runs the game on a Mac connected to a screen and speakers; guests join from their phones by scanning a QR code and compete to place songs chronologically on a personal timeline. The host picks one or more of ten themes (none = "Blandat"); songs come from a bundled song bank verified against Apple's catalog, the host machine plays 30-second Apple previews (iTunes Search/Lookup API, no key), and a template DJ comments each round, spoken by the Mac's built-in Swedish voice (Web Speech API). First to 10 correct placements wins.

There is no AI, no API key, no account and nothing persisted between games. It is a local, single-host game for people in the same room.

**All user-facing text must be Swedish** (UI, server error messages, DJ lines). Technical identifiers stay English.

## Commands

```bash
npm install
npm run dev        # tsx dev server with Vite HMR, port 5002
npm run check      # tsc --noEmit
npm run build      # vite build (client → dist/public) + esbuild (server → dist/index.js, latbank.json bundled in)
npm start          # node dist/index.js (production)
npm run test       # tsx server/game.test.ts (engine, artist names, DJ, song bank)
npm run latar      # scripts/verifiera-latar.ts: verify new lines in latlistor/ against Apple → server/data/latbank.json
```

The only supported launch path for the host is the Tauri app `Låtlistan Light.app` built from `desktop/` (`./bygg-app.sh`, then `./sign-app.sh` for Developer ID signing, notarization via keychain profile `critero-notary`, and a DMG on the Desktop). The Rust shell (`desktop/src/lib.rs`) shows `public/splash.html`, starts `Resources/spel/dist/index.js` with a bundled universal Node in `Resources/node.app` (the app is built with `--target universal-apple-darwin`, Intel + Apple Silicon; minimum macOS 13.5 because Node 24 requires it on Intel), prefers port 5002 (Låtresan uses 5001, so both can run), navigates to `/master` once `GET /api/status?quick=1` answers, logs to `~/Library/Logs/Låtlistan Light.log`, and kills the server on quit. Bundle id `se.criteroconsulting.latlistanlight`. Only express, socket.io and zod are runtime dependencies; client packages stay in devDependencies.

## Environment

No keys. Optional env: `PORT` (default 5002), `PUBLIC_URL` (QR code base for a manual tunnel).

## Layout

```
latlistor/               Song lists, one .txt per theme: "Artist | Titel | År". MISSADE.txt = lines Apple did not confirm
scripts/verifiera-latar.ts  Looks up new lines with findSong (±2 years, Apple's year wins), skips already verified ones (--alla redoes all)
server/data/latbank.json Verified bank: appleId, artist, title, year, themes, previewUrl, albumCover (generated, committed)
shared/themes.ts         THEMES (id = list filename, Swedish name, description) and BankSong type
shared/types.ts          GameState, Player, Song, SocketEvents (source of truth for types)
server/songBank.ts       pickSongs (round-robin over decades, unplayed first), Apple lookup refresh, startYearRange, displayTitle
server/dj.ts             djLine: Swedish template lines from song, round results and standings
server/artistNames.ts    Pun-free stage names ("DJ Anna", "Kapten Bo") and colors, unique per game
server/music.ts          Apple search: findSong (used by the verify script), checkMusic (status lamp)
server/game.ts           Game engine: players, timeline, scoring, winner
server/socketHandlers.ts All game events
server/gameManager.ts    In-memory registry of games
server/routes.ts         /api/status (music lamp + theme song counts)
client/src/components/   ThemePicker (host's first screen), QRCodeDisplay, GameControl, Timeline, WinnerScreen, ...
client/src/hooks/        useDJVoice (speechSynthesis, sv voice, on/off in localStorage), useSongPlayer, useBackgroundMusic
desktop/                 Tauri Mac app
assets/ikon/             Icon source latlistan-1024.png
```

Path aliases: `@/` → `client/src/`, `@shared/` → `shared/`.

## Game flow

Phases: `setup` (host picks themes) → `lobby` (QR shown) → `playing` → `reveal` → `finished`. State lives only in server memory and is pushed via `gameStateUpdate`. Clients never mutate state.

Socket events (`shared/types.ts:SocketEvents`): client → server `createGame`, `reclaimGame`, `joinGame`, `reconnectPlayer`, `chooseThemes` ({ themes, gameMode }), `startGame`, `placeCard`, `guessYear`, `revealResults`, `nextRound`, `skipSong`; server → client `gameCreated`, `gameReclaimed`/`reclaimFailed`, `hostDisconnected`/`hostReconnected`, `playerJoined`, `playerReconnected`, `themesChosen`, `gameStateUpdate`, `resultsRevealed`, `djCommentary` ({ text, song }), `roundStarted`, `gameGone`, `error`.

`chooseThemes` picks 40 songs (`songsForThemes`), refreshes preview URLs with one Apple lookup call (falls back to stored URLs), sets `themeLabel` and the start-card year range (15th–85th percentile). Needs at least 20 songs in the chosen themes.

Round end lives in `concludeRound()` in `server/socketHandlers.ts` (last answer, disconnect, 60 s timer, or "Avslöja nu"). It emits `djCommentary`; `MasterPage` speaks it, then starts the next round 5 s later. Server fallback 30 s. Games are cleaned up 10 min after `finished` and after 2 h idle.

Artist names are assigned in `Game.addPlayer` (no profiles, no images). Reconnection via `persistentId` (localStorage `latlistan_*` keys) and host `hostToken`, as in Låtresan.

## Conventions

- Swedish for everything users see. English for code, comments may be either.
- New socket event: type in `shared/types.ts`, handle in `server/socketHandlers.ts`, wrap in `client/src/lib/socket.ts`.
- Game rules only in `server/game.ts`.
- Adding songs: edit `latlistor/*.txt`, run `npm run latar`, check `MISSADE.txt`, commit both the lists and `latbank.json`.
- Before changing round flow or scoring, run `npm run test`.
