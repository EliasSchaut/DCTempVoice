import { eq } from 'drizzle-orm';
import type { Db } from './client.js';
import { tempChannels, type TempChannelRow } from './schema.js';

export type NewTempChannel = Pick<
  TempChannelRow,
  'channelId' | 'guildId' | 'lobbyChannelId' | 'number' | 'ownerId'
>;

export class TempChannelRepository {
  constructor(private readonly db: Db) {}

  find(channelId: string): TempChannelRow | undefined {
    return this.db.select().from(tempChannels).where(eq(tempChannels.channelId, channelId)).get();
  }

  listAll(): TempChannelRow[] {
    return this.db.select().from(tempChannels).all();
  }

  listByLobby(lobbyChannelId: string): TempChannelRow[] {
    return this.db
      .select()
      .from(tempChannels)
      .where(eq(tempChannels.lobbyChannelId, lobbyChannelId))
      .all();
  }

  insert(channel: NewTempChannel): TempChannelRow {
    return this.db.insert(tempChannels).values(channel).returning().get();
  }

  delete(channelId: string): boolean {
    return (
      this.db.delete(tempChannels).where(eq(tempChannels.channelId, channelId)).run().changes > 0
    );
  }
}
