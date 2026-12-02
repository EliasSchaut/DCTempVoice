# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

The repository is currently empty apart from README, LICENSE and a Node `.gitignore`. No package.json, build setup or source code exists yet. Once the project is scaffolded, add the actual build/lint/test/run commands (including how to run a single test) to this file.

## Language convention

The user writes prompts in German, but **everything in the repository must be in English**: code, identifiers, comments, documentation, log messages, and commit messages.

## What the bot does

DCTempVoice is a Discord bot written in TypeScript (Node.js) that manages temporary voice channels:

1. **Lobby join → create channel.** When a member joins a configured "lobby" voice channel in a guild, the bot creates a new voice channel and moves the member into it.
2. **Numbered default names.** New channels are named from a configurable base expression plus a running number, e.g. `Game 1`, `Game 2`, …
3. **Rename on activity.** When members in a temporary channel start an activity (e.g. a game), the channel is renamed to that activity.
4. **Conflict resolution.** If members in the same channel have different activities, the name is chosen by majority; on a tie, the activity that was present first wins.
5. **Temporary.** Channels are temporary (per README), i.e. they are cleaned up when they become empty.

## Discord-specific constraints to design around

- **Gateway intents:** voice state tracking needs `Guilds` + `GuildVoiceStates`; activity detection needs `GuildPresences`, which is a *privileged* intent that must also be enabled in the Discord Developer Portal.
- **Bot permissions:** `ManageChannels` (create/rename/delete) and `MoveMembers` (move from lobby into the new channel), in the lobby's category.
- **Rename rate limit:** Discord allows only about 2 channel name changes per 10 minutes per channel. Renames must therefore be debounced/coalesced and the "desired name" tracked separately from the "applied name", rather than renaming on every presence update.
- **Activity filtering:** presences contain non-game activities (custom status, Spotify/listening, streaming). Only relevant activity types (primarily `Playing`) should drive renames.
- **State tracking:** the bot must remember which channels it created (and their number/base name) so it only renames/deletes its own channels and can reuse freed numbers.
