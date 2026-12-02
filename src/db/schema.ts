import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { PLACEMENTS, SORT_ORDERS } from '../tempvoice/types.js';

/**
 * Per-guild lobby configuration set via slash commands.
 * Nullable columns mean "fall back to the env default".
 * A row may also exist for an env-defined lobby, to override or disable it for that guild.
 */
export const lobbies = sqliteTable(
  'lobbies',
  {
    channelId: text('channel_id').primaryKey(),
    guildId: text('guild_id').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    nameTemplate: text('name_template'),
    activityNameTemplate: text('activity_name_template'),
    placement: text('placement', { enum: PLACEMENTS }),
    categoryId: text('category_id'),
    sortOrder: text('sort_order', { enum: SORT_ORDERS }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (table) => [index('lobbies_guild_idx').on(table.guildId)],
);

/** Voice channels created by the bot; used to recognise, rename and clean them up (also after restarts). */
export const tempChannels = sqliteTable(
  'temp_channels',
  {
    channelId: text('channel_id').primaryKey(),
    guildId: text('guild_id').notNull(),
    lobbyChannelId: text('lobby_channel_id').notNull(),
    number: integer('number').notNull(),
    ownerId: text('owner_id').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (table) => [
    index('temp_channels_guild_idx').on(table.guildId),
    uniqueIndex('temp_channels_lobby_number_idx').on(table.lobbyChannelId, table.number),
  ],
);

export type LobbyRow = typeof lobbies.$inferSelect;
export type TempChannelRow = typeof tempChannels.$inferSelect;
