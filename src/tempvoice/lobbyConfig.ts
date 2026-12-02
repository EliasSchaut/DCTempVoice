import type { Env } from '../config/env.js';
import type { LobbyRepository } from '../db/lobbyRepository.js';
import type { LobbyRow } from '../db/schema.js';
import type { ResolvedLobbyConfig } from './types.js';

export type LobbyDefaults = Pick<
  Env,
  | 'DEFAULT_LOBBY_CHANNEL_IDS'
  | 'DEFAULT_NAME_TEMPLATE'
  | 'DEFAULT_ACTIVITY_NAME_TEMPLATE'
  | 'DEFAULT_PLACEMENT'
  | 'DEFAULT_CATEGORY_ID'
  | 'DEFAULT_SORT_ORDER'
>;

type OverridableField =
  'nameTemplate' | 'activityNameTemplate' | 'placement' | 'categoryId' | 'sortOrder';

export interface LobbyConfigEntry {
  config: ResolvedLobbyConfig;
  /** Whether the lobby itself comes from `DEFAULT_LOBBY_CHANNEL_IDS` or was added via command. */
  source: 'env' | 'command';
  /** Fields that are overridden for this lobby (everything else uses env defaults). */
  overridden: OverridableField[];
}

/** Merges a lobby's guild overrides (if any) with the env defaults. Pure. */
export function mergeLobbyConfig(
  defaults: LobbyDefaults,
  lobbyChannelId: string,
  guildId: string,
  row: LobbyRow | undefined,
): ResolvedLobbyConfig {
  return {
    lobbyChannelId,
    guildId,
    nameTemplate: row?.nameTemplate ?? defaults.DEFAULT_NAME_TEMPLATE,
    activityNameTemplate: row?.activityNameTemplate ?? defaults.DEFAULT_ACTIVITY_NAME_TEMPLATE,
    placement: row?.placement ?? defaults.DEFAULT_PLACEMENT,
    categoryId: row?.categoryId ?? defaults.DEFAULT_CATEGORY_ID ?? null,
    sortOrder: row?.sortOrder ?? defaults.DEFAULT_SORT_ORDER,
  };
}

const OVERRIDABLE_FIELDS: readonly OverridableField[] = [
  'nameTemplate',
  'activityNameTemplate',
  'placement',
  'categoryId',
  'sortOrder',
];

/**
 * Answers "is this channel a lobby, and how is it configured?" by combining env-defined lobbies
 * with per-guild rows from the database. A DB row with `enabled = false` disables an env lobby.
 */
export class LobbyConfigService {
  private readonly envLobbyIds: ReadonlySet<string>;

  constructor(
    private readonly defaults: LobbyDefaults,
    private readonly lobbies: LobbyRepository,
  ) {
    this.envLobbyIds = new Set(defaults.DEFAULT_LOBBY_CHANNEL_IDS);
  }

  isEnvLobby(channelId: string): boolean {
    return this.envLobbyIds.has(channelId);
  }

  /** Returns the effective config if `channelId` is an active lobby in `guildId`. */
  resolve(channelId: string, guildId: string): ResolvedLobbyConfig | null {
    const row = this.lobbies.find(channelId);
    if (row && row.guildId !== guildId) return null;
    const active = row ? row.enabled : this.envLobbyIds.has(channelId);
    return active ? mergeLobbyConfig(this.defaults, channelId, guildId, row) : null;
  }

  /**
   * Config used for naming/positioning an existing temp channel. Falls back to the plain defaults
   * when its lobby has been removed in the meantime, so the channel keeps working until it is empty.
   */
  resolveForTempChannel(lobbyChannelId: string, guildId: string): ResolvedLobbyConfig {
    return (
      this.resolve(lobbyChannelId, guildId) ??
      mergeLobbyConfig(this.defaults, lobbyChannelId, guildId, undefined)
    );
  }

  /**
   * Lists the active lobbies of a guild. `guildChannelIds` are the channels that exist in the guild;
   * needed because env lobby IDs are global and not bound to a guild.
   */
  listForGuild(guildId: string, guildChannelIds: ReadonlySet<string>): LobbyConfigEntry[] {
    const rows = new Map(this.lobbies.listByGuild(guildId).map((row) => [row.channelId, row]));
    const ids = new Set([
      ...[...this.envLobbyIds].filter((id) => guildChannelIds.has(id)),
      ...rows.keys(),
    ]);

    const entries: LobbyConfigEntry[] = [];
    for (const id of ids) {
      const row = rows.get(id);
      if (row && !row.enabled) continue;
      entries.push({
        config: mergeLobbyConfig(this.defaults, id, guildId, row),
        source: this.envLobbyIds.has(id) ? 'env' : 'command',
        overridden: row ? OVERRIDABLE_FIELDS.filter((field) => row[field] !== null) : [],
      });
    }
    return entries;
  }
}
