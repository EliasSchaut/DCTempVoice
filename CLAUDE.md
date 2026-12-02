# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Language convention

The user writes prompts in German, but **everything in the repository must be in English**: code, identifiers, comments, documentation, log messages, and commit messages (Conventional Commits style).

## Commands

```sh
pnpm dev                                                # run with tsx in watch mode (loads .env if present)
pnpm build && pnpm start                                # compile to dist/ and run
pnpm test                                               # all unit tests (Vitest)
pnpm vitest run src/tempvoice/activityResolver.test.ts  # single test file
pnpm vitest run -t "breaks ties"                        # tests matching a name
pnpm typecheck                                          # tsc --noEmit (includes test files)
pnpm lint                                               # ESLint, typescript-eslint strictTypeChecked
pnpm format                                             # Prettier
pnpm db:generate                                        # generate a Drizzle migration after editing src/db/schema.ts
pnpm commands:register                                  # register slash commands without starting the bot
docker compose up -d --build
```

Package manager is pnpm (version pinned via `packageManager`; use `corepack enable`). Packages allowed to run install scripts are listed under `allowBuilds` in `pnpm-workspace.yaml` – add new native deps there. pnpm 12 refuses package versions published less than a day ago (`minimumReleaseAge`); if an install fails because of that, use an older version instead of disabling the policy.

Shared WebStorm settings are committed in `.idea/` (ESLint + Prettier on save, pnpm run configurations in `.idea/runConfigurations/`); user-specific files are excluded by `.idea/.gitignore`. Keep new npm scripts and run configurations in sync.

TypeScript is pinned to `~6.0` because typescript-eslint does not support TS 7 yet.

## Architecture

Discord.js v14 bot (Node 24, ESM, strict TS) that creates temp voice channels from lobby channels, renames them after the dominant game and deletes them when empty. Wiring happens in `src/index.ts` (manual dependency injection, no framework).

- **`src/tempvoice/`** – domain logic. Pure, unit-tested modules (`activityResolver`, `numberAllocator`, `positionPlanner`, `nameFormatter`, `renameScheduler`, `guildLock`) have no Discord I/O. `tempChannelService.ts` is the only place that creates/moves/renames/deletes channels.
- **`src/discord/`** – client setup, thin event handlers (`events/`) delegating to the service, and the `/tempvoice` command (`commands/`).
- **`src/db/`** – Drizzle + better-sqlite3. Migrations in `drizzle/` are applied automatically on startup (`openDatabase`); the folder is resolved relative to the compiled file, so it must ship next to `dist/`.

Key cross-cutting decisions:

- **Config merge:** lobby settings = DB row (`lobbies`, set via slash commands) ∪ env defaults (`DEFAULT_*`). `null` columns mean "use env default". Env lobbies (`DEFAULT_LOBBY_CHANNEL_IDS`) have no row unless overridden; a row with `enabled = false` disables an env lobby for that guild. See `LobbyConfigService`.
- **Rename rate limit:** Discord allows ~2 channel renames per 10 min. Never call `setName` directly; go through `TempChannelService.refreshName` → `RenameScheduler`, which debounces, coalesces to the latest desired name and tracks the budget. The REST client is configured with `rejectOnRateLimit` for `PATCH /channels/:id` so a 429 surfaces as `RateLimitError` instead of blocking the queue.
- **Activity choice:** only `ActivityType.Playing` counts; majority wins, ties go to the activity first seen in the channel (`ActivityTracker`), then earliest start, then name.
- **Temp channel state** lives in `temp_channels` (channel id, lobby, number). Numbers are per lobby and the lowest free one is reused. `reconcile()` runs on `clientReady` to adopt/clean up channels after a restart.
- **Concurrency:** channel creation (number allocation + create + positioning) is serialised per guild with `KeyedLock`.
- **Positioning:** `planChannelOrder` computes the order of all voice channels in the target parent; the block of a lobby's temp channels goes below the lobby (or at the end of the category) and is applied with one bulk `setPositions` call.

## Discord requirements

Gateway intents `Guilds`, `GuildVoiceStates`, `GuildPresences` (privileged – must be enabled in the Developer Portal). Bot permissions: View Channels, Manage Channels, Move Members, Connect.
