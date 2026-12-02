import {
  ChannelType,
  DiscordAPIError,
  RateLimitError,
  RESTJSONErrorCodes,
  type CategoryChannel,
  type Client,
  type Guild,
  type GuildMember,
  type VoiceBasedChannel,
} from 'discord.js';
import type { TempChannelRepository } from '../db/tempChannelRepository.js';
import type { Logger } from '../logger.js';
import {
  ActivityTracker,
  collectActivities,
  pickActivity,
  resolveChannelActivity,
  type MemberActivities,
} from './activityResolver.js';
import { KeyedLock } from './guildLock.js';
import type { LobbyConfigService } from './lobbyConfig.js';
import { channelNameFor } from './nameFormatter.js';
import { lowestFreeNumber } from './numberAllocator.js';
import { orderChanged, planChannelOrder } from './positionPlanner.js';
import { RenameScheduler, type RenameOutcome } from './renameScheduler.js';
import type { ResolvedLobbyConfig } from './types.js';

export interface TempChannelServiceDeps {
  client: Client;
  lobbies: LobbyConfigService;
  tempChannels: TempChannelRepository;
  logger: Logger;
  renameDebounceMs: number;
}

/**
 * Owns the lifecycle of temp voice channels: creation when someone joins a lobby, renaming after
 * the dominant activity, deletion once empty, and reconciliation after a restart.
 */
export class TempChannelService {
  private readonly tracker = new ActivityTracker();
  private readonly lock = new KeyedLock();
  private readonly scheduler: RenameScheduler;
  private readonly logger: Logger;

  constructor(private readonly deps: TempChannelServiceDeps) {
    this.logger = deps.logger.child({ module: 'temp-channels' });
    this.scheduler = new RenameScheduler({
      debounceMs: deps.renameDebounceMs,
      apply: (channelId, name) => this.applyRename(channelId, name),
      onError: (channelId, error) => {
        this.logger.error({ err: error, channelId }, 'Failed to rename temp channel');
      },
    });
  }

  isTempChannel(channelId: string): boolean {
    return this.deps.tempChannels.find(channelId) !== undefined;
  }

  /** Creates a temp channel for `member`, who just joined `lobby`, and moves them into it. */
  async handleLobbyJoin(
    member: GuildMember,
    lobby: VoiceBasedChannel,
    config: ResolvedLobbyConfig,
  ): Promise<void> {
    if (member.user.bot) return;

    const channel = await this.lock.run(lobby.guild.id, () =>
      this.createTempChannel(member, lobby, config),
    );

    if (member.voice.channelId !== lobby.id) {
      // The member left the lobby while the channel was being created.
      await this.deleteIfEmpty(channel);
      return;
    }
    try {
      await member.voice.setChannel(channel, 'Moved into temp voice channel');
    } catch (error) {
      this.logger.error(
        { err: error, guildId: lobby.guild.id, channelId: channel.id, userId: member.id },
        'Failed to move member into temp channel',
      );
      await this.deleteIfEmpty(channel);
    }
  }

  /** Called when someone left a temp channel: deletes it once empty, otherwise refreshes its name. */
  async handleMemberLeft(channel: VoiceBasedChannel): Promise<void> {
    if (!(await this.deleteIfEmpty(channel))) this.refreshName(channel);
  }

  /** Recomputes the desired name of a temp channel and hands it to the rename scheduler. */
  refreshName(channel: VoiceBasedChannel): void {
    const row = this.deps.tempChannels.find(channel.id);
    if (!row) return;
    const config = this.deps.lobbies.resolveForTempChannel(row.lobbyChannelId, row.guildId);
    const activity = resolveChannelActivity(
      this.tracker,
      channel.id,
      channel.members.map(toMemberActivities),
      Date.now(),
    );
    this.scheduler.request(channel.id, channelNameFor(config, row.number, activity), channel.name);
  }

  /** Cleans up state for a temp channel that was deleted (by us or manually). */
  handleChannelDeleted(channelId: string): void {
    this.forgetState(channelId);
    this.deps.tempChannels.delete(channelId);
  }

  /**
   * Brings the stored state in line with Discord after a (re)start: drops rows of vanished
   * channels, deletes empty temp channels, refreshes names of occupied ones, and creates channels
   * for members already waiting in a lobby.
   */
  async reconcile(): Promise<void> {
    const { client, tempChannels, lobbies } = this.deps;
    let deleted = 0;
    let adopted = 0;

    for (const row of tempChannels.listAll()) {
      const guild = client.guilds.cache.get(row.guildId);
      if (guild && !guild.available) continue;
      const channel = guild?.channels.cache.get(row.channelId);
      if (!channel?.isVoiceBased()) {
        tempChannels.delete(row.channelId);
        continue;
      }
      if (await this.deleteIfEmpty(channel)) {
        deleted++;
      } else {
        this.refreshName(channel);
        adopted++;
      }
    }

    let waitingMembers = 0;
    for (const guild of client.guilds.cache.values()) {
      if (!guild.available) continue;
      const channelIds = new Set(guild.channels.cache.keys());
      for (const { config } of lobbies.listForGuild(guild.id, channelIds)) {
        const lobby = guild.channels.cache.get(config.lobbyChannelId);
        if (!lobby?.isVoiceBased()) continue;
        for (const member of lobby.members.values()) {
          if (member.user.bot) continue;
          await this.handleLobbyJoin(member, lobby, config).catch((error: unknown) => {
            this.logger.error({ err: error, guildId: guild.id }, 'Failed to handle waiting member');
          });
          waitingMembers++;
        }
      }
    }

    this.logger.info({ adopted, deleted, waitingMembers }, 'Reconciled temp channels');
  }

