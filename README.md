# DCTempVoice

A Discord bot that creates temporary voice channels when someone joins a lobby and renames them after the game being played.

## Features

- **Lobby → temp channel:** joining a lobby voice channel creates a new voice channel (`Game 1`, `Game 2`, …) and moves you into it. Freed numbers are reused.
- **Activity names:** the channel is renamed to the game its members are playing. With several games, the majority wins; on a tie, the game that was in the channel first wins. When nobody plays anything any more, the name falls back to `Game N`.
- **Auto cleanup:** a temp channel is deleted as soon as the last member leaves.
- **Placement & order:** temp channels go directly below the lobby or into a dedicated category, sorted ascending (new ones below) or descending (newest on top).
- **Multi-guild:** defaults come from environment variables; each server can add lobbies and override settings with `/tempvoice`.
- **Restart-safe:** existing temp channels are adopted after a restart, empty ones are cleaned up.
- **Rate-limit aware:** Discord only allows 2 renames per channel per 10 minutes, so renames are debounced and queued.

## Discord setup

1. Create an application at <https://discord.com/developers/applications> and add a bot.
2. Under **Bot → Privileged Gateway Intents**, enable **Presence Intent** (required to see games).
3. Invite the bot with the scopes `bot` and `applications.commands` and these permissions:
   **View Channels**, **Manage Channels**, **Move Members**, **Connect**.
   The bot needs these permissions in the lobby's category and in any target category.

## Configuration

Copy `.env.example` to `.env` and fill it in. Every variable is documented there.

| Variable                         | Default               | Description                                                        |
| -------------------------------- | --------------------- | ------------------------------------------------------------------ |
| `DISCORD_TOKEN`                  | – (required)          | Bot token                                                          |
| `DISCORD_DEV_GUILD_ID`           | –                     | Register commands only in this guild (instant); otherwise globally |
| `DEFAULT_LOBBY_CHANNEL_IDS`      | –                     | Comma-separated lobby channel IDs active without any command       |
| `DEFAULT_NAME_TEMPLATE`          | `Game {n}`            | Name without activity (`{n}`)                                      |
| `DEFAULT_ACTIVITY_NAME_TEMPLATE` | `{activity}`          | Name with activity (`{activity}`, `{n}`)                           |
| `DEFAULT_PLACEMENT`              | `below-lobby`         | `below-lobby` or `category`                                        |
| `DEFAULT_CATEGORY_ID`            | –                     | Target category for `category` placement (required then)           |
| `DEFAULT_SORT_ORDER`             | `ascending`           | `ascending` (1 on top) or `descending` (newest on top)             |
| `RENAME_DEBOUNCE_MS`             | `5000`                | Delay before applying a rename                                     |
| `DATABASE_PATH`                  | `./data/tempvoice.db` | SQLite file (`/data/tempvoice.db` in the container)                |
| `LOG_LEVEL`                      | `info`                | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`       |
| `LOG_PRETTY`                     | `false`               | Human-readable logs (dev only, needs dev dependencies)             |
| `HEALTH_PORT`                    | `8080`                | Port of `GET /healthz`                                             |

Invalid values stop the bot at startup with a list of what is wrong.

## Slash commands

All commands require the **Manage Server** permission. Replies are only visible to you.

| Command                                   | Description                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `/tempvoice lobby add channel [options]`  | Turn a voice channel into a lobby                                           |
| `/tempvoice lobby edit channel [options]` | Change a lobby's settings; `reset` restores a setting (or `all`) to default |
| `/tempvoice lobby remove channel`         | Stop using a channel as lobby (env lobbies are disabled for this server)    |
| `/tempvoice lobby list`                   | Show all lobbies of this server with their effective settings               |

Options: `name-template`, `activity-name-template`, `placement`, `category`, `sort-order`.

## Running

### Docker (recommended)

```sh
cp .env.example .env  # fill in DISCORD_TOKEN etc.
docker compose up -d --build
docker compose logs -f
```

The SQLite database lives in the `tempvoice-data` volume. The container runs as a non-root user and reports its health via `GET /healthz`.

### Locally

Requires Node.js 24+ and pnpm (`corepack enable` picks the version pinned in `package.json`).

```sh
pnpm install
cp .env.example .env
pnpm dev  # watch mode
# or
pnpm build && pnpm start
```

## Development

```sh
pnpm test               # unit tests (Vitest)
pnpm typecheck
pnpm lint
pnpm format
pnpm db:generate        # create a migration after changing src/db/schema.ts
pnpm commands:register  # register slash commands without starting the bot
```

## License

MIT
