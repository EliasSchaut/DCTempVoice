import { eq } from 'drizzle-orm';
import type { Db } from './client.js';
import { lobbies, type LobbyRow } from './schema.js';

/** Fields that can be overridden per lobby; `null` resets to the env default. */
export type LobbyOverrides = Partial<
  Pick<
    LobbyRow,
    'enabled' | 'nameTemplate' | 'activityNameTemplate' | 'placement' | 'categoryId' | 'sortOrder'
  >
>;

export class LobbyRepository {
  constructor(private readonly db: Db) {}

  find(channelId: string): LobbyRow | undefined {
    return this.db.select().from(lobbies).where(eq(lobbies.channelId, channelId)).get();
  }

  listByGuild(guildId: string): LobbyRow[] {
    return this.db.select().from(lobbies).where(eq(lobbies.guildId, guildId)).all();
  }

  listAll(): LobbyRow[] {
    return this.db.select().from(lobbies).all();
  }

  /** Creates the lobby row or merges the given overrides into an existing one. */
  upsert(channelId: string, guildId: string, overrides: LobbyOverrides): LobbyRow {
    return this.db
      .insert(lobbies)
      .values({ channelId, guildId, ...overrides })
      .onConflictDoUpdate({ target: lobbies.channelId, set: { guildId, ...overrides } })
      .returning()
      .get();
  }

  delete(channelId: string): boolean {
    return this.db.delete(lobbies).where(eq(lobbies.channelId, channelId)).run().changes > 0;
  }
}
