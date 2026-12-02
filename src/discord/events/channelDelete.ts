import type { Channel } from 'discord.js';
import type { LobbyRepository } from '../../db/lobbyRepository.js';
import type { TempChannelService } from '../../tempvoice/tempChannelService.js';
import type { Logger } from '../../logger.js';

export function onChannelDelete(
  channel: Channel,
  deps: { lobbyRepository: LobbyRepository; tempChannels: TempChannelService; logger: Logger },
): void {
  if (deps.tempChannels.isTempChannel(channel.id)) {
    deps.tempChannels.handleChannelDeleted(channel.id);
  }
  if (deps.lobbyRepository.delete(channel.id)) {
    deps.logger.info({ channelId: channel.id }, 'Lobby channel was deleted, removed its config');
  }
}
