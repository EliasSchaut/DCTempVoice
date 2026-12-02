import type { VoiceState } from 'discord.js';
import type { LobbyConfigService } from '../../tempvoice/lobbyConfig.js';
import type { TempChannelService } from '../../tempvoice/tempChannelService.js';

export async function onVoiceStateUpdate(
  oldState: VoiceState,
  newState: VoiceState,
  deps: { lobbies: LobbyConfigService; tempChannels: TempChannelService },
): Promise<void> {
  // Mute/deafen/stream changes etc. do not change the channel.
  if (oldState.channelId === newState.channelId) return;

  const left = oldState.channel;
  if (left && deps.tempChannels.isTempChannel(left.id)) {
    await deps.tempChannels.handleMemberLeft(left);
  }

  const joined = newState.channel;
  const member = newState.member;
  if (!joined || !member) return;

  if (deps.tempChannels.isTempChannel(joined.id)) {
    deps.tempChannels.refreshName(joined);
    return;
  }
  const lobbyConfig = deps.lobbies.resolve(joined.id, joined.guild.id);
  if (lobbyConfig) await deps.tempChannels.handleLobbyJoin(member, joined, lobbyConfig);
}
