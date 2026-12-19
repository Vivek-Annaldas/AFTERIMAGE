# AFTERIMAGE - Play With Your Past Self

React + Vite + Phaser 2D puzzle game with a small **Node.js + Express + MongoDB** backend.
Every 30-second timeline becomes a ghost that replays your exact movements. **25 levels in three chapters (The Facility 1-15, Beyond the Echoes 16-20, The Architect 21-25)**, email/password accounts,
progress saved per account, Continue Game, expandable level registry. No Firebase, no Google login, no guest mode.

## How it works
- A new player registers (full name, email, password) and starts at Level 1; every later level is locked.
- Logging in again (any device) restores the saved progress and Continue Game goes to the next unlocked level.
- The session is an **httpOnly cookie** holding a signed JWT (30 days, survives refresh). Passwords are hashed with bcrypt.
- Progress is stored in MongoDB per user id and saved automatically on level start/completion, on tab hide/close and when the network returns.
- If the server is unreachable the game shows a "Server connection error" screen with **Retry**. There is no offline/fake login.

## MongoDB setup
1. Create a database: **MongoDB Atlas** (free tier: Create cluster > Database Access: add a user > Network Access: allow your IP > Connect > Drivers, copy the URI)
   or a local `mongod` (`mongodb://127.0.0.1:27017/afterimage`).
2. `cp .env.example .env` and set `MONGODB_URI` and `JWT_SECRET` (generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
3. Collections `users` and `progresses` and their unique indexes are created automatically on first start.

### Environment variables (server only; the frontend needs none)
| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes in production (32+ chars) | signs login sessions |
| `PORT` | no (4000) | server port |
| `APP_URL` | no | public URL, used in password-reset links |
| `SESSION_DAYS` | no (30) | login lifetime |
| `CLIENT_ORIGIN` | no | only if the frontend is hosted on a different origin |
| `SMTP_HOST/PORT/USER/PASS/FROM` | no | send password-reset emails (without it, links are printed to the server console in development only) |

## Run
```bash
npm install
# production-style: build the game, serve it + the API from one server (http://localhost:4000)
npm start
# development: two terminals
npm run server      # API on :4000
npm run dev         # game on :5173 (proxies /api to :4000)
npm test            # engine + progression + API tests (no database needed)
```

## API
`POST /api/auth/register|login|logout|forgot|reset`, `GET /api/auth/me`, `GET /api/progress`, `POST /api/progress/merge`.
Progress routes require the session cookie and always act on the logged-in user's own document (the user id never comes from the request).

## Database structure
```
users      { name, email (unique, lowercase), passwordHash (bcrypt), tokenVersion, resetTokenHash, resetExpires, createdAt, updatedAt }
progresses { userId (unique), rev, data (authoritative save: levels{id:{done,bestSeconds,bestTimelines,stars,attempts,plays}}, playtime, ...),
             completedLevels[], highestUnlockedLevel, currentLevel, totalPlayTime, levelStatistics[], lastPlayedAt, createdAt, updatedAt }
```

## Progress rules
- Unlocks are **derived** from the level registry (`src/progress/registry.js`) and the completed list: a level is open only if all earlier levels are done.
- The server re-validates every save: completions that skip a level are dropped, numbers clamped, unknown fields ignored. Merges are monotonic
  (completions/best times/playtime only improve) and revision-checked, so a stale or empty save can never overwrite newer progress.
- Adding Levels 26-30 = append level objects in `src/game/levels.js` (set `chapter`, `theme`, `intro`, `outro`) and, for a new chapter, an entry in `CHAPTERS` in `src/progress/registry.js`; add a solution to `tests/bot.mjs`. Nothing else hardcodes a level count; existing accounts are not reset and finished players get the new level unlocked automatically.

## Chapter 2 - Beyond the Echoes (Levels 16-20)
New mechanics (all data-driven in level objects): `jam` (signal static freezes chosen echoes for a time window), `sequences` (pads that must be activated in order, within a time limit; failure publishes `<id>!`), `levers` (toggle on ACT), `'!ID'` trigger negation, `collapse` (a sweeping floor collapse that only the live player suffers), and per-level `theme` palettes.
16 The Forgotten Signal - jammed echo, ordered pads. 17 Fractured Reality - lever-swapped bridges across dimensions. 18 The Echo Experiment - multi-stage sequence + dimension pads. 19 Collapse of Time - collapsing floor + timed beams. 20 The Source Code - crystals, AI lesson, jam, 5 echoes; its ending leaves the story open (not the end of the game).

## Security
bcrypt (cost 12) hashing; JWT in an httpOnly SameSite=Lax (Secure in production) cookie; token versioning (a password reset logs out every device);
input validation; login rate limiting; identical answers for unknown emails (no account enumeration); `helmet`; JSON-only + custom-header
requirement on POSTs (CSRF defence in depth); body size limit; no secrets in the frontend; `.env` is git-ignored material (never commit it).

## Limitations (honest)
- **MongoDB itself was not exercised.** No MongoDB server could be installed where this was developed, so `server/mongoRepo.js` (Mongoose queries,
  optimistic-concurrency update) has never run against a real database. Everything else - the Express app, bcrypt, JWT/cookies, validation, rate
  limiting, progress rules, the client Session/ProgressStore, and the browser UI - was tested over real HTTP against an in-memory repository
  (`tests/memoryRepo.js`) with the same interface. Please run the flows once against your own MongoDB.
- Completions are reported by the browser; the server enforces ordering and ownership but cannot prove a level was really solved.
- Password-reset emails need SMTP configuration.
- The single-file build cannot talk to a backend when opened from `file://` or from a static host; it must be served by (or proxied to) the Express server.

## Chapter 3 - The Architect (Levels 21-25)
New data-driven mechanics: `observers` (zones that count players/echoes inside, exactly or at-least; usable as triggers), `movers` (floors or solid walls that slide while their trigger holds; never crush the player), `mirage` + `decoys` + `lens` (render-only false tiles; echoes reveal the truth nearby - the physics never lies), plus the existing corrupt/jam/sequence/lever/AI systems.
21 The Observer - zone counting. 22 The False Memory - mirage floors + an echo whose memory breaks at a set tick. 23 The Architect's Hand - plate-driven moving floors and shutter. 24 The Perfect Loop - plates, lever + moving floor, jammed echo, 3-pad sequence, player+echo zone. 25 The Architect's Truth - crystal bridge, observer, shutter, ordered sequence plate > zone > AI sensor; ends Chapter 5 with a cliffhanger, not the end of the game.