  dispose(): void {
    this.scheduler.dispose();
  }

  private async createTempChannel(
    member: GuildMember,
    lobby: VoiceBasedChannel,
    config: ResolvedLobbyConfig,
  ): Promise<VoiceBasedChannel> {
    const guild = lobby.guild;
    const parent = this.resolveParent(guild, lobby, config);
    const number = lowestFreeNumber(
      this.deps.tempChannels.listByLobby(lobby.id).map((row) => row.number),
    );
    const activity = pickActivity(collectActivities([toMemberActivities(member)]), new Map());

    const channel = await guild.channels.create({
      name: channelNameFor(config, number, activity),
      type: ChannelType.GuildVoice,
      parent: parent?.id ?? null,
      bitrate: lobby.bitrate,
      userLimit: lobby.userLimit,
      reason: `Temp voice channel for ${member.user.tag}`,
    });

    try {
      this.deps.tempChannels.insert({
        channelId: channel.id,
        guildId: guild.id,
        lobbyChannelId: lobby.id,
        number,
        ownerId: member.id,
      });
    } catch (error) {
      await channel.delete('Could not persist temp channel').catch(() => undefined);
      throw error;
    }

    this.logger.info(
      { guildId: guild.id, channelId: channel.id, lobbyId: lobby.id, number, userId: member.id },
      'Created temp channel',
    );

    try {
      await this.applyOrder(guild, parent?.id ?? null, config);
    } catch (error) {
      this.logger.warn({ err: error, guildId: guild.id }, 'Failed to position temp channels');
    }
    return channel;
  }

  private resolveParent(
    guild: Guild,
    lobby: VoiceBasedChannel,
    config: ResolvedLobbyConfig,
  ): CategoryChannel | null {
    if (config.placement === 'category' && config.categoryId) {
      const category = guild.channels.cache.get(config.categoryId);
      if (category?.type === ChannelType.GuildCategory) return category;
      this.logger.warn(
        { guildId: guild.id, lobbyId: lobby.id, categoryId: config.categoryId },
        'Configured category not found in guild, placing temp channel below the lobby',
      );
    }
    return lobby.parent;
  }

  /** Sorts this lobby's temp channels inside `parentId` according to the lobby config. */
  private async applyOrder(
    guild: Guild,
    parentId: string | null,
    config: ResolvedLobbyConfig,
  ): Promise<void> {
    const siblings = guild.channels.cache
      .filter((c) => c.parentId === parentId && c.isVoiceBased())
      .sort((a, b) => {
        const byPosition =
          ('rawPosition' in a ? a.rawPosition : 0) - ('rawPosition' in b ? b.rawPosition : 0);
        return byPosition || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
      });
    const currentOrder = [...siblings.keys()];
    const desiredOrder = planChannelOrder({
      currentOrder,
      lobbyChannelId: config.lobbyChannelId,
      tempChannels: this.deps.tempChannels
        .listByLobby(config.lobbyChannelId)
        .filter((row) => siblings.has(row.channelId))
        .map((row) => ({ id: row.channelId, number: row.number })),
      sortOrder: config.sortOrder,
    });
    if (!orderChanged(currentOrder, desiredOrder)) return;
    await guild.channels.setPositions(
      desiredOrder.map((channel, position) => ({ channel, position })),
    );
  }

  /** Deletes the temp channel if no human is left in it. Returns whether it is gone. */
  private async deleteIfEmpty(channel: VoiceBasedChannel): Promise<boolean> {
    if (channel.members.some((m) => !m.user.bot)) return false;
    try {
      await channel.delete('Temp voice channel is empty');
    } catch (error) {
      if (!isUnknownChannel(error)) {
        this.logger.error(
          { err: error, guildId: channel.guild.id, channelId: channel.id },
          'Failed to delete empty temp channel',
        );
        return false;
      }
    }
    this.handleChannelDeleted(channel.id);
    this.logger.info({ guildId: channel.guild.id, channelId: channel.id }, 'Deleted temp channel');
    return true;
  }

  private async applyRename(channelId: string, name: string): Promise<RenameOutcome> {
    const channel = this.deps.client.channels.cache.get(channelId);
    if (!channel?.isVoiceBased()) return { status: 'gone' };
    try {
      await channel.setName(name, 'Activity in temp voice channel changed');
      this.logger.info({ guildId: channel.guild.id, channelId, name }, 'Renamed temp channel');
      return { status: 'applied' };
    } catch (error) {
      if (error instanceof RateLimitError) {
        const retryAfterMs = Math.max(error.retryAfter, error.sublimitTimeout, 1000);
        this.logger.debug({ channelId, retryAfterMs }, 'Rename rate limited by Discord');
        return { status: 'rate-limited', retryAfterMs };
      }
      if (isUnknownChannel(error)) return { status: 'gone' };
      throw error;
    }
  }

  private forgetState(channelId: string): void {
    this.scheduler.forget(channelId);
    this.tracker.forget(channelId);
  }
}

function toMemberActivities(member: GuildMember): MemberActivities {
  return { isBot: member.user.bot, activities: member.presence?.activities ?? [] };
}

function isUnknownChannel(error: unknown): boolean {
  return error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownChannel;
}
