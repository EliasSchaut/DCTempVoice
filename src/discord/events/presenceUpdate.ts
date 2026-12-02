import type { Presence } from 'discord.js';
import type { TempChannelService } from '../../tempvoice/tempChannelService.js';

export function onPresenceUpdate(
  newPresence: Presence,
  deps: { tempChannels: TempChannelService },
): void {
  const channel = newPresence.guild?.voiceStates.cache.get(newPresence.userId)?.channel;
  if (channel && deps.tempChannels.isTempChannel(channel.id)) {
    deps.tempChannels.refreshName(channel);
  }
}
